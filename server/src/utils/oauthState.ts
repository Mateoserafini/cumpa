import crypto from "crypto";
import { Role } from "@prisma/client";
import { getJwtSecret } from "../config/jwt";

/** Vigencia del parámetro `state` de OAuth (tiempo máximo para completar el login en Google). */
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export interface OAuthStatePayload {
  /** Rol solicitado al registrarse (ya saneado: nunca ADMIN). */
  role: Role;
  /** Nonce generado por el navegador y guardado en sessionStorage (anti login-CSRF). */
  nonce: string;
  /** Vencimiento (epoch ms). */
  exp: number;
}

/** Nonce aceptado: 16 a 64 caracteres alfanuméricos, guiones o guiones bajos. */
export function isValidOAuthNonce(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(value);
}

function getStateSecret(): string {
  return process.env.OAUTH_STATE_SECRET || `${getJwtSecret()}::oauth-state`;
}

function sign(data: string): string {
  return crypto.createHmac("sha256", getStateSecret()).update(data).digest("base64url");
}

/** Crea un `state` firmado con HMAC que transporta rol, nonce y vencimiento. */
export function createOAuthState(role: Role, nonce: string, now: number = Date.now()): string {
  const payload: OAuthStatePayload = { role, nonce, exp: now + OAUTH_STATE_TTL_MS };
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${data}.${sign(data)}`;
}

/**
 * Verifica firma y vencimiento del `state`. Devuelve el payload o `null` si fue
 * alterado, falsificado o expiró.
 */
export function verifyOAuthState(rawState: unknown, now: number = Date.now()): OAuthStatePayload | null {
  if (typeof rawState !== "string" || rawState.length > 1024) return null;
  const parts = rawState.split(".");
  if (parts.length !== 2) return null;
  const [data, signature] = parts;

  const expected = Buffer.from(sign(data));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as OAuthStatePayload;
    if (typeof payload.exp !== "number" || payload.exp < now) return null;
    if (!isValidOAuthNonce(payload.nonce)) return null;
    if (typeof payload.role !== "string") return null;
    return payload;
  } catch {
    return null;
  }
}
