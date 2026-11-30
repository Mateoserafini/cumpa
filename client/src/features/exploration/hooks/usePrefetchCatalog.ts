import { useEffect } from 'react';
import { explorationService, DEFAULT_CATALOG_PARAMS } from '../services/explorationService';
import { optimizeImageUrl, preloadImage, CARD_IMAGE_WIDTH } from '@/utils/image';

/** Cantidad de fotos que se descargan por adelantado (las que se ven sin hacer scroll). */
export const PREFETCH_IMAGE_COUNT = 8;

let prefetchStarted = false;

type IdleCallbackHandle = number;
type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => IdleCallbackHandle;
  cancelIdleCallback?: (handle: IdleCallbackHandle) => void;
};

function shouldSkipForConnection(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!connection) return false;
  // Respetar el "ahorro de datos" del usuario y las redes muy lentas
  return Boolean(connection.saveData) || connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g';
}

/** Carga el código de la página del catálogo (chunk separado por React.lazy). */
export const loadCatalogPage = () => import('@/pages/exploration/CatalogPage');

/**
 * Precarga el catálogo apenas la app queda inactiva: pide la primera página a la API
 * (queda en la caché de explorationService), descarga sus primeras fotos con el mismo
 * tamaño que usan las tarjetas y carga el código de la página de explorar.
 * Al abrir "Explorar" los datos, las imágenes y el JS ya están en el navegador.
 */
export async function prefetchCatalog(): Promise<void> {
  if (prefetchStarted || shouldSkipForConnection()) return;
  prefetchStarted = true;

  void loadCatalogPage().catch(() => undefined);

  try {
    const page = await explorationService.getAnimals(DEFAULT_CATALOG_PARAMS);
    const urls = page.data
      .slice(0, PREFETCH_IMAGE_COUNT)
      .map((animal) => animal.mainImage)
      .filter((url): url is string => Boolean(url))
      .map((url) => optimizeImageUrl(url, CARD_IMAGE_WIDTH));
    await Promise.all(urls.map((url) => preloadImage(url)));
  } catch {
    // La precarga es una optimización: si falla, el catálogo carga normalmente al entrar
    prefetchStarted = false;
  }
}

/**
 * Programa la precarga del catálogo para cuando el navegador esté inactivo,
 * sin competir con la carga de la página actual.
 */
export function usePrefetchCatalog(enabled: boolean = true): void {
  useEffect(() => {
    if (!enabled || prefetchStarted || typeof window === 'undefined') return;
    const w = window as IdleWindow;

    if (w.requestIdleCallback) {
      const handle = w.requestIdleCallback(() => void prefetchCatalog(), { timeout: 2500 });
      return () => w.cancelIdleCallback?.(handle);
    }
    const timer = window.setTimeout(() => void prefetchCatalog(), 1200);
    return () => window.clearTimeout(timer);
  }, [enabled]);
}

/** Solo para tests. */
export function __resetPrefetchState(): void {
  prefetchStarted = false;
}

export default usePrefetchCatalog;
