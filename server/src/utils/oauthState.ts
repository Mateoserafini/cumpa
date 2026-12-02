import crypto from "crypto";
import { Role } from "@prisma/client";
import { getJwtSecret } from "../config/jwt";

export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export interface OAuthStatePayload {
  role: Role;
  nonce: string;
  exp: number;
}

export function isValidOAuthNonce(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(value);
}

function getStateSecret(): string {
  return process.env.OAUTH_STATE_SECRET || `${getJwtSecret()}::oauth-state`;
}

function sign(data: string): string {
  return crypto.createHmac("sha256", getStateSecret()).update(data).digest("base64url");
}

export function createOAuthState(role: Role, nonce: string, now: number = Date.now()): string {
  const payload: OAuthStatePayload = { role, nonce, exp: now + OAUTH_STATE_TTL_MS };
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${data}.${sign(data)}`;
}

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
