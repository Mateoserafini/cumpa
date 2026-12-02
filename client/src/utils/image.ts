const CLOUDINARY_UPLOAD_SEGMENT = '/image/upload/';

export const IMAGE_WIDTHS = [320, 480, 640, 800, 1200] as const;

function isCloudinary(url: URL): boolean {
  return url.hostname === 'res.cloudinary.com' && url.pathname.includes(CLOUDINARY_UPLOAD_SEGMENT);
}

function isUnsplash(url: URL): boolean {
  return url.hostname === 'images.unsplash.com';
}

export function optimizeImageUrl(rawUrl: string | null | undefined, width: number): string {
  if (!rawUrl) return '';
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  const w = Math.max(1, Math.round(width));

  if (isCloudinary(url)) {
    const [before, after] = url.pathname.split(CLOUDINARY_UPLOAD_SEGMENT);
    const firstSegment = after.split('/')[0];
    if (/(^|,)(w|c|f|q)_/.test(firstSegment)) return rawUrl;
    url.pathname = `${before}${CLOUDINARY_UPLOAD_SEGMENT}f_auto,q_auto,c_limit,w_${w}/${after}`;
    return url.toString();
  }

  if (isUnsplash(url)) {
    const originalW = Number(url.searchParams.get('w'));
    const originalH = Number(url.searchParams.get('h'));
    url.searchParams.set('w', String(w));
    if (originalW > 0 && originalH > 0) {
      url.searchParams.set('h', String(Math.round((w * originalH) / originalW)));
    }
    url.searchParams.set('q', '70');
    url.searchParams.set('auto', 'format');
    if (!url.searchParams.has('fit')) url.searchParams.set('fit', 'crop');
    return url.toString();
  }

  return rawUrl;
}

export function buildSrcSet(rawUrl: string | null | undefined, widths: readonly number[] = IMAGE_WIDTHS): string | undefined {
  if (!rawUrl) return undefined;
  const optimized = widths.map((w) => `${optimizeImageUrl(rawUrl, w)} ${w}w`);
  if (new Set(optimized.map((entry) => entry.split(' ')[0])).size === 1) return undefined;
  return optimized.join(', ');
}

export const CARD_IMAGE_WIDTH = 640;
export const CARD_IMAGE_SIZES = '(min-width: 1024px) 25vw, (min-width: 768px) 33vw, (min-width: 640px) 50vw, 100vw';

const preloaded = new Set<string>();

export function preloadImage(src: string, srcset?: string, sizes?: string): Promise<void> {
  const key = srcset || src;
  if (!src || preloaded.has(key) || typeof Image === 'undefined') return Promise.resolve();
  preloaded.add(key);
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve();
    img.onerror = () => resolve();
    if (srcset && sizes) {
      img.sizes = sizes;
      img.srcset = srcset;
    }
    img.src = src;
  });
}

export function __resetPreloadedImages(): void {
  preloaded.clear();
}
