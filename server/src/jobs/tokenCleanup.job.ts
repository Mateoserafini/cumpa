import cron from "node-cron";
import prisma from "../config/prisma";
import { rateLimitStore } from "../middlewares/rateLimiter.middleware";

export interface TokenCleanupJobResult {
  tokensCleaned: number;
  verificationTokensCleaned: number;
  rateLimitRecordsPurged: number;
}

/**
 * Purgado nocturno: tokens de restablecimiento y de verificación vencidos, y contadores
 * de rate limiting que ya no están vigentes.
 */
export async function runTokenCleanupJob(): Promise<TokenCleanupJobResult> {
  console.log("⏰ [Cron] Ejecutando purgado de tokens y contadores vencidos...");
  const now = new Date();

  const result = await prisma.user.updateMany({
    where: {
      resetPasswordExpires: {
        lt: now,
      },
    },
    data: {
      resetPasswordToken: null,
      resetPasswordExpires: null,
    },
  });

  const verification = await prisma.user.updateMany({
    where: {
      verificationExpires: {
        lt: now,
      },
    },
    data: {
      verificationToken: null,
      verificationExpires: null,
    },
  });

  let rateLimitRecordsPurged = 0;
  try {
    rateLimitRecordsPurged = await rateLimitStore.purgeExpired();
  } catch (err) {
    console.error("⚠️ [Cron] No se pudieron purgar los contadores de rate limiting:", err);
  }

  console.log(
    `🧹 [Cron] Limpieza: ${result.count} tokens de reset, ${verification.count} de verificación, ${rateLimitRecordsPurged} contadores.`
  );
  return {
    tokensCleaned: result.count,
    verificationTokensCleaned: verification.count,
    rateLimitRecordsPurged,
  };
}

/**
 * Job diario a las 03:00 hs (misma cadencia que el cron nocturno de Vercel) (America/Argentina/Buenos_Aires) para entornos con proceso persistente.
 */
export function startTokenCleanupJob(): void {
  cron.schedule(
    "0 3 * * *",
    async () => {
      try {
        await runTokenCleanupJob();
      } catch (error) {
        console.error("❌ [Cron] Error en job de limpieza de tokens:", error);
      }
    },
    { timezone: "America/Argentina/Buenos_Aires" }
  );
}
