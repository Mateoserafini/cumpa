-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('PARTICULAR', 'VETERINARIA', 'INSTITUCION', 'ADMIN');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA');

-- CreateEnum
CREATE TYPE "Species" AS ENUM ('PERRO', 'GATO', 'OTRO');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MACHO', 'HEMBRA');

-- CreateEnum
CREATE TYPE "Size" AS ENUM ('CHICO', 'MEDIANO', 'GRANDE');

-- CreateEnum
CREATE TYPE "AgeCategory" AS ENUM ('CACHORRO', 'JOVEN', 'ADULTO', 'SENIOR');

-- CreateEnum
CREATE TYPE "Modality" AS ENUM ('ADOPCION_DEFINITIVA', 'TRANSITO_TEMPORARIO', 'AMBAS');

-- CreateEnum
CREATE TYPE "AnimalStatus" AS ENUM ('DISPONIBLE', 'EN_PROCESO', 'ADOPTADO', 'EN_TRANSITO', 'PAUSADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDIENTE', 'EN_REVISION', 'APROBADA', 'RECHAZADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('ACTIVO', 'COMPLETADO', 'EN_MORA', 'ALERTA_DISPARADA');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('PENDIENTE', 'CUMPLIDO', 'ATRASADO', 'INCUMPLIDO');

-- CreateEnum
CREATE TYPE "ReportTargetType" AS ENUM ('ANIMAL', 'USER');

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('DATOS_FALSOS', 'MALTRATO', 'ESTAFA', 'SPAM', 'OTRO');

-- CreateEnum
CREATE TYPE "ReportReviewStatus" AS ENUM ('PENDIENTE', 'EN_REVISION', 'RESUELTO', 'DESESTIMADO');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT,
    "googleId" TEXT,
    "role" "Role" NOT NULL DEFAULT 'PARTICULAR',
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "province" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "address" TEXT,
    "avatarUrl" TEXT,
    "isEmailVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationToken" TEXT,
    "resetPasswordToken" TEXT,
    "resetPasswordExpires" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "institutional_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "cuit" TEXT NOT NULL,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDIENTE',
    "verificationNotes" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedByAdminId" TEXT,
    "documentUrl" TEXT,
    "websiteUrl" TEXT,
    "instagramUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "institutional_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "animals" (
    "id" TEXT NOT NULL,
    "publisherId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "species" "Species" NOT NULL,
    "breed" TEXT,
    "sex" "Sex" NOT NULL,
    "size" "Size" NOT NULL,
    "ageCategory" "AgeCategory" NOT NULL,
    "approximateAgeMonths" INTEGER,
    "description" TEXT NOT NULL,
    "healthDetails" TEXT,
    "isNeutered" BOOLEAN NOT NULL DEFAULT false,
    "isVaccinated" BOOLEAN NOT NULL DEFAULT false,
    "isDewormed" BOOLEAN NOT NULL DEFAULT false,
    "specialNeeds" BOOLEAN NOT NULL DEFAULT false,
    "specialNeedsDescription" TEXT,
    "modality" "Modality" NOT NULL DEFAULT 'ADOPCION_DEFINITIVA',
    "status" "AnimalStatus" NOT NULL DEFAULT 'DISPONIBLE',
    "province" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "animals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "animal_images" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "isMain" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "animal_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "adoption_requests" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "type" "Modality" NOT NULL DEFAULT 'ADOPCION_DEFINITIVA',
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDIENTE',
    "message" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT,
    "hasOtherPets" BOOLEAN NOT NULL DEFAULT false,
    "hasYard" BOOLEAN NOT NULL DEFAULT false,
    "housingType" TEXT,
    "landlordAllowsPets" BOOLEAN,
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "adoption_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "follow_ups" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "adopterId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3) NOT NULL,
    "durationMonths" INTEGER NOT NULL DEFAULT 6,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'ACTIVO',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "follow_up_reports" (
    "id" TEXT NOT NULL,
    "followUpId" TEXT NOT NULL,
    "monthNumber" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "imageUrl" TEXT,
    "imagePublicId" TEXT,
    "notes" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDIENTE',
    "reminderSentAt" TIMESTAMP(3),
    "alertSentAt" TIMESTAMP(3),
    "reviewedByGuardian" BOOLEAN NOT NULL DEFAULT false,
    "guardianFeedback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "follow_up_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "targetType" "ReportTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ReportReviewStatus" NOT NULL DEFAULT 'PENDIENTE',
    "resolutionNotes" TEXT,
    "resolvedByAdminId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_googleId_key" ON "users"("googleId");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_province_city_idx" ON "users"("province", "city");

-- CreateIndex
CREATE UNIQUE INDEX "institutional_profiles_userId_key" ON "institutional_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "institutional_profiles_cuit_key" ON "institutional_profiles"("cuit");

-- CreateIndex
CREATE INDEX "institutional_profiles_verificationStatus_idx" ON "institutional_profiles"("verificationStatus");

-- CreateIndex
CREATE INDEX "animals_publisherId_idx" ON "animals"("publisherId");

-- CreateIndex
CREATE INDEX "animals_species_status_idx" ON "animals"("species", "status");

-- CreateIndex
CREATE INDEX "animals_province_city_idx" ON "animals"("province", "city");

-- CreateIndex
CREATE INDEX "animals_modality_idx" ON "animals"("modality");

-- CreateIndex
CREATE INDEX "animal_images_animalId_idx" ON "animal_images"("animalId");

-- CreateIndex
CREATE INDEX "adoption_requests_animalId_idx" ON "adoption_requests"("animalId");

-- CreateIndex
CREATE INDEX "adoption_requests_applicantId_idx" ON "adoption_requests"("applicantId");

-- CreateIndex
CREATE INDEX "adoption_requests_status_idx" ON "adoption_requests"("status");

-- CreateIndex
CREATE UNIQUE INDEX "follow_ups_animalId_key" ON "follow_ups"("animalId");

-- CreateIndex
CREATE INDEX "follow_ups_adopterId_idx" ON "follow_ups"("adopterId");

-- CreateIndex
CREATE INDEX "follow_ups_guardianId_idx" ON "follow_ups"("guardianId");

-- CreateIndex
CREATE INDEX "follow_ups_status_idx" ON "follow_ups"("status");

-- CreateIndex
CREATE INDEX "follow_up_reports_dueDate_status_idx" ON "follow_up_reports"("dueDate", "status");

-- CreateIndex
CREATE UNIQUE INDEX "follow_up_reports_followUpId_monthNumber_key" ON "follow_up_reports"("followUpId", "monthNumber");

-- CreateIndex
CREATE INDEX "reports_targetType_targetId_idx" ON "reports"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "reports_status_idx" ON "reports"("status");

-- AddForeignKey
ALTER TABLE "institutional_profiles" ADD CONSTRAINT "institutional_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animals" ADD CONSTRAINT "animals_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_images" ADD CONSTRAINT "animal_images_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "animals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adoption_requests" ADD CONSTRAINT "adoption_requests_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adoption_requests" ADD CONSTRAINT "adoption_requests_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_adopterId_fkey" FOREIGN KEY ("adopterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up_reports" ADD CONSTRAINT "follow_up_reports_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "follow_ups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

