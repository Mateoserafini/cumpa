/**
 * Compresión de fotos en el navegador antes de subirlas.
 *
 * El backend corre en funciones serverless de Vercel, que rechazan cualquier petición
 * de más de 4,5 MB. Una sola foto de celular suele pesar 3-8 MB, así que se redimensionan
 * (lado mayor ≤ 1600 px) y se recomprimen a WebP hasta entrar en el presupuesto total.
 */

/** Presupuesto total para las imágenes de una petición (deja margen para los demás campos). */
export const MAX_UPLOAD_TOTAL_BYTES = Math.floor(3.8 * 1024 * 1024);
export const DEFAULT_MAX_DIMENSION = 1600;
export const DEFAULT_QUALITY = 0.82;

/** Timeout para peticiones con archivos (redes móviles lentas). */
export const UPLOAD_TIMEOUT_MS = 120_000;

export interface EncodeOptions {
  maxDimension: number;
  quality: number;
  mimeType: string;
}

/** Recibe un archivo y devuelve el Blob re-codificado (o null si el navegador no puede). */
export type ImageEncoder = (file: File, options: EncodeOptions) => Promise<Blob | null>;

/** Tiempo máximo para decodificar una foto; si se excede se sube el archivo original. */
const DECODE_TIMEOUT_MS = 10_000;

function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file);
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      reject(new Error('Tiempo de decodificación excedido'));
    }, DECODE_TIMEOUT_MS);
    img.onload = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/** Indica si el navegador puede re-codificar imágenes con <canvas>. */
function canvasSupported(): boolean {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') return false;
  if (typeof HTMLCanvasElement.prototype.toBlob !== 'function') return false;
  // jsdom (tests) y algunos navegadores restringidos no implementan el contexto 2D
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false;
  return true;
}

/** Codificador por defecto basado en <canvas>. */
export const canvasEncoder: ImageEncoder = async (file, { maxDimension, quality, mimeType }) => {
  if (!canvasSupported()) return null;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const source = await loadBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));

    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);
    if ('close' in source && typeof source.close === 'function') source.close();

    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mimeType, quality));
  } catch {
    return null;
  }
};

function renameWithExtension(name: string, mimeType: string): string {
  const ext = mimeType === 'image/webp' ? 'webp' : mimeType === 'image/png' ? 'png' : 'jpg';
  const base = name.replace(/\.[^.]+$/, '') || 'foto';
  return `${base}.${ext}`;
}

/**
 * Redimensiona y recomprime una imagen. Si el resultado no es más liviano que el original
 * (o el navegador no puede procesarla), devuelve el archivo original.
 */
export async function compressImage(
  file: File,
  options: Partial<EncodeOptions> = {},
  encoder: ImageEncoder = canvasEncoder
): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  const settings: EncodeOptions = {
    maxDimension: options.maxDimension ?? DEFAULT_MAX_DIMENSION,
    quality: options.quality ?? DEFAULT_QUALITY,
    mimeType: options.mimeType ?? 'image/webp',
  };

  const blob = await encoder(file, settings);
  if (!blob || blob.size === 0 || blob.size >= file.size) return file;

  const mimeType = blob.type || settings.mimeType;
  return new File([blob], renameWithExtension(file.name, mimeType), {
    type: mimeType,
    lastModified: Date.now(),
  });
}

const totalSize = (files: File[]) => files.reduce((acc, f) => acc + f.size, 0);

/**
 * Prepara un conjunto de fotos para enviarlas en una sola petición: las comprime y, si
 * todavía superan el presupuesto, reintenta con menor calidad y resolución.
 * Lanza un Error con un mensaje claro si no es posible entrar en el límite.
 */
export async function prepareImagesForUpload(
  files: File[],
  maxTotalBytes: number = MAX_UPLOAD_TOTAL_BYTES,
  encoder: ImageEncoder = canvasEncoder
): Promise<File[]> {
  if (files.length === 0) return files;

  const attempts: Array<Partial<EncodeOptions>> = [
    { maxDimension: DEFAULT_MAX_DIMENSION, quality: DEFAULT_QUALITY },
    { maxDimension: 1280, quality: 0.72 },
    { maxDimension: 1024, quality: 0.62 },
  ];

  let prepared = files;
  for (const attempt of attempts) {
    // Cada intento parte de los originales para no acumular pérdidas de calidad
    prepared = await Promise.all(files.map((file) => compressImage(file, attempt, encoder)));
    if (totalSize(prepared) <= maxTotalBytes) return prepared;
  }

  throw new Error(
    'Las fotos son demasiado pesadas para enviarlas juntas. Probá con menos imágenes o con fotos de menor resolución.'
  );
}
