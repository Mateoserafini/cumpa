/**
 * Optimización de URLs de imágenes remotas.
 *
 * Las fotos se sirven desde Cloudinary (subidas por usuarios) o Unsplash (datos demo).
 * Ambos CDNs permiten pedir la imagen ya redimensionada y en el formato más liviano que
 * acepte el navegador (WebP/AVIF). Así una tarjeta del catálogo descarga ~40 KB en lugar
 * de la foto original de varios MB.
 */

const CLOUDINARY_UPLOAD_SEGMENT = '/image/upload/';

/** Anchos estándar: limitan la cantidad de variantes y mejoran la tasa de acierto de caché. */
export const IMAGE_WIDTHS = [320, 480, 640, 800, 1200] as const;

function isCloudinary(url: URL): boolean {
  return url.hostname === 'res.cloudinary.com' && url.pathname.includes(CLOUDINARY_UPLOAD_SEGMENT);
}

function isUnsplash(url: URL): boolean {
  return url.hostname === 'images.unsplash.com';
}

/**
 * Devuelve la URL de la imagen pedida al CDN con el ancho indicado, compresión automática
 * y formato moderno. Las URLs de otros orígenes se devuelven sin cambios.
 */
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
    // Si ya trae transformaciones propias, se respeta la URL original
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

/** Construye un `srcset` con varias resoluciones para que el navegador elija la justa. */
export function buildSrcSet(rawUrl: string | null | undefined, widths: readonly number[] = IMAGE_WIDTHS): string | undefined {
  if (!rawUrl) return undefined;
  const optimized = widths.map((w) => `${optimizeImageUrl(rawUrl, w)} ${w}w`);
  // Si el origen no admite redimensionado, todas las entradas son iguales: no tiene sentido el srcset
  if (new Set(optimized.map((entry) => entry.split(' ')[0])).size === 1) return undefined;
  return optimized.join(', ');
}

/** Ancho que usan las tarjetas del catálogo (también lo usa la precarga para acertar la caché). */
export const CARD_IMAGE_WIDTH = 640;
export const CARD_IMAGE_SIZES = '(min-width: 1024px) 25vw, (min-width: 768px) 33vw, (min-width: 640px) 50vw, 100vw';

const preloaded = new Set<string>();

/**
 * Descarga una imagen en segundo plano para que quede en la caché del navegador.
 * Si se pasan `srcset` y `sizes` (los mismos que usará el <img>), el navegador elige
 * exactamente la misma variante que va a mostrar (por ejemplo 800 px en pantallas de
 * alta densidad), así la foto no se descarga dos veces.
 * Devuelve una promesa que se resuelve al terminar (con éxito o no).
 */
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

/** Solo para tests. */
export function __resetPreloadedImages(): void {
  preloaded.clear();
}
