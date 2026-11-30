import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import {
  Role,
  Species,
  Sex,
  Size,
  AgeCategory,
  Modality,
  AnimalStatus,
  VerificationStatus,
  ReportTargetType,
  ReportReason,
  ReportReviewStatus,
} from "@prisma/client";
import { db, MockUser, MockAnimal, MockInstitutionalProfile, MockReport } from "./mockDb";
import { hashToken } from "../utils/tokens";

export const TEST_JWT_SECRET = process.env.JWT_SECRET || "cumpa_test_jwt_secret_key_1234567890";

export function generateTestToken(user: { id: string; email: string; role: Role; tokenVersion?: number }): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      tv: user.tokenVersion ?? 0,
    },
    TEST_JWT_SECRET,
    { expiresIn: "7d", algorithm: "HS256" }
  );
}

/** Token de un solo uso con el formato real (hex de 64), para sembrar en tests. */
export function makeOneTimeToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export async function seedUser(overrides: Partial<MockUser> = {}): Promise<MockUser> {
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(overrides.passwordHash || "Password123!", salt);

  const user: MockUser = {
    id: overrides.id || crypto.randomUUID(),
    email: overrides.email || `user_${Date.now()}_${Math.random().toString(36).substring(7)}@test.com`,
    passwordHash,
    googleId: overrides.googleId || null,
    role: overrides.role || Role.PARTICULAR,
    name: overrides.name || "Test User",
    phone: overrides.phone || "1123456789",
    province: overrides.province || "Buenos Aires",
    city: overrides.city || "La Plata",
    address: overrides.address || "Calle 123",
    avatarUrl: overrides.avatarUrl || null,
    isEmailVerified: overrides.isEmailVerified !== undefined ? overrides.isEmailVerified : true,
    // Igual que en producción, en la base se guarda el hash del token (el test usa el valor en claro)
    verificationToken: overrides.verificationToken ? hashToken(overrides.verificationToken) : null,
    verificationExpires:
      overrides.verificationExpires !== undefined
        ? overrides.verificationExpires
        : overrides.verificationToken
          ? new Date(Date.now() + 24 * 60 * 60 * 1000)
          : null,
    resetPasswordToken: overrides.resetPasswordToken ? hashToken(overrides.resetPasswordToken) : null,
    resetPasswordExpires: overrides.resetPasswordExpires || null,
    tokenVersion: overrides.tokenVersion ?? 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  db.users.push(user);
  return user;
}

export function seedInstitutionalProfile(
  userId: string,
  overrides: Partial<MockInstitutionalProfile> = {}
): MockInstitutionalProfile {
  const profile: MockInstitutionalProfile = {
    id: overrides.id || crypto.randomUUID(),
    userId,
    legalName: overrides.legalName || "Refugio Patitas Felices",
    cuit: overrides.cuit || "30-12345678-9",
    verificationStatus: overrides.verificationStatus || VerificationStatus.APROBADA,
    verificationNotes: overrides.verificationNotes || null,
    verifiedAt: overrides.verifiedAt || new Date(),
    verifiedByAdminId: overrides.verifiedByAdminId || null,
    documentUrl: overrides.documentUrl || "https://example.com/cuit.pdf",
    websiteUrl: overrides.websiteUrl || "https://patitasfelices.org",
    instagramUrl: overrides.instagramUrl || "https://instagram.com/patitasfelices",
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  db.institutionalProfiles.push(profile);
  return profile;
}

export function seedAnimal(
  publisherId: string,
  overrides: Partial<MockAnimal> = {}
): MockAnimal {
  const animalId = overrides.id || crypto.randomUUID();
  const animal: MockAnimal = {
    id: animalId,
    publisherId,
    name: overrides.name || "Firulais",
    species: overrides.species || Species.PERRO,
    breed: overrides.breed || "Mestizo",
    sex: overrides.sex || Sex.MACHO,
    size: overrides.size || Size.MEDIANO,
    ageCategory: overrides.ageCategory || AgeCategory.ADULTO,
    approximateAgeMonths: overrides.approximateAgeMonths || 24,
    description: overrides.description || "Perro muy cariñoso, ideal para familias con patio.",
    healthDetails: overrides.healthDetails || "Desparasitado y con vacunas al día.",
    isNeutered: overrides.isNeutered !== undefined ? overrides.isNeutered : true,
    isVaccinated: overrides.isVaccinated !== undefined ? overrides.isVaccinated : true,
    isDewormed: overrides.isDewormed !== undefined ? overrides.isDewormed : true,
    specialNeeds: overrides.specialNeeds !== undefined ? overrides.specialNeeds : false,
    specialNeedsDescription: overrides.specialNeedsDescription || null,
    modality: overrides.modality || Modality.ADOPCION_DEFINITIVA,
    status: overrides.status || AnimalStatus.DISPONIBLE,
    province: overrides.province || "Buenos Aires",
    city: overrides.city || "La Plata",
    createdAt: overrides.createdAt || new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  db.animals.push(animal);

  // Add at least one default image
  db.animalImages.push({
    id: crypto.randomUUID(),
    animalId: animal.id,
    url: "https://images.unsplash.com/photo-1543466835-00a7907e9de1",
    publicId: "cumpa/animales/mock_img_1",
    isMain: true,
    order: 0,
    createdAt: new Date(),
  });

  return animal;
}

export function seedReport(reporterId: string, overrides: Partial<MockReport> = {}): MockReport {
  const report: MockReport = {
    id: overrides.id || crypto.randomUUID(),
    reporterId,
    targetType: overrides.targetType || ReportTargetType.ANIMAL,
    targetId: overrides.targetId || crypto.randomUUID(),
    reason: overrides.reason || ReportReason.DATOS_FALSOS,
    description: overrides.description || "Publicación con contenido inapropiado o falso.",
    status: overrides.status || ReportReviewStatus.PENDIENTE,
    resolutionNotes: overrides.resolutionNotes || null,
    resolvedByAdminId: overrides.resolvedByAdminId || null,
    resolvedAt: overrides.resolvedAt || null,
    createdAt: overrides.createdAt || new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  db.reports.push(report);
  return report;
}

/** Buffer con firma JPEG real (magic bytes FF D8 FF) para simular una foto subida. */
export function fakeJpeg(label: string = "foto"): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
    Buffer.from(`cumpa-test-${label}`),
  ]);
}

/** Buffer con firma PDF real ("%PDF-") para simular una constancia subida. */
export function fakePdf(label: string = "constancia"): Buffer {
  return Buffer.from(`%PDF-1.4\n% cumpa-test-${label}\n`);
}
