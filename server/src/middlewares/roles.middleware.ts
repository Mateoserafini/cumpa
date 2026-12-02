import { Request, Response, NextFunction } from "express";
import { Role } from "@prisma/client";
import { HttpError } from "./errorHandler.middleware";
import prisma from "../config/prisma";

export function requireRoles(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new HttpError(401, "No autenticado."));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new HttpError(
          403,
          `Acceso denegado. Se requiere uno de los siguientes roles: ${allowedRoles.join(", ")}.`
        )
      );
    }

    next();
  };
}

export async function requireVerifiedPublisher(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    return next(new HttpError(401, "No autenticado."));
  }

  if (req.user.role === Role.PARTICULAR || req.user.role === Role.ADMIN) {
    return next();
  }

  const profile = await prisma.institutionalProfile.findUnique({
    where: { userId: req.user.id },
  });

  if (!profile || profile.deletedAt !== null || profile.verificationStatus !== "APROBADA") {
    return next(
      new HttpError(
        403,
        "Su cuenta institucional requiere aprobación previa del CUIT y documentación para realizar esta acción."
      )
    );
  }

  next();
}
