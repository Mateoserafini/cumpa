import { apiClient } from '@/services/apiClient';
import { ENDPOINTS } from '@/services/endpoints';
import type {
  PetQueryParams,
  PaginatedAnimalsResponse,
} from '../types/exploration.types';
import type { DetailedAnimal } from '@/features/pets/components/PetDetailHero';

/** Tiempo que una página del catálogo se considera fresca en memoria. */
export const CATALOG_CACHE_TTL_MS = 2 * 60 * 1000;

/** Filtros con los que se abre el catálogo por defecto (y que se precargan desde el inicio). */
export const DEFAULT_CATALOG_PARAMS: PetQueryParams = { page: 1, limit: 12 };

interface CacheEntry {
  data: PaginatedAnimalsResponse;
  storedAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<PaginatedAnimalsResponse>>();

/** Clave estable: ignora filtros vacíos y el orden de las propiedades. */
export function catalogCacheKey(params: PetQueryParams = {}): string {
  const entries = Object.entries({ ...DEFAULT_CATALOG_PARAMS, ...params })
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

function cleanParams(params: PetQueryParams = {}): PetQueryParams {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  ) as PetQueryParams;
}

/**
 * Servicio para consulta y exploración del catálogo público de animales.
 */
export const explorationService = {
  /**
   * Obtiene la lista paginada de animales disponibles con filtros opcionales.
   * Endpoint: GET /api/animals
   *
   * Usa una caché en memoria de corta duración y reutiliza las peticiones en curso:
   * si la página de inicio ya precargó el catálogo, al entrar a "Explorar" no se
   * vuelve a pedir y se muestra al instante.
   */
  async getAnimals(params?: PetQueryParams): Promise<PaginatedAnimalsResponse> {
    const key = catalogCacheKey(params);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.storedAt < CATALOG_CACHE_TTL_MS) {
      return cached.data;
    }

    const pending = inFlight.get(key);
    if (pending) return pending;

    const request = apiClient
      .get<PaginatedAnimalsResponse>(ENDPOINTS.ANIMALS.LIST, { params: cleanParams(params) })
      .then((response) => {
        cache.set(key, { data: response.data, storedAt: Date.now() });
        return response.data;
      })
      .finally(() => {
        inFlight.delete(key);
      });

    inFlight.set(key, request);
    return request;
  },

  /** Devuelve la página cacheada (si está fresca) sin hacer peticiones. */
  peekAnimals(params?: PetQueryParams): PaginatedAnimalsResponse | null {
    const cached = cache.get(catalogCacheKey(params));
    if (!cached || Date.now() - cached.storedAt >= CATALOG_CACHE_TTL_MS) return null;
    return cached.data;
  },

  /** Invalida la caché (por ejemplo, después de publicar o editar un animal). */
  invalidateCatalog(): void {
    cache.clear();
  },

  /**
   * Obtiene la ficha detallada de un animal por su ID único.
   * Endpoint: GET /api/animals/:id
   */
  async getAnimalById(id: string, signal?: AbortSignal): Promise<DetailedAnimal> {
    const response = await apiClient.get<DetailedAnimal>(
      ENDPOINTS.ANIMALS.DETAIL(id),
      ...(signal ? [{ signal }] : [])
    );
    return response.data;
  },
};

/** Solo para tests. */
export function __resetCatalogCache(): void {
  cache.clear();
  inFlight.clear();
}

export default explorationService;
