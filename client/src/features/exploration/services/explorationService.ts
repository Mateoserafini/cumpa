import { apiClient } from '@/services/apiClient';
import { ENDPOINTS } from '@/services/endpoints';
import type {
  PetQueryParams,
  PaginatedAnimalsResponse,
} from '../types/exploration.types';
import type { DetailedAnimal } from '@/features/pets/components/PetDetailHero';

export const CATALOG_CACHE_TTL_MS = 2 * 60 * 1000;

export const DEFAULT_CATALOG_PARAMS: PetQueryParams = { page: 1, limit: 12 };

interface CacheEntry {
  data: PaginatedAnimalsResponse;
  storedAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<PaginatedAnimalsResponse>>();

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

export const explorationService = {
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

  peekAnimals(params?: PetQueryParams): PaginatedAnimalsResponse | null {
    const cached = cache.get(catalogCacheKey(params));
    if (!cached || Date.now() - cached.storedAt >= CATALOG_CACHE_TTL_MS) return null;
    return cached.data;
  },

  invalidateCatalog(): void {
    cache.clear();
  },

  async getAnimalById(id: string, signal?: AbortSignal): Promise<DetailedAnimal> {
    const response = await apiClient.get<DetailedAnimal>(
      ENDPOINTS.ANIMALS.DETAIL(id),
      ...(signal ? [{ signal }] : [])
    );
    return response.data;
  },
};

export function __resetCatalogCache(): void {
  cache.clear();
  inFlight.clear();
}

export default explorationService;
