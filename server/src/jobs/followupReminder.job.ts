import cron from "node-cron";
import prisma from "../config/prisma";
import emailService from "../modules/notifications/email.service";
import { FollowUpStatus, ReportStatus } from "@prisma/client";

export interface FollowUpReminderJobResult {
  remindersSent: number;
  failed: number;
}

/** Tamaño de lote: acota memoria y duración de cada consulta. */
export const JOB_BATCH_SIZE = 50;
/** Presupuesto de tiempo por ejecución (la función de Vercel tiene maxDuration = 60 s). */
export const JOB_TIME_BUDGET_MS = 45 * 1000;

/**
 * Ejecuta el control diario de recordatorios preventivos de seguimiento
 * (3 días antes de la fecha límite mensual).
 *
 * Es idempotente: antes de enviar cada email "reclama" el reporte con un UPDATE condicionado
 * (reminderSentAt: null → ahora). Si el cron corre dos veces en paralelo, solo una ejecución
 * gana el reclamo y envía. Si el envío falla, se revierte para reintentar al día siguiente.
 */
export async function runFollowUpReminderJob(): Promise<FollowUpReminderJobResult> {
  console.log("⏰ [Cron] Ejecutando control diario de recordatorios preventivos de seguimiento...");
  const startedAt = Date.now();
  const now = new Date();
  const inThreeDays = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  let remindersSent = 0;
  let failed = 0;
  const processedIds: string[] = [];

  while (Date.now() - startedAt < JOB_TIME_BUDGET_MS) {
    const batch = await prisma.followUpReport.findMany({
      where: {
        id: { notIn: processedIds },
        status: ReportStatus.PENDIENTE,
        reminderSentAt: null,
        dueDate: {
          gte: now,
          lte: inThreeDays,
        },
        followUp: {
          deletedAt: null,
          status: { not: FollowUpStatus.COMPLETADO },
          adopter: { deletedAt: null },
        },
      },
      take: JOB_BATCH_SIZE,
      orderBy: { dueDate: "asc" },
      include: {
        followUp: {
          include: {
            adopter: { select: { email: true, name: true } },
            animal: { select: { name: true } },
          },
        },
      },
    });

    if (batch.length === 0) break;

    for (const report of batch) {
      processedIds.push(report.id);

      // 1. Reclamar el reporte (solo una ejecución concurrente lo consigue)
      const claimed = await prisma.followUpReport.updateMany({
        where: { id: report.id, reminderSentAt: null, status: ReportStatus.PENDIENTE },
        data: { reminderSentAt: new Date() },
      });
      if (claimed.count === 0) continue;

      // 2. Enviar; si falla, liberar el reclamo para reintentar en la próxima ejecución
      try {
        const emailRes = await emailService.sendFollowUpReminderEmail(
          report.followUp.adopter.email,
          report.followUp.adopter.name,
          report.followUp.animal.name,
          report.monthNumber,
          report.dueDate
        );

        if (emailRes.success === false) {
          throw new Error(emailRes.error || "Envío rechazado por el servidor SMTP");
        }
        remindersSent += 1;
      } catch (error) {
        failed += 1;
        console.error(`❌ [Cron] Falló el recordatorio del reporte ${report.id}:`, error);
        await prisma.followUpReport
          .updateMany({ where: { id: report.id }, data: { reminderSentAt: null } })
          .catch((err: unknown) => console.error("❌ [Cron] No se pudo revertir el reclamo:", err));
      }
    }

    if (batch.length < JOB_BATCH_SIZE) break;
  }

  if (remindersSent > 0) {
    console.log(`✅ [Cron] Se despacharon ${remindersSent} recordatorios preventivos.`);
  }

  return { remindersSent, failed };
}

/**
 * Job diario a las 09:00 hs (America/Argentina/Buenos_Aires) para entornos con proceso persistente.
 */
export function startFollowUpReminderJob(): void {
  cron.schedule(
    "0 9 * * *",
    async () => {
      try {
        await runFollowUpReminderJob();
      } catch (error) {
        console.error("❌ [Cron] Error en job de recordatorios preventivos:", error);
      }
    },
    { timezone: "America/Argentina/Buenos_Aires" }
  );
}
