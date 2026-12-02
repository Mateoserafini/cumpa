import crypto from "crypto";
import { Router, Request, Response, NextFunction } from "express";
import { HttpError } from "../../middlewares/errorHandler.middleware";
import { runFollowUpReminderJob } from "../../jobs/followupReminder.job";
import { runFollowUpBreachAlertJob } from "../../jobs/followupBreachAlert.job";
import { runTokenCleanupJob } from "../../jobs/tokenCleanup.job";

const router = Router();

const PLACEHOLDER_CRON_SECRET = "genera_una_clave_secreta_aleatoria_segura";

export function verifyCronSecret(req: Request, _res: Response, next: NextFunction): void {
  const configuredSecret = process.env.CRON_SECRET?.trim();

  if (!configuredSecret || configuredSecret === PLACEHOLDER_CRON_SECRET) {
    return next(
      new HttpError(
        503,
        "CRON_SECRET no está configurado en el servidor. Configure la variable de entorno antes de habilitar Vercel Cron Jobs."
      )
    );
  }

  const authHeader = req.headers.authorization || "";
  const expectedHeader = `Bearer ${configuredSecret}`;

  const authBuffer = Buffer.from(authHeader);
  const expectedBuffer = Buffer.from(expectedHeader);

  if (
    authBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(authBuffer, expectedBuffer)
  ) {
    return next(new HttpError(401, "No autorizado para ejecutar tareas programadas."));
  }

  next();
}

router.use(verifyCronSecret);

router.get("/followup-reminders", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await runFollowUpReminderJob();
    res.status(200).json({
      ok: true,
      job: "followup-reminders",
      executedAt: new Date().toISOString(),
      ...result,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/nightly-maintenance", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const breachResult = await runFollowUpBreachAlertJob();
    const cleanupResult = await runTokenCleanupJob();

    res.status(200).json({
      ok: true,
      job: "nightly-maintenance",
      executedAt: new Date().toISOString(),
      breachAlert: breachResult,
      tokenCleanup: cleanupResult,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
