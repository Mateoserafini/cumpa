-- DropIndex
DROP INDEX "follow_ups_animalId_key";

-- DropIndex
DROP INDEX "follow_up_reports_dueDate_status_idx";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "verificationExpires" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "follow_up_reports" ADD COLUMN     "criticalAlertSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "rate_limit_hits" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "blockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rate_limit_hits_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "rate_limit_hits_windowStart_idx" ON "rate_limit_hits"("windowStart");

-- CreateIndex
CREATE UNIQUE INDEX "users_verificationToken_key" ON "users"("verificationToken");

-- CreateIndex
CREATE UNIQUE INDEX "users_resetPasswordToken_key" ON "users"("resetPasswordToken");

-- CreateIndex
CREATE INDEX "animals_status_createdAt_idx" ON "animals"("status", "createdAt");

-- CreateIndex
CREATE INDEX "follow_ups_animalId_idx" ON "follow_ups"("animalId");

-- CreateIndex
CREATE INDEX "follow_up_reports_status_dueDate_idx" ON "follow_up_reports"("status", "dueDate");

-- CreateIndex
CREATE INDEX "reports_reporterId_idx" ON "reports"("reporterId");


-- ====================================================================
-- Ajustes manuales (no generados por Prisma)
-- ====================================================================

-- Los tokens pasan a guardarse hasheados (SHA-256 en hex). Se convierten los existentes
-- para que los enlaces ya enviados por email sigan funcionando.
UPDATE "users"
SET "verificationToken" = encode(sha256(convert_to("verificationToken", 'UTF8')), 'hex'),
    "verificationExpires" = NOW() + INTERVAL '7 days'
WHERE "verificationToken" IS NOT NULL;

UPDATE "users"
SET "resetPasswordToken" = encode(sha256(convert_to("resetPasswordToken", 'UTF8')), 'hex')
WHERE "resetPasswordToken" IS NOT NULL;

-- Una sola postulación activa (PENDIENTE / EN_REVISION) por postulante y animal.
-- Primero se cancelan los duplicados existentes, conservando la más reciente.
UPDATE "adoption_requests" ar
SET "status" = 'CANCELADA',
    "rejectionReason" = 'Postulación duplicada cancelada automáticamente.'
WHERE ar."status" IN ('PENDIENTE', 'EN_REVISION')
  AND ar."deletedAt" IS NULL
  AND EXISTS (
    SELECT 1 FROM "adoption_requests" newer
    WHERE newer."animalId" = ar."animalId"
      AND newer."applicantId" = ar."applicantId"
      AND newer."status" IN ('PENDIENTE', 'EN_REVISION')
      AND newer."deletedAt" IS NULL
      AND (newer."createdAt" > ar."createdAt" OR (newer."createdAt" = ar."createdAt" AND newer."id" > ar."id"))
  );

CREATE UNIQUE INDEX "adoption_requests_active_unique"
  ON "adoption_requests" ("animalId", "applicantId")
  WHERE "status" IN ('PENDIENTE', 'EN_REVISION') AND "deletedAt" IS NULL;

-- Un solo seguimiento activo por animal (reemplaza el antiguo UNIQUE sobre animalId,
-- que impedía un nuevo seguimiento tras finalizar un tránsito).
CREATE UNIQUE INDEX "follow_ups_active_animal_unique"
  ON "follow_ups" ("animalId")
  WHERE "status" IN ('ACTIVO', 'EN_MORA', 'ALERTA_DISPARADA') AND "deletedAt" IS NULL;
