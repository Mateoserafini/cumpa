import { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma";
import { HttpError } from "./errorHandler.middleware";

/**
 * Rate limiting persistente en Postgres (tabla `rate_limit_hits`).
 *
 * A diferencia de un Map en memoria, los contadores se comparten entre todas las
 * instancias serverless de Vercel y sobreviven a los cold starts.
 * Si la base no responde, se registra el error y se deja pasar la petición (fail-open)
 * para no bloquear el login por un problema de infraestructura.
 */

export interface RateLimitRule {
  /** Cantidad máxima de eventos permitidos dentro de la ventana. */
  limit: number;
  /** Duración de la ventana (y del bloqueo) en milisegundos. */
  windowMs: number;
}

interface RateLimitRecord {
  key: string;
  count: number;
  windowStart: Date;
  blockedUntil: Date | null;
}

export class RateLimitStore {
  private async read(key: string): Promise<RateLimitRecord | null> {
    return prisma.rateLimitHit.findUnique({ where: { key } });
  }

  private isExpired(record: RateLimitRecord, rule: RateLimitRule, now: number): boolean {
    const windowOver = now - record.windowStart.getTime() > rule.windowMs;
    const blockOver = !record.blockedUntil || record.blockedUntil.getTime() <= now;
    return windowOver && blockOver;
  }

  /** Indica si la clave está bloqueada (alcanzó el límite dentro de la ventana). */
  async isBlocked(key: string, rule: RateLimitRule, now: number = Date.now()): Promise<boolean> {
    const record = await this.read(key);
    if (!record) return false;
    if (record.blockedUntil && record.blockedUntil.getTime() > now) return true;
    if (this.isExpired(record, rule, now)) return false;
    return record.count >= rule.limit;
  }

  /** Registra un evento y devuelve el contador resultante dentro de la ventana vigente. */
  async hit(key: string, rule: RateLimitRule, now: number = Date.now()): Promise<number> {
    const record = await this.read(key);
    const nowDate = new Date(now);

    let updated: RateLimitRecord;
    if (record && this.isExpired(record, rule, now)) {
      updated = await prisma.rateLimitHit.update({
        where: { key },
        data: { count: 1, windowStart: nowDate, blockedUntil: null },
      });
    } else {
      // Incremento atómico en la base (evita perder golpes con requests concurrentes)
      updated = await prisma.rateLimitHit.upsert({
        where: { key },
        create: { key, count: 1, windowStart: nowDate },
        update: { count: { increment: 1 } },
      });
    }

    if (updated.count >= rule.limit && !updated.blockedUntil) {
      await prisma.rateLimitHit.update({
        where: { key },
        data: { blockedUntil: new Date(now + rule.windowMs) },
      });
    }

    return updated.count;
  }

  /** Cantidad de eventos registrados en la ventana vigente. */
  async getCount(key: string, rule: RateLimitRule, now: number = Date.now()): Promise<number> {
    const record = await this.read(key);
    if (!record || this.isExpired(record, rule, now)) return 0;
    return record.count;
  }

  async reset(key: string): Promise<void> {
    await prisma.rateLimitHit.deleteMany({ where: { key } });
  }

  async resetBySuffix(suffix: string): Promise<void> {
    await prisma.rateLimitHit.deleteMany({ where: { key: { endsWith: suffix } } });
  }

  async resetAll(): Promise<void> {
    await prisma.rateLimitHit.deleteMany({});
  }

  /** Elimina registros vencidos (usado por el cron nocturno). */
  async purgeExpired(olderThanMs: number = 24 * 60 * 60 * 1000, now: number = Date.now()): Promise<number> {
    const cutoff = new Date(now - olderThanMs);
    const result = await prisma.rateLimitHit.deleteMany({
      where: {
        windowStart: { lt: cutoff },
        OR: [{ blockedUntil: null }, { blockedUntil: { lt: new Date(now) } }],
      },
    });
    return result.count;
  }
}

export const rateLimitStore = new RateLimitStore();

function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || "127.0.0.1";
}

function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.toLowerCase().trim() : "unknown";
}

// ====================================================================
// Login: bloqueo tras intentos FALLIDOS
// ====================================================================

/** 3 intentos fallidos por IP + email → bloqueo de 15 minutos. */
export const LOGIN_FAILURE_RULE: RateLimitRule = { limit: 3, windowMs: 15 * 60 * 1000 };
/** 20 intentos fallidos por IP (cualquier email) → bloqueo de 15 minutos (anti fuerza bruta distribuida). */
export const LOGIN_IP_FAILURE_RULE: RateLimitRule = { limit: 20, windowMs: 15 * 60 * 1000 };

export const LOGIN_BLOCKED_MESSAGE =
  "Ha superado el límite de 3 intentos fallidos de inicio de sesión. Por motivos de seguridad, espere 15 minutos o solicite ayuda restableciendo su clave mediante 'Olvidé mi contraseña'.";

export const loginRateLimiter = {
  maxAttempts: LOGIN_FAILURE_RULE.limit,
  windowMs: LOGIN_FAILURE_RULE.windowMs,

  pairKey(ip: string, email?: string): string {
    return `login:${ip}:${normalizeEmail(email)}`;
  },

  ipKey(ip: string): string {
    return `login-ip:${ip}`;
  },

  /** Fail-open: si la base no responde, no se bloquea el login. */
  async isBlocked(ip: string, email?: string): Promise<boolean> {
    try {
      const [pairBlocked, ipBlocked] = await Promise.all([
        rateLimitStore.isBlocked(this.pairKey(ip, email), LOGIN_FAILURE_RULE),
        rateLimitStore.isBlocked(this.ipKey(ip), LOGIN_IP_FAILURE_RULE),
      ]);
      return pairBlocked || ipBlocked;
    } catch (err) {
      console.error("⚠️ [RateLimit] No se pudo consultar el bloqueo de login (fail-open):", err);
      return false;
    }
  },

  async recordFailure(ip: string, email?: string): Promise<void> {
    try {
      await rateLimitStore.hit(this.pairKey(ip, email), LOGIN_FAILURE_RULE);
      await rateLimitStore.hit(this.ipKey(ip), LOGIN_IP_FAILURE_RULE);
    } catch (err) {
      console.error("⚠️ [RateLimit] No se pudo registrar el intento fallido:", err);
    }
  },

  async getAttempts(ip: string, email?: string): Promise<number> {
    return rateLimitStore.getCount(this.pairKey(ip, email), LOGIN_FAILURE_RULE);
  },

  /** Limpia contadores: por par IP+email, por email (todas las IPs) o todos. */
  async reset(ip?: string, email?: string): Promise<void> {
    try {
      if (!ip && !email) {
        await rateLimitStore.resetAll();
        return;
      }
      if (ip && email) {
        await rateLimitStore.reset(this.pairKey(ip, email));
        return;
      }
      if (email) {
        await rateLimitStore.resetBySuffix(`:${normalizeEmail(email)}`);
        return;
      }
      await rateLimitStore.reset(this.ipKey(ip!));
    } catch (err) {
      console.error("⚠️ [RateLimit] No se pudo limpiar el contador de login:", err);
    }
  },
};

/** Middleware que rechaza con 429 si la IP/email ya superó los intentos fallidos permitidos. */
export async function loginRateLimiterMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (await loginRateLimiter.isBlocked(getClientIp(req), req.body?.email)) {
      return next(new HttpError(429, LOGIN_BLOCKED_MESSAGE));
    }
  } catch (err) {
    console.error("⚠️ [RateLimit] No se pudo consultar el límite de login (fail-open):", err);
  }
  next();
}

// ====================================================================
// Límite general por cantidad de PETICIONES (registro, emails, postulaciones)
// ====================================================================

export interface RequestRateLimitOptions extends RateLimitRule {
  /** Prefijo que identifica el endpoint, por ejemplo "register". */
  bucket: string;
  /** Construye el identificador a limitar. Devolver null omite ese chequeo. */
  keys: (req: Request) => Array<string | null>;
  message?: string;
}

const DEFAULT_TOO_MANY_MESSAGE =
  "Realizó demasiadas solicitudes en poco tiempo. Por favor, espere unos minutos e intente nuevamente.";

export function requestRateLimit(options: RequestRateLimitOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const identifiers = options.keys(req).filter((k): k is string => Boolean(k));
      for (const identifier of identifiers) {
        const key = `${options.bucket}:${identifier}`;
        const count = await rateLimitStore.hit(key, options);
        if (count > options.limit) {
          res.setHeader("Retry-After", Math.ceil(options.windowMs / 1000).toString());
          return next(new HttpError(429, options.message || DEFAULT_TOO_MANY_MESSAGE));
        }
      }
    } catch (err) {
      console.error(`⚠️ [RateLimit] Error en límite "${options.bucket}" (fail-open):`, err);
    }
    next();
  };
}

const HOUR = 60 * 60 * 1000;

/** Registro: 5 cuentas por hora por IP. */
export const registerRateLimit = requestRateLimit({
  bucket: "register",
  limit: 5,
  windowMs: HOUR,
  keys: (req) => [`ip:${getClientIp(req)}`],
});

/** Emails de recuperación/verificación: 5 por hora por IP y 3 por hora por email. */
export function emailActionRateLimit(bucket: string) {
  return requestRateLimit({
    bucket,
    limit: 5,
    windowMs: HOUR,
    keys: (req) => [`ip:${getClientIp(req)}`],
  });
}

export function emailTargetRateLimit(bucket: string) {
  return requestRateLimit({
    bucket,
    limit: 3,
    windowMs: HOUR,
    keys: (req) => [typeof req.body?.email === "string" ? `email:${normalizeEmail(req.body.email)}` : null],
  });
}

/** Postulaciones: 10 por hora por usuario autenticado. */
export const applicationRateLimit = requestRateLimit({
  bucket: "apply",
  limit: 10,
  windowMs: HOUR,
  keys: (req) => [req.user ? `user:${req.user.id}` : `ip:${getClientIp(req)}`],
});
