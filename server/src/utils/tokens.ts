import crypto from "crypto";

/** Largo en hex de los tokens de un solo uso (32 bytes aleatorios). */
export const ONE_TIME_TOKEN_HEX_LENGTH = 64;

/** Genera un token aleatorio criptográficamente seguro (hex de 64 caracteres). */
export function generateOneTimeToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Hash SHA-256 (hex) de un token de un solo uso.
 * En la base solo se guarda el hash: si la DB se filtra, los tokens no sirven.
 */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/** Valida que el valor sea un string hex de 64 caracteres (formato de los tokens emitidos). */
export function isOneTimeTokenFormat(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}
