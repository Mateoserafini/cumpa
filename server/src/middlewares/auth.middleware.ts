import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import prisma from "../config/prisma";
import { getJwtSecret, JWT_ALGORITHM } from "../config/jwt";
import { HttpError } from "./errorHandler.middleware";
import { JwtUserPayload } from "../types";

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  return authHeader && authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] || null : null;
}

/**
 * Verifica firma, algoritmo y vigencia del JWT, y que la sesión no haya sido revocada
 * (tokenVersion). Devuelve el usuario activo o lanza HttpError 401.
 */
async function resolveUserFromToken(token: string) {
  let decoded: JwtUserPayload;
  try {
    decoded = jwt.verify(token, getJwtSecret(), { algorithms: [JWT_ALGORITHM] }) as JwtUserPayload;
  } catch (err: any) {
    if (err?.name === "TokenExpiredError") {
      throw new HttpError(401, "La sesión ha expirado. Inicie sesión nuevamente.");
    }
    if (err?.name === "JsonWebTokenError" || err?.name === "NotBeforeError") {
      throw new HttpError(401, "Token de autenticación inválido.");
    }
    throw err;
  }

  if (!decoded || typeof decoded.id !== "string") {
    throw new HttpError(401, "Token de autenticación inválido.");
  }

  const user = await prisma.user.findFirst({
    where: { id: decoded.id, deletedAt: null },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isEmailVerified: true,
      tokenVersion: true,
    },
  });

  if (!user) {
    throw new HttpError(401, "Token inválido: Usuario no encontrado o inactivo.");
  }

  if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    throw new HttpError(401, "La sesión fue revocada. Inicie sesión nuevamente.");
  }

  const { tokenVersion: _tv, ...safeUser } = user;
  return safeUser;
}

/**
 * Verifica el JWT del header Authorization y carga el usuario activo en req.user.
 */
export async function authenticateToken(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    return next(new HttpError(401, "Acceso no autorizado: Token no proporcionado."));
  }

  try {
    req.user = await resolveUserFromToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Igual que authenticateToken pero no exige sesión: si el token falta o es inválido,
 * la petición sigue como anónima (req.user queda sin definir).
 */
export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) return next();
  try {
    req.user = await resolveUserFromToken(token);
  } catch {
    req.user = undefined;
  }
  next();
}
