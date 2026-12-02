import { describe, it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import crypto from "crypto";
import {
  AnimalStatus,
  FollowUpStatus,
  Modality,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  RequestStatus,
  Role,
  VerificationStatus,
} from "@prisma/client";
import app from "../app";
import { resolveGoogleOAuthUser } from "../config/passport.config";
import emailService from "../modules/notifications/email.service";
import { db } from "./mockDb";
import {
  generateTestToken,
  seedAnimal,
  seedInstitutionalProfile,
  seedUser,
} from "./helpers";

// PNG mínimo válido (magic bytes) para tests de subida de reportes
const VALID_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de",
  "hex"
);

describe("[Plan Auditoría] Correcciones de Backend (Fase 1 & Fase 2)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("[A-01] Google OAuth guarda email Gmail normalizado: forgot-password lo encuentra y register rechaza duplicado con 409", async () => {
    const created = await resolveGoogleOAuthUser(
      {
        id: "google-dot-test-1",
        displayName: "Juan Perez",
        emails: [{ value: "Juan.Perez+promo@gmail.com", verified: true } as any],
        photos: [],
      },
      "PARTICULAR"
    );

    expect(created).not.toBeNull();
    expect(created?.email).toBe("juanperez@gmail.com");

    const resetSpy = vi
      .spyOn(emailService, "sendPasswordResetEmail")
      .mockResolvedValue({ id: "mock-reset", success: true });

    const forgotRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "juan.perez@gmail.com" });

    expect(forgotRes.status).toBe(200);
    expect(resetSpy).toHaveBeenCalledTimes(1);

    const dupRegister = await request(app).post("/api/auth/register").send({
      email: "juan.perez@gmail.com",
      password: "Password123",
      name: "Juan Duplicado",
      role: Role.PARTICULAR,
      province: "Buenos Aires",
      city: "La Plata",
    });

    expect(dupRegister.status).toBe(409);
  });

  it("[A-07] GET /api/animals?modality incluye animales publicados con modality=AMBAS", async () => {
    const publisher = await seedUser({ role: Role.PARTICULAR });
    const adopcion = seedAnimal(publisher.id, {
      name: "Solo Adopcion",
      modality: Modality.ADOPCION_DEFINITIVA,
    });
    const transito = seedAnimal(publisher.id, {
      name: "Solo Transito",
      modality: Modality.TRANSITO_TEMPORARIO,
    });
    const ambas = seedAnimal(publisher.id, {
      name: "Ambas Modalidades",
      modality: Modality.AMBAS,
    });

    const resAdop = await request(app).get("/api/animals?modality=ADOPCION_DEFINITIVA");
    expect(resAdop.status).toBe(200);
    const idsAdop = resAdop.body.data.map((a: { id: string }) => a.id);
    expect(idsAdop).toContain(adopcion.id);
    expect(idsAdop).toContain(ambas.id);
    expect(idsAdop).not.toContain(transito.id);

    const resTrans = await request(app).get("/api/animals?modality=TRANSITO_TEMPORARIO");
    expect(resTrans.status).toBe(200);
    const idsTrans = resTrans.body.data.map((a: { id: string }) => a.id);
    expect(idsTrans).toContain(transito.id);
    expect(idsTrans).toContain(ambas.id);
    expect(idsTrans).not.toContain(adopcion.id);
  });

  it("[A-09] POST /api/users/institutional-verification exige constancia documental (400 sin archivo)", async () => {
    const inst = await seedUser({ role: Role.INSTITUCION });
    const token = generateTestToken(inst);

    const res = await request(app)
      .post("/api/users/institutional-verification")
      .set("Authorization", `Bearer ${token}`)
      .field("legalName", "Refugio Patitas")
      .field("cuit", "30-71234567-1");

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/constancia documental/i);
  });

  it("[A-10 / B-04] GET /api/contacts/received y /my-applications consolidan postulaciones sin N+1", async () => {
    const publisher = await seedUser({ role: Role.PARTICULAR, name: "Rescatista Uno" });
    const otherPublisher = await seedUser({ role: Role.PARTICULAR, name: "Otro Rescatista" });
    const applicant = await seedUser({ role: Role.PARTICULAR, name: "Adoptante Uno" });

    const animal1 = seedAnimal(publisher.id, { name: "Luna" });
    const animal2 = seedAnimal(publisher.id, { name: "Toby" });
    const otherAnimal = seedAnimal(otherPublisher.id, { name: "Ajeno" });

    const applyPayload = {
      type: Modality.ADOPCION_DEFINITIVA,
      message: "Quiero adoptar responsablemente y tengo espacio seguro en casa.",
      phone: "+54 11 5555-1111",
      hasOtherPets: false,
      hasYard: true,
      housingType: "CASA",
      landlordAllowsPets: true,
    };

    const applicantToken = generateTestToken(applicant);
    const r1 = await request(app)
      .post("/api/contacts/apply")
      .set("Authorization", `Bearer ${applicantToken}`)
      .send({ ...applyPayload, animalId: animal1.id });
    expect(r1.status).toBe(201);

    const r2 = await request(app)
      .post("/api/contacts/apply")
      .set("Authorization", `Bearer ${applicantToken}`)
      .send({ ...applyPayload, animalId: animal2.id });
    expect(r2.status).toBe(201);

    const r3 = await request(app)
      .post("/api/contacts/apply")
      .set("Authorization", `Bearer ${applicantToken}`)
      .send({ ...applyPayload, animalId: otherAnimal.id });
    expect(r3.status).toBe(201);

    const receivedRes = await request(app)
      .get("/api/contacts/received")
      .set("Authorization", `Bearer ${generateTestToken(publisher)}`);

    expect(receivedRes.status).toBe(200);
    expect(receivedRes.body).toHaveLength(2);
    expect(receivedRes.body[0].applicant.name).toBe("Adoptante Uno");
    expect(receivedRes.body[0].animal).toHaveProperty("mainImage");

    const myAppsRes = await request(app)
      .get("/api/contacts/my-applications")
      .set("Authorization", `Bearer ${applicantToken}`);

    expect(myAppsRes.status).toBe(200);
    expect(myAppsRes.body).toHaveLength(3);
    expect(myAppsRes.body[0].animal.publisher).toBeDefined();
  });

  it("[M-03] Regularizar un reporte INCUMPLIDO cuando queda otro ATRASADO baja el FollowUp de ALERTA_DISPARADA a EN_MORA", async () => {
    const guardian = await seedUser({ role: Role.PARTICULAR });
    const adopter = await seedUser({ role: Role.PARTICULAR });
    const animal = seedAnimal(guardian.id, { status: AnimalStatus.ADOPTADO });

    const followUpId = crypto.randomUUID();
    const now = new Date();
    const past20Days = new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000);
    const past3Days = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

    db.followUps.push({
      id: followUpId,
      animalId: animal.id,
      adopterId: adopter.id,
      guardianId: guardian.id,
      startDate: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000),
      endDate: new Date(now.getTime() + 120 * 24 * 60 * 60 * 1000),
      durationMonths: 6,
      status: FollowUpStatus.ALERTA_DISPARADA,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    db.followUpReports.push(
      {
        id: crypto.randomUUID(),
        followUpId,
        monthNumber: 1,
        dueDate: past20Days,
        submittedAt: null,
        imageUrl: null,
        imagePublicId: null,
        notes: null,
        status: ReportStatus.INCUMPLIDO,
        reminderSentAt: null,
        alertSentAt: past20Days,
        criticalAlertSentAt: past3Days,
        reviewedByGuardian: false,
        guardianFeedback: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        followUpId,
        monthNumber: 2,
        dueDate: past3Days,
        submittedAt: null,
        imageUrl: null,
        imagePublicId: null,
        notes: null,
        status: ReportStatus.ATRASADO,
        reminderSentAt: null,
        alertSentAt: past3Days,
        criticalAlertSentAt: null,
        reviewedByGuardian: false,
        guardianFeedback: null,
        createdAt: now,
        updatedAt: now,
      }
    );

    const res = await request(app)
      .post(`/api/followups/${followUpId}/report/1`)
      .set("Authorization", `Bearer ${generateTestToken(adopter)}`)
      .attach("image", VALID_PNG, { filename: "mes1.png", contentType: "image/png" })
      .field("notes", "Regularizo el mes 1.");

    expect(res.status).toBe(200);
    const updatedFu = db.followUps.find((f) => f.id === followUpId);
    expect(updatedFu?.status).toBe(FollowUpStatus.EN_MORA);
  });

  it("[M-09] Impide auto-denunciar publicación propia (400) y oculta el CUIT en GET /api/animals/:id", async () => {
    const inst = await seedUser({ role: Role.INSTITUCION });
    seedInstitutionalProfile(inst.id, {
      cuit: "30712345671",
      verificationStatus: VerificationStatus.APROBADA,
    });
    const animal = seedAnimal(inst.id, { name: "Rocky" });

    const selfReportRes = await request(app)
      .post("/api/admin/reports")
      .set("Authorization", `Bearer ${generateTestToken(inst)}`)
      .send({
        targetType: ReportTargetType.ANIMAL,
        targetId: animal.id,
        reason: ReportReason.OTRO,
        description: "Intento de denunciar mi propia publicación de mascota.",
      });
    expect(selfReportRes.status).toBe(400);

    const detailRes = await request(app).get(`/api/animals/${animal.id}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.publisher.institutionalProfile).toBeDefined();
    expect(detailRes.body.publisher.institutionalProfile).not.toHaveProperty("cuit");
  });

  it("[B-10] Email de cambio de estado a EN_REVISION usa color ámbar en vez de rojo", async () => {
    const sendSpy = vi.spyOn(emailService as any, "sendEmail").mockResolvedValue({
      id: "mock-en-rev",
      success: true,
    });

    await emailService.sendApplicationStatusChangeNotice(
      "adoptante@test.com",
      "Ana",
      "Firulais",
      RequestStatus.EN_REVISION
    );

    const html = sendSpy.mock.calls[0][2] as string;
    expect(html).toContain("#d97706");
    expect(html).not.toContain("#dc2626");
  });
});
