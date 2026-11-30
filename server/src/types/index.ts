import { Role } from "@prisma/client";

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  name: string;
  isEmailVerified: boolean;
}

export interface JwtUserPayload {
  id: string;
  email: string;
  role: Role;
  /** Versión de sesión: si no coincide con User.tokenVersion, el token fue revocado. */
  tv?: number;
}
