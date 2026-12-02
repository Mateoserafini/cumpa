import { Request, Response, NextFunction } from "express";

export class HttpError extends Error {
  public statusCode: number;
  public details?: any;

  constructor(statusCode: number, message: string, details?: any) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

const PRISMA_INTERNAL_ERROR_NAMES = new Set([
  "PrismaClientKnownRequestError",
  "PrismaClientUnknownRequestError",
  "PrismaClientRustPanicError",
  "PrismaClientValidationError",
]);

export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  if (err?.name === "MulterError") {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Cada archivo puede pesar como máximo 5 MB."
        : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
          ? "Se enviaron más archivos de los permitidos."
          : `Error al subir el archivo: ${err.message}`;
    res.status(400).json({ message });
    return;
  }

  if (err?.code === "P2002") {
    res.status(409).json({ message: "Ya existe un registro con esos datos únicos." });
    return;
  }

  if (err?.code === "P2025") {
    res.status(404).json({ message: "El recurso solicitado no existe." });
    return;
  }

  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ message: "Cuerpo de la petición JSON inválido." });
    return;
  }

  if (err?.type === "entity.too.large" || err?.status === 413) {
    res.status(413).json({ message: "El cuerpo de la petición es demasiado grande." });
    return;
  }

  const clientStatus = typeof err?.status === "number" ? err.status : err?.statusCode;
  if (typeof clientStatus === "number" && clientStatus >= 400 && clientStatus < 500) {
    res.status(clientStatus).json({ message: "La petición es inválida." });
    return;
  }

  console.error("❌ Error no controlado en el servidor:", err);

  if (err?.name === "PrismaClientInitializationError") {
    res.status(500).json({ message: "Error de conexión o configuración de la base de datos." });
    return;
  }

  if (err?.name && PRISMA_INTERNAL_ERROR_NAMES.has(err.name)) {
    res.status(500).json({ message: "Error interno al procesar los datos." });
    return;
  }

  const message =
    process.env.NODE_ENV === "production"
      ? "Ocurrió un error interno en el servidor."
      : err?.message || "Ocurrió un error interno en el servidor.";

  res.status(500).json({
    message,
    ...(process.env.NODE_ENV !== "production" && err?.stack ? { stack: err.stack } : {}),
  });
}
