import { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma";
import { HttpError } from "./errorHandler.middleware";

export interface RateLimitRule {
  limit: number;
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

  async isBlocked(key: string, rule: RateLimitRule, now: number = Date.now()): Promise<boolean> {
    const record = await this.read(key);
    if (!record) return false;
    if (record.blockedUntil && record.blockedUntil.getTime() > now) return true;
    if (this.isExpired(record, rule, now)) return false;
    return record.count >= rule.limit;
  }

  async hit(
    key: string,
    rule: RateLimitRule,
    now: number = Date.now(),
    blockOnExceed: boolean = false
  ): Promise<number> {
    const record = await this.read(key);
    const nowDate = new Date(now);

    let updated: RateLimitRecord;
    if (record && this.isExpired(record, rule, now)) {
      updated = await prisma.rateLimitHit.update({
        where: { key },
        data: { count: 1, windowStart: nowDate, blockedUntil: null },
      });
    } else {
      updated = await prisma.rateLimitHit.upsert({
        where: { key },
        create: { key, count: 1, windowStart: nowDate },
        update: { count: { increment: 1 } },
      });
    }

    const shouldBlock = blockOnExceed ? updated.count > rule.limit : updated.count >= rule.limit;
    if (shouldBlock && !updated.blockedUntil) {
      await prisma.rateLimitHit.update({
        where: { key },
        data: { blockedUntil: new Date(now + rule.windowMs) },
      });
    }

    return updated.count;
  }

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

export const LOGIN_FAILURE_RULE: RateLimitRule = { limit: 3, windowMs: 15 * 60 * 1000 };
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

export interface RequestRateLimitOptions extends RateLimitRule {
  bucket: string;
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
        const count = await rateLimitStore.hit(key, options, Date.now(), true);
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

export const registerRateLimit = requestRateLimit({
  bucket: "register",
  limit: 5,
  windowMs: HOUR,
  keys: (req) => [`ip:${getClientIp(req)}`],
});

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

export const applicationRateLimit = requestRateLimit({
  bucket: "apply",
  limit: 10,
  windowMs: HOUR,
  keys: (req) => [req.user ? `user:${req.user.id}` : `ip:${getClientIp(req)}`],
});

export function userActionRateLimit(bucket: string, limit: number = 20) {
  return requestRateLimit({
    bucket,
    limit,
    windowMs: HOUR,
    keys: (req) => [req.user ? `user:${req.user.id}` : `ip:${getClientIp(req)}`],
  });
}
