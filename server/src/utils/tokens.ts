import crypto from "crypto";

export const ONE_TIME_TOKEN_HEX_LENGTH = 64;

export function generateOneTimeToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function isOneTimeTokenFormat(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}
