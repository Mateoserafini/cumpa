/**
 * Configuración centralizada de variables de entorno para el cliente Vite de Cumpa.
 * Garantiza compatibilidad tanto con VITE_API_BASE_URL como con VITE_API_URL,
 * y normaliza la URL para asegurar que siempre apunte a /api sin importar
 * si se configuró con o sin barra final o sin el segmento /api.
 */
export const DEFAULT_DEV_API_URL = 'http://localhost:3000/api';

export function resolveApiUrl(env: { VITE_API_URL?: string; VITE_API_BASE_URL?: string }): string {
  const rawUrl = env.VITE_API_BASE_URL || env.VITE_API_URL || DEFAULT_DEV_API_URL;
  const cleanUrl = rawUrl.trim().replace(/\/+$/, '');
  return cleanUrl.endsWith('/api') ? cleanUrl : `${cleanUrl}/api`;
}

export const ENV = {
  API_URL: resolveApiUrl(import.meta.env),
  APP_NAME: import.meta.env.VITE_APP_NAME || 'Cumpa 🐾',
  IS_PROD: import.meta.env.PROD,
  IS_DEV: import.meta.env.DEV,
} as const;

export default ENV;
