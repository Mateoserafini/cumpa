import cron from "node-cron";
import prisma from "../config/prisma";
import emailService, { EmailResponse } from "../modules/notifications/email.service";
import { ReportStatus, FollowUpStatus, Prisma } from "@prisma/client";
import { JOB_BATCH_SIZE, JOB_TIME_BUDGET_MS } from "./followupReminder.job";

export interface FollowUpBreachAlertJobResult {
  overdueMarked: number;
  criticalEscalated: number;
  alertsSent: number;
  followUpsClosed: number;
  failed: number;
}

const OPEN_FOLLOWUP_STATUSES: FollowUpStatus[] = [
  FollowUpStatus.ACTIVO,
  FollowUpStatus.EN_MORA,
  FollowUpStatus.ALERTA_DISPARADA,
];

const reportWithParticipants = {
  followUp: {
    include: {
      guardian: { select: { email: true, name: true } },
      adopter: { select: { name: true } },
      animal: { select: { name: true } },
    },
  },
} satisfies Prisma.FollowUpReportInclude;

type ReportWithParticipants = Prisma.FollowUpReportGetPayload<{ include: typeof reportWithParticipants }>;

/**
 * Recorre en lotes los reportes que cumplen `where` (excluyendo los ya procesados en esta
 * ejecución) hasta agotarlos o consumir el presupuesto de tiempo.
 */
async function forEachInBatches(
  where: Prisma.FollowUpReportWhereInput,
  startedAt: number,
  handler: (report: ReportWithParticipants) => Promise<void>
): Promise<void> {
  const processedIds: string[] = [];
  while (Date.now() - startedAt < JOB_TIME_BUDGET_MS) {
    const batch = await prisma.followUpReport.findMany({
      where: { ...where, id: { notIn: processedIds } },
      take: JOB_BATCH_SIZE,
      orderBy: { dueDate: "asc" },
      include: reportWithParticipants,
    });
    if (batch.length === 0) return;
    for (const report of batch) {
      processedIds.push(report.id);
      await handler(report);
    }
    if (batch.length < JOB_BATCH_SIZE) return;
  }
}

function assertSent(res: EmailResponse): void {
  if (res.success === false) {
    throw new Error(res.error || "Envío rechazado por el servidor SMTP");
  }
}

/**
 * Ejecuta el control diario de mora y escalamiento de incumplimientos:
 * 1. Reportes PENDIENTE vencidos → ATRASADO; FollowUp ACTIVO → EN_MORA.
 * 2. Reportes ATRASADO con más de 14 días → INCUMPLIDO; FollowUp → ALERTA_DISPARADA.
 * 3. Envío de alertas pendientes (mora y críticas) al tutor, con reclamo previo e idempotente.
 * 4. Cierre de seguimientos vencidos sin reportes pendientes.
 *
 * Los cambios de estado usan UPDATE condicionados: si el cron se ejecuta dos veces en paralelo,
 * cada transición y cada email ocurren una sola vez. Un email fallido se reintenta al día siguiente.
 */
export async function runFollowUpBreachAlertJob(): Promise<FollowUpBreachAlertJobResult> {
  console.log("⏰ [Cron] Ejecutando control diario de mora y escalamiento de incumplimientos...");
  const startedAt = Date.now();
  const now = new Date();
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  let overdueMarked = 0;
  let criticalEscalated = 0;
  let alertsSent = 0;
  let followUpsClosed = 0;
  let failed = 0;

  const activeFollowUpFilter: Prisma.FollowUpWhereInput = {
    deletedAt: null,
    status: { not: FollowUpStatus.COMPLETADO },
  };

  // 1. Mora inicial (reportes que recién vencieron)
  await forEachInBatches(
    { status: ReportStatus.PENDIENTE, dueDate: { lt: now }, followUp: activeFollowUpFilter },
    startedAt,
    async (report) => {
      try {
        const claimed = await prisma.followUpReport.updateMany({
          where: { id: report.id, status: ReportStatus.PENDIENTE },
          data: { status: ReportStatus.ATRASADO },
        });
        if (claimed.count === 0) return;
        overdueMarked += 1;

        // Solo pasa a EN_MORA si estaba ACTIVO (nunca degradar desde ALERTA_DISPARADA)
        await prisma.followUp.updateMany({
          where: { id: report.followUpId, status: FollowUpStatus.ACTIVO },
          data: { status: FollowUpStatus.EN_MORA },
        });
      } catch (error) {
        failed += 1;
        console.error(`❌ [Cron] Error procesando mora inicial del reporte ${report.id}:`, error);
      }
    }
  );

  // 2. Escalamiento crítico: atrasados con más de 14 días sin regularizar
  await forEachInBatches(
    { status: ReportStatus.ATRASADO, dueDate: { lt: fourteenDaysAgo }, followUp: activeFollowUpFilter },
    startedAt,
    async (report) => {
      try {
        const claimed = await prisma.followUpReport.updateMany({
          where: { id: report.id, status: ReportStatus.ATRASADO },
          data: { status: ReportStatus.INCUMPLIDO },
        });
        if (claimed.count === 0) return;
        criticalEscalated += 1;

        await prisma.followUp.updateMany({
          where: { id: report.followUpId, status: { in: [FollowUpStatus.ACTIVO, FollowUpStatus.EN_MORA] } },
          data: { status: FollowUpStatus.ALERTA_DISPARADA },
        });
      } catch (error) {
        failed += 1;
        console.error(`❌ [Cron] Error escalando incumplimiento del reporte ${report.id}:`, error);
      }
    }
  );

  const notifiableFollowUp: Prisma.FollowUpWhereInput = {
    ...activeFollowUpFilter,
    guardian: { deletedAt: null },
  };

  // 3a. Alertas de mora pendientes de envío
  await forEachInBatches(
    { status: ReportStatus.ATRASADO, alertSentAt: null, followUp: notifiableFollowUp },
    startedAt,
    async (report) => {
      const claimed = await prisma.followUpReport.updateMany({
        where: { id: report.id, alertSentAt: null },
        data: { alertSentAt: new Date() },
      });
      if (claimed.count === 0) return;
      try {
        assertSent(
          await emailService.sendFollowUpAlertEmail(
            report.followUp.guardian.email,
            report.followUp.guardian.name,
            report.followUp.animal.name,
            report.monthNumber,
            report.followUp.adopter.name
          )
        );
        alertsSent += 1;
      } catch (error) {
        failed += 1;
        console.error(`❌ [Cron] Falló la alerta de mora del reporte ${report.id}:`, error);
        await prisma.followUpReport
          .updateMany({ where: { id: report.id }, data: { alertSentAt: null } })
          .catch((err: unknown) => console.error("❌ [Cron] No se pudo revertir el reclamo:", err));
      }
    }
  );

  // 3b. Alertas críticas pendientes de envío
  await forEachInBatches(
    { status: ReportStatus.INCUMPLIDO, criticalAlertSentAt: null, followUp: notifiableFollowUp },
    startedAt,
    async (report) => {
      const claimed = await prisma.followUpReport.updateMany({
        where: { id: report.id, criticalAlertSentAt: null },
        data: { criticalAlertSentAt: new Date() },
      });
      if (claimed.count === 0) return;
      try {
        assertSent(
          await emailService.sendFollowUpBreachCriticalEmail(
            report.followUp.guardian.email,
            report.followUp.guardian.name,
            report.followUp.animal.name,
            report.monthNumber,
            report.followUp.adopter.name
          )
        );
        alertsSent += 1;
      } catch (error) {
        failed += 1;
        console.error(`❌ [Cron] Falló la alerta crítica del reporte ${report.id}:`, error);
        await prisma.followUpReport
          .updateMany({ where: { id: report.id }, data: { criticalAlertSentAt: null } })
          .catch((err: unknown) => console.error("❌ [Cron] No se pudo revertir el reclamo:", err));
      }
    }
  );

  // 4. Cierre de seguimientos vencidos cuyos reportes ya están todos resueltos
  try {
    const expired = await prisma.followUp.findMany({
      where: { deletedAt: null, status: { in: OPEN_FOLLOWUP_STATUSES }, endDate: { lt: now } },
      include: { reports: { select: { status: true } } },
      take: 200,
    });
    for (const followUp of expired) {
      const allResolved = followUp.reports.every(
        (r) => r.status === ReportStatus.CUMPLIDO || r.status === ReportStatus.INCUMPLIDO
      );
      if (!allResolved) continue;
      const closed = await prisma.followUp.updateMany({
        where: { id: followUp.id, status: { in: OPEN_FOLLOWUP_STATUSES } },
        data: { status: FollowUpStatus.COMPLETADO },
      });
      followUpsClosed += closed.count;
    }
  } catch (error) {
    failed += 1;
    console.error("❌ [Cron] Error cerrando seguimientos vencidos:", error);
  }

  if (overdueMarked > 0 || criticalEscalated > 0 || followUpsClosed > 0) {
    console.log(
      `⚠️ [Cron] Procesados: ${overdueMarked} en mora, ${criticalEscalated} en mora grave, ${alertsSent} alertas enviadas, ${followUpsClosed} seguimientos cerrados.`
    );
  }

  return { overdueMarked, criticalEscalated, alertsSent, followUpsClosed, failed };
}

/**
 * Job diario a las 00:05 hs (America/Argentina/Buenos_Aires) para entornos con proceso persistente.
 */
export function startFollowUpBreachAlertJob(): void {
  cron.schedule(
    "5 0 * * *",
    async () => {
      try {
        await runFollowUpBreachAlertJob();
      } catch (error) {
        console.error("❌ [Cron] Error en job de detección de mora y escalamiento:", error);
      }
    },
    { timezone: "America/Argentina/Buenos_Aires" }
  );
}
