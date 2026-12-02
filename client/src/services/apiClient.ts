import axios, {
  type AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';
import { storage } from '@/utils/storage';
import { ENV } from '@/config/env.config';
import type { ApiErrorResponse } from '@/types/api.types';

const getRequestBearerToken = (error: AxiosError): string | null => {
  const headers = error.config?.headers as
    | {
        get?: (name: string) => unknown;
        Authorization?: unknown;
        authorization?: unknown;
      }
    | undefined;
  const raw =
    typeof headers?.get === 'function'
      ? headers.get('Authorization') ?? headers.get('authorization')
      : headers?.Authorization ?? headers?.authorization;
  const match = typeof raw === 'string' ? raw.match(/^Bearer\s+(.+)$/i) : null;
  return match ? match[1].trim() : null;
};

const baseURL = ENV.API_URL;

export const apiClient: AxiosInstance = axios.create({
  baseURL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = storage.getToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: unknown) => {
    return Promise.reject(error);
  }
);

apiClient.interceptors.response.use(
  (response) => {
    return response;
  },
  (error: AxiosError<ApiErrorResponse>) => {
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      return Promise.reject(error);
    }

    if (!error.response) {
      if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        return Promise.reject(
          new Error(
            'La solicitud tardó demasiado en responder. Antes de reintentar, revisá si la operación ya se completó (por ejemplo, en "Mis Publicaciones").'
          )
        );
      }
      const networkErrorMessage =
        'No se pudo conectar con el servidor. Verifique su conexión o intente nuevamente más tarde.';
      return Promise.reject(new Error(networkErrorMessage));
    }

    const { status, data } = error.response;

    switch (status) {
      case 401: {
        const sentToken = getRequestBearerToken(error);
        const currentToken = storage.getToken();
        if (!sentToken || sentToken === currentToken) {
          storage.removeToken();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('cumpa:unauthorized'));
          }
        }
        break;
      }

      case 403: {
        console.warn('Acceso denegado (403):', data?.message || 'Permisos insuficientes.');
        break;
      }

      case 429: {
        console.warn('Límite de solicitudes superado (429):', data?.message);
        break;
      }

      case 500: {
        console.error('Error interno del servidor (500):', data?.message);
        break;
      }

      default:
        break;
    }

    const validationMessages = Array.isArray(data?.errors)
      ? data.errors
          .map((e) => e?.message)
          .filter((msg): msg is string => Boolean(msg && msg.trim()))
          .join(' ')
      : '';

    const extractedMessage =
      validationMessages ||
      data?.message ||
      error.message ||
      'Ha ocurrido un error inesperado al procesar la solicitud.';

    const normalizedError = new Error(extractedMessage);
    Object.assign(normalizedError, {
      status,
      data,
      isAxiosError: true,
      originalError: error,
    });

    return Promise.reject(normalizedError);
  }
);

export default apiClient;
