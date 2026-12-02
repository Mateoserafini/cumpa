import { useState, useEffect, useCallback, useRef } from 'react';
import { explorationService } from '../services/explorationService';
import type {
  AnimalSummary,
  PetQueryParams,
} from '../types/exploration.types';

interface PaginationState {
  total: number;
  totalPages: number;
  page: number;
  limit: number;
}

interface UsePetSearchOptions {
  initialFilters?: PetQueryParams;
  autoFetch?: boolean;
}

export const usePetSearch = (options: UsePetSearchOptions = {}) => {
  const { initialFilters = {}, autoFetch = true } = options;

  const initialQuery: PetQueryParams = { page: 1, limit: 12, ...initialFilters };
  // Si la página de inicio ya precargó el catálogo, se muestra al instante sin skeleton
  const [prefetched] = useState(() => (autoFetch ? explorationService.peekAnimals(initialQuery) : null));

  const [animals, setAnimals] = useState<AnimalSummary[]>(prefetched?.data ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(autoFetch && !prefetched);
  const [error, setError] = useState<string | null>(null);

  const [pagination, setPagination] = useState<PaginationState>({
    total: prefetched?.total ?? 0,
    totalPages: prefetched?.totalPages ?? 1,
    page: prefetched?.page ?? initialFilters.page ?? 1,
    limit: prefetched?.limit ?? initialFilters.limit ?? 12,
  });

  const [filters, setFiltersState] = useState<PetQueryParams>(initialQuery);

  // Referencia para evitar actualizar estado si el componente se desmonta
  const isMountedRef = useRef(true);
  // Identificador de la última petición: las respuestas de peticiones anteriores se descartan
  // (si el usuario cambia rápido de filtro o página, una respuesta lenta no pisa a la nueva)
  const latestRequestRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchAnimals = useCallback(
    async (overrideFilters?: Partial<PetQueryParams>, replace = false) => {
      const requestId = ++latestRequestRef.current;
      const isCurrent = () => isMountedRef.current && requestId === latestRequestRef.current;

      const queryParams: PetQueryParams = replace
        ? { ...overrideFilters }
        : {
            ...filters,
            ...overrideFilters,
          };

      const cached = explorationService.peekAnimals(queryParams);
      setIsLoading(!cached);
      setError(null);

      try {
        const response = cached ?? (await explorationService.getAnimals(queryParams));
        if (isCurrent()) {
          setAnimals(response.data);
          setPagination({
            total: response.total,
            totalPages: response.totalPages,
            page: response.page,
            limit: response.limit,
          });
        }
      } catch (err: unknown) {
        if (isCurrent()) {
          const apiError = err as Error;
          setError(
            apiError.message ||
              'No fue posible cargar el catálogo de animales. Intente nuevamente.'
          );
          setAnimals([]);
        }
      } finally {
        if (isCurrent()) {
          setIsLoading(false);
        }
      }
    },
    [filters]
  );

  // Carga inicial (se omite si los datos ya venían precargados)
  const didInitialFetch = useRef(false);
  useEffect(() => {
    if (!autoFetch || didInitialFetch.current) return;
    didInitialFetch.current = true;
    if (!prefetched) void fetchAnimals();
  }, [autoFetch, prefetched, fetchAnimals]);

  const setPage = useCallback(
    (newPage: number) => {
      setFiltersState((prev) => ({ ...prev, page: newPage }));
      void fetchAnimals({ page: newPage });
    },
    [fetchAnimals]
  );

  const updateFilters = useCallback(
    (newFilters: Partial<PetQueryParams>) => {
      const merged: PetQueryParams = {
        ...filters,
        ...newFilters,
        page: 1, // Reiniciar a la primera página al aplicar nuevos filtros
      };
      setFiltersState(merged);
      void fetchAnimals(merged, true);
    },
    [filters, fetchAnimals]
  );

  const clearFilters = useCallback(() => {
    const defaultParams: PetQueryParams = {
      page: 1,
      limit: 12,
    };
    setFiltersState(defaultParams);
    void fetchAnimals(defaultParams, true);
  }, [fetchAnimals]);

  return {
    animals,
    isLoading,
    error,
    pagination,
    filters,
    fetchAnimals,
    setPage,
    updateFilters,
    clearFilters,
  };
};

export default usePetSearch;
