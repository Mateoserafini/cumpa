import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { v2 as cloudinary } from "cloudinary";
import multer from "multer";
import { HttpError } from "../middlewares/errorHandler.middleware";

function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET &&
      !process.env.CLOUDINARY_CLOUD_NAME.includes("tu_cloudinary")
  );
}

const isConfigured = isCloudinaryConfigured();

if (isConfigured) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
} else {
  console.warn("⚠️ [Cloudinary] Credenciales no configuradas. Se operará en Modo Fallback (URLs simuladas).");
}

export const MAX_UPLOAD_FILE_SIZE = 5 * 1024 * 1024; // 5 MB por archivo
export const MAX_ANIMAL_IMAGES = 5;

const IMAGE_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const DOCUMENT_MIME_TYPES = [...IMAGE_MIME_TYPES, "application/pdf"];

// ====================================================================
// Detección del tipo real del archivo (magic bytes): el mimetype lo declara el cliente
// y no es confiable.
// ====================================================================

export type DetectedFileType = "jpeg" | "png" | "webp" | "pdf";

export function detectFileType(buffer: Buffer | undefined): DetectedFileType | null {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpeg";
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buffer.toString("ascii", 0, 5) === "%PDF-") return "pdf";
  return null;
}

const IMAGE_TYPES: ReadonlySet<DetectedFileType> = new Set(["jpeg", "png", "webp"]);
const DOCUMENT_TYPES: ReadonlySet<DetectedFileType> = new Set(["jpeg", "png", "webp", "pdf"]);

function mimeFilter(allowed: string[], message: string): multer.Options["fileFilter"] {
  return (_req, file, cb) => {
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new HttpError(400, message));
    }
  };
}

/** Multer para fotos (animales y reportes de seguimiento): solo JPG, PNG o WEBP. */
export const uploadImages = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_FILE_SIZE, files: MAX_ANIMAL_IMAGES },
  fileFilter: mimeFilter(IMAGE_MIME_TYPES, "Formato de imagen no soportado. Se permiten JPG, PNG y WEBP."),
});

/** Multer para documentación legal (constancia de CUIT): imagen o PDF. */
export const uploadDocument = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_FILE_SIZE, files: 1 },
  fileFilter: mimeFilter(DOCUMENT_MIME_TYPES, "Formato de archivo no soportado. Se permiten JPG, PNG, WEBP y PDF."),
});

/** @deprecated Usar uploadImages o uploadDocument según el caso. */
export const upload = uploadDocument;

/**
 * Middleware que verifica, por su contenido real, que los archivos recibidos sean del tipo esperado.
 * Debe ir después de multer.
 */
export function verifyFileSignatures(kind: "image" | "document") {
  const allowed = kind === "image" ? IMAGE_TYPES : DOCUMENT_TYPES;
  return (req: Request, _res: Response, next: NextFunction): void => {
    const files: Express.Multer.File[] = [];
    if (req.file) files.push(req.file);
    if (Array.isArray(req.files)) files.push(...req.files);
    else if (req.files && typeof req.files === "object") {
      for (const list of Object.values(req.files)) files.push(...list);
    }

    for (const file of files) {
      const detected = detectFileType(file.buffer);
      if (!detected || !allowed.has(detected)) {
        return next(
          new HttpError(
            400,
            kind === "image"
              ? "El archivo no es una imagen válida (JPG, PNG o WEBP)."
              : "El archivo no es un documento válido (JPG, PNG, WEBP o PDF)."
          )
        );
      }
    }
    next();
  };
}

// ====================================================================
// Subida a Cloudinary
// ====================================================================

export interface UploadResult {
  url: string;
  publicId: string;
}

export interface UploadOptions {
  /**
   * Sube el archivo como recurso "authenticated": no es accesible por URL pública y
   * solo se puede ver con una URL firmada temporal (documentación legal).
   */
  private?: boolean;
}

/** Prefijo con el que se guardan en la base las referencias a documentos privados. */
const PRIVATE_DOCUMENT_PREFIX = "cld-auth:";

/**
 * Sube un buffer de archivo a Cloudinary o devuelve una URL simulada en desarrollo.
 * El public_id es siempre aleatorio (no se usa el nombre original: no debe ser adivinable).
 */
export async function uploadToCloudinary(
  fileBuffer: Buffer,
  folder: string = "cumpa",
  _originalFilename?: string,
  options: UploadOptions = {}
): Promise<UploadResult> {
  const randomId = crypto.randomUUID();

  if (!isConfigured) {
    if (options.private) {
      return { url: `${PRIVATE_DOCUMENT_PREFIX}image:pdf:${folder}/mock_${randomId}`, publicId: `${folder}/mock_${randomId}` };
    }
    return {
      url: `https://images.unsplash.com/photo-1543466835-00a7907e9de1?q=80&w=800&auto=format&fit=crop`,
      publicId: `${folder}/mock_${randomId}`,
    };
  }

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: randomId,
        resource_type: "image", // Cloudinary trata los PDF como recursos de tipo imagen
        type: options.private ? "authenticated" : "upload",
        allowed_formats: options.private ? ["jpg", "jpeg", "png", "webp", "pdf"] : ["jpg", "jpeg", "png", "webp"],
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error("Error desconocido al subir a Cloudinary"));
          return;
        }
        if (options.private) {
          // Se guarda una referencia (no una URL pública): tipo, formato y public_id
          resolve({
            url: `${PRIVATE_DOCUMENT_PREFIX}${result.resource_type}:${result.format}:${result.public_id}`,
            publicId: result.public_id,
          });
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    uploadStream.end(fileBuffer);
  });
}

/** Elimina un recurso de Cloudinary (best-effort: los errores se registran y no se propagan). */
export async function deleteFromCloudinary(publicId: string, options: UploadOptions = {}): Promise<void> {
  if (!isConfigured || !publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: "image",
      type: options.private ? "authenticated" : "upload",
    });
  } catch (err) {
    console.error("⚠️ [Cloudinary] No se pudo eliminar el recurso huérfano:", err);
  }
}

/** Vigencia de las URLs firmadas de documentos privados. */
export const PRIVATE_DOCUMENT_URL_TTL_SECONDS = 10 * 60;

/**
 * Convierte la referencia guardada de un documento en una URL accesible:
 * - Documentos privados ("cld-auth:...") → URL firmada que vence en 10 minutos.
 * - Valores antiguos (URL pública) → se devuelven sin cambios.
 */
export function resolveDocumentUrl(stored: string | null | undefined): string | null {
  if (!stored) return null;
  if (!stored.startsWith(PRIVATE_DOCUMENT_PREFIX)) return stored;

  const [resourceType, format, ...rest] = stored.slice(PRIVATE_DOCUMENT_PREFIX.length).split(":");
  const publicId = rest.join(":");
  if (!resourceType || !format || !publicId) return null;

  if (!isConfigured) {
    return `https://example.com/documento-privado/${encodeURIComponent(publicId)}.${format}`;
  }

  return cloudinary.utils.private_download_url(publicId, format, {
    resource_type: resourceType,
    type: "authenticated",
    expires_at: Math.floor(Date.now() / 1000) + PRIVATE_DOCUMENT_URL_TTL_SECONDS,
  });
}

export default cloudinary;
