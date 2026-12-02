import { useEffect } from 'react';
import { explorationService, DEFAULT_CATALOG_PARAMS } from '../services/explorationService';
import { optimizeImageUrl, buildSrcSet, preloadImage, CARD_IMAGE_WIDTH, CARD_IMAGE_SIZES } from '@/utils/image';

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
  return Boolean(connection.saveData) || connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g';
}

export const loadCatalogPage = () => import('@/pages/exploration/CatalogPage');

export async function prefetchCatalog(): Promise<void> {
  if (prefetchStarted || shouldSkipForConnection()) return;
  prefetchStarted = true;

  void loadCatalogPage().catch(() => undefined);

  try {
    const page = await explorationService.getAnimals(DEFAULT_CATALOG_PARAMS);
    const originals = page.data
      .slice(0, PREFETCH_IMAGE_COUNT)
      .map((animal) => animal.mainImage)
      .filter((url): url is string => Boolean(url));
    await Promise.all(
      originals.map((url) =>
        preloadImage(optimizeImageUrl(url, CARD_IMAGE_WIDTH), buildSrcSet(url), CARD_IMAGE_SIZES)
      )
    );
  } catch {
    prefetchStarted = false;
  }
}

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

export function __resetPrefetchState(): void {
  prefetchStarted = false;
}

export default usePrefetchCatalog;
