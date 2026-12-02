import { describe, it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import crypto from "crypto";
import {
  AgeCategory,
  AnimalStatus,
  FollowUpStatus,
  Modality,
  ReportReason,
  ReportReviewStatus,
  ReportStatus,
  ReportTargetType,
  RequestStatus,
  Role,
  Sex,
  Size,
  Species,
  VerificationStatus,
} from "@prisma/client";
import app, { validateProductionEnv } from "../app";
import * as cloudinaryConfig from "../config/cloudinary.config";
import prisma from "../config/prisma";
import { resolveGoogleOAuthUser } from "../config/passport.config";
import { requestRateLimit } from "../middlewares/rateLimiter.middleware";
import { runFollowUpReminderJob } from "../jobs/followupReminder.job";
import { runFollowUpBreachAlertJob } from "../jobs/followupBreachAlert.job";
import emailService from "../modules/notifications/email.service";
import { db } from "./mockDb";
import {
  fakeJpeg,
  fakePdf,
  generateTestToken,
  seedAnimal,
  seedInstitutionalProfile,
  seedReport,
  seedUser,
} from "./helpers";

const VALID_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de",
  "hex"
);

describe("Correcciones de Backend (Fase 1 & Fase 2)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Google OAuth guarda email Gmail normalizado: forgot-password lo encuentra y register rechaza duplicado con 409", async () => {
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

  it("GET /api/animals?modality incluye animales publicados con modality=AMBAS", async () => {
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

  it("POST /api/users/institutional-verification exige constancia documental (400 sin archivo)", async () => {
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

  it("GET /api/contacts/received y /my-applications consolidan postulaciones sin N+1", async () => {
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

  it("Regularizar un reporte INCUMPLIDO cuando queda otro ATRASADO baja el FollowUp de ALERTA_DISPARADA a EN_MORA", async () => {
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

  it("Impide auto-denunciar publicación propia (400) y oculta el CUIT en GET /api/animals/:id", async () => {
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

  it("Email de cambio de estado a EN_REVISION usa color ámbar en vez de rojo", async () => {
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

describe("Correcciones pendientes de auditoría (Puntos 1 al 6)", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("1. Cloudinary es fail-closed (503) en producción sin credenciales y mantiene mock fuera de producción", async () => {
    const devUpload = await cloudinaryConfig.uploadToCloudinary(fakeJpeg(), "cumpa/animales");
    expect(devUpload.url).toContain("unsplash.com");
    expect(cloudinaryConfig.resolveDocumentUrl("cld-auth:image:pdf:cumpa/doc_1")).toContain("example.com");

    process.env.NODE_ENV = "production";
    await expect(cloudinaryConfig.uploadToCloudinary(fakeJpeg(), "cumpa/animales")).rejects.toMatchObject({
      statusCode: 503,
    });
    expect(() => cloudinaryConfig.resolveDocumentUrl("cld-auth:image:pdf:cumpa/doc_1")).toThrow(
      /Servicio de almacenamiento no configurado/
    );
  });

  it("2a. deleteAnimal cierra FollowUp activos y followups/crons filtran animales dados de baja", async () => {
    const guardian = await seedUser({ role: Role.PARTICULAR });
    const adopter = await seedUser({ role: Role.PARTICULAR, email: "adopt@cumpa.test" });
    const admin = await seedUser({ role: Role.ADMIN });

    const animal1 = seedAnimal(guardian.id, { status: AnimalStatus.ADOPTADO, name: "Rex" });
    const fu1Id = crypto.randomUUID();
    const now = new Date();
    db.followUps.push({
      id: fu1Id,
      animalId: animal1.id,
      adopterId: adopter.id,
      guardianId: guardian.id,
      startDate: now,
      endDate: new Date(now.getTime() + 180 * 86400_000),
      durationMonths: 6,
      status: FollowUpStatus.EN_MORA,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    const delRes = await request(app)
      .delete(`/api/animals/${animal1.id}`)
      .set("Authorization", `Bearer ${generateTestToken(admin)}`);
    expect(delRes.status).toBe(200);

    const closedFu = db.followUps.find((f) => f.id === fu1Id)!;
    expect(closedFu.deletedAt).not.toBeNull();
    expect(closedFu.status).toBe(FollowUpStatus.COMPLETADO);

    // Animal dado de baja directa con FollowUp todavía sin deletedAt: debe quedar filtrado en servicios y crons
    const animal2 = seedAnimal(guardian.id, { status: AnimalStatus.ADOPTADO, name: "Oculto" });
    animal2.deletedAt = now;
    const fu2Id = crypto.randomUUID();
    db.followUps.push({
      id: fu2Id,
      animalId: animal2.id,
      adopterId: adopter.id,
      guardianId: guardian.id,
      startDate: new Date(now.getTime() - 40 * 86400_000),
      endDate: new Date(now.getTime() + 140 * 86400_000),
      durationMonths: 6,
      status: FollowUpStatus.ACTIVO,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    db.followUpReports.push(
      {
        id: crypto.randomUUID(),
        followUpId: fu2Id,
        monthNumber: 1,
        dueDate: new Date(now.getTime() + 86400_000),
        submittedAt: null,
        imageUrl: null,
        imagePublicId: null,
        notes: null,
        status: ReportStatus.PENDIENTE,
        reminderSentAt: null,
        alertSentAt: null,
        criticalAlertSentAt: null,
        reviewedByGuardian: false,
        guardianFeedback: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        followUpId: fu2Id,
        monthNumber: 2,
        dueDate: new Date(now.getTime() - 2 * 86400_000),
        submittedAt: null,
        imageUrl: null,
        imagePublicId: null,
        notes: null,
        status: ReportStatus.PENDIENTE,
        reminderSentAt: null,
        alertSentAt: null,
        criticalAlertSentAt: null,
        reviewedByGuardian: false,
        guardianFeedback: null,
        createdAt: now,
        updatedAt: now,
      }
    );

    const adopterToken = generateTestToken(adopter);
    const guardianToken = generateTestToken(guardian);

    expect((await request(app).get("/api/followups/as-adopter").set("Authorization", `Bearer ${adopterToken}`)).body).toEqual([]);
    expect((await request(app).get("/api/followups/as-guardian").set("Authorization", `Bearer ${guardianToken}`)).body).toEqual([]);
    expect((await request(app).get(`/api/followups/${fu2Id}`).set("Authorization", `Bearer ${adopterToken}`)).status).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/followups/${fu2Id}/report/1`)
          .set("Authorization", `Bearer ${adopterToken}`)
          .attach("image", VALID_PNG, { filename: "m1.png", contentType: "image/png" })
      ).status
    ).toBe(404);

    const remSpy = vi.spyOn(emailService, "sendFollowUpReminderEmail");
    const alertSpy = vi.spyOn(emailService, "sendFollowUpAlertEmail");
    expect(await runFollowUpReminderJob()).toEqual({ remindersSent: 0, failed: 0 });
    expect(await runFollowUpBreachAlertJob()).toEqual({
      overdueMarked: 0,
      criticalEscalated: 0,
      alertsSent: 0,
      followUpsClosed: 0,
      failed: 0,
    });
    expect(remSpy).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("2b. DELETE_ANIMAL cierra FollowUp activos y notifica best-effort a postulantes cancelados", async () => {
    const publisher = await seedUser({ role: Role.PARTICULAR });
    const applicant = await seedUser({ role: Role.PARTICULAR, email: "postulante@cumpa.test", name: "Postulante" });
    const adopter = await seedUser({ role: Role.PARTICULAR });
    const reporter = await seedUser({ role: Role.PARTICULAR });
    const admin = await seedUser({ role: Role.ADMIN });

    const animal = seedAnimal(publisher.id, { name: "Tango" });
    const fuId = crypto.randomUUID();
    const now = new Date();
    db.followUps.push({
      id: fuId,
      animalId: animal.id,
      adopterId: adopter.id,
      guardianId: publisher.id,
      startDate: now,
      endDate: new Date(now.getTime() + 180 * 86400_000),
      durationMonths: 6,
      status: FollowUpStatus.ACTIVO,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    db.adoptionRequests.push({
      id: crypto.randomUUID(),
      animalId: animal.id,
      applicantId: applicant.id,
      type: Modality.ADOPCION_DEFINITIVA,
      status: RequestStatus.PENDIENTE,
      message: "Quiero adoptar a Tango responsablemente.",
      phone: "1122334455",
      address: null,
      hasOtherPets: false,
      hasYard: true,
      housingType: null,
      landlordAllowsPets: null,
      rejectionReason: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    const report = seedReport(reporter.id, { targetType: ReportTargetType.ANIMAL, targetId: animal.id });

    const emailSpy = vi
      .spyOn(emailService, "sendApplicationStatusChangeNotice")
      .mockRejectedValueOnce(new Error("SMTP caído"));

    const res = await request(app)
      .patch(`/api/admin/reports/${report.id}/resolve`)
      .set("Authorization", `Bearer ${generateTestToken(admin)}`)
      .send({
        status: ReportReviewStatus.RESUELTO,
        resolutionNotes: "Publicación eliminada por moderación tras denuncia.",
        takeAction: "DELETE_ANIMAL",
      });

    expect(res.status).toBe(200);
    expect(db.animals.find((a) => a.id === animal.id)?.deletedAt).not.toBeNull();
    const fu = db.followUps.find((f) => f.id === fuId)!;
    expect(fu.deletedAt).not.toBeNull();
    expect(fu.status).toBe(FollowUpStatus.COMPLETADO);
    expect(db.adoptionRequests[0].status).toBe(RequestStatus.CANCELADA);
    expect(emailSpy).toHaveBeenCalledWith(
      "postulante@cumpa.test",
      "Postulante",
      "Tango",
      RequestStatus.CANCELADA,
      expect.stringMatching(/moderación/i)
    );
  });

  it("3. requestRateLimit fija blockedUntil solo al exceder el límite (sin ventana extra en count === limit)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    const mw = requestRateLimit({
      bucket: "test-bucket",
      limit: 2,
      windowMs: 60_000,
      keys: () => ["user:u1"],
    });

    const invoke = async () => {
      const next = vi.fn();
      const res = { setHeader: vi.fn() } as any;
      await mw({} as any, res, next);
      return next;
    };

    expect((await invoke()).mock.calls[0]).toEqual([]);
    vi.setSystemTime(Date.now() + 50_000);
    expect((await invoke()).mock.calls[0]).toEqual([]);
    expect(db.rateLimitHits[0].count).toBe(2);
    expect(db.rateLimitHits[0].blockedUntil).toBeNull();

    // Pasados 61s desde t=0, la ventana original expiró y no quedó un bloqueo extra desde t=50s
    vi.setSystemTime(new Date("2026-01-01T00:01:01.000Z"));
    expect((await invoke()).mock.calls[0]).toEqual([]);
    expect(db.rateLimitHits[0].count).toBe(1);

    expect((await invoke()).mock.calls[0]).toEqual([]);
    const blockedNext = await invoke();
    expect(blockedNext.mock.calls[0][0]).toMatchObject({ statusCode: 429 });
    expect(db.rateLimitHits[0].blockedUntil).not.toBeNull();
  });

  it("4. Contrato de landlordAllowsPets null, filtros de salud en GET /api/animals y validateProductionEnv", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser();
    const animalOk = seedAnimal(publisher.id, {
      name: "Sanito",
      isVaccinated: true,
      isDewormed: true,
      isNeutered: true,
    });
    const animalNo = seedAnimal(publisher.id, {
      name: "SinVacuna",
      isVaccinated: false,
      isDewormed: true,
      isNeutered: false,
    });

    const applyRes = await request(app)
      .post("/api/contacts/apply")
      .set("Authorization", `Bearer ${generateTestToken(applicant)}`)
      .send({
        animalId: animalOk.id,
        type: Modality.ADOPCION_DEFINITIVA,
        message: "Postulación válida con landlordAllowsPets nulo.",
        phone: "1155667788",
        hasOtherPets: false,
        hasYard: true,
        landlordAllowsPets: null,
      });
    expect(applyRes.status).toBe(201);
    expect(db.adoptionRequests[0].landlordAllowsPets).toBeNull();

    const filtered = await request(app).get("/api/animals?vaccinated=true&dewormed=true&castrated=true");
    expect(filtered.status).toBe(200);
    const ids = filtered.body.data.map((a: { id: string }) => a.id);
    expect(ids).toContain(animalOk.id);
    expect(ids).not.toContain(animalNo.id);

    expect((await request(app).get("/api/animals?vaccinated=false")).status).toBe(200);
    expect((await request(app).get("/api/animals?vaccinated=si")).status).toBe(400);

    // Validación temprana en producción
    process.env.NODE_ENV = "development";
    delete process.env.FRONTEND_URL;
    expect(() => validateProductionEnv()).not.toThrow();

    process.env.NODE_ENV = "production";
    process.env.JWT_SECRET = "a".repeat(32);
    expect(() => validateProductionEnv()).toThrow(/FRONTEND_URL/);

    process.env.FRONTEND_URL = "https://cumpa.org";
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect(() => validateProductionEnv()).not.toThrow();

    process.env.GOOGLE_CLIENT_ID = "client-id";
    process.env.GOOGLE_CLIENT_SECRET = "client-secret";
    delete process.env.GOOGLE_CALLBACK_URL;
    expect(() => validateProductionEnv()).toThrow(/GOOGLE_CALLBACK_URL/);

    process.env.GOOGLE_CALLBACK_URL = "https://api.cumpa.org/api/auth/google/callback";
    expect(() => validateProductionEnv()).not.toThrow();
  });

  it("5. Rechaza con 400 valores no string en validadores de texto fuera de auth", async () => {
    const user = await seedUser({ role: Role.INSTITUCION });
    const admin = await seedUser({ role: Role.ADMIN });
    const token = generateTestToken(user);
    const adminToken = generateTestToken(admin);

    expect(
      (
        await request(app)
          .put("/api/users/profile")
          .set("Authorization", `Bearer ${token}`)
          .send({ avatarUrl: ["https://evil.example"] })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post("/api/users/institutional-verification")
          .set("Authorization", `Bearer ${token}`)
          .send({ legalName: ["Refugio"], cuit: "30-11111111-8" })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post("/api/contacts/apply")
          .set("Authorization", `Bearer ${token}`)
          .send({
            animalId: crypto.randomUUID(),
            type: Modality.ADOPCION_DEFINITIVA,
            message: ["Texto suficiente en arreglo inválido"],
            phone: "1122334455",
            hasOtherPets: false,
            hasYard: true,
          })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post("/api/admin/reports")
          .set("Authorization", `Bearer ${token}`)
          .send({
            targetType: ReportTargetType.USER,
            targetId: admin.id,
            reason: ReportReason.OTRO,
            description: ["Denuncia suficientemente larga en array"],
          })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .patch(`/api/admin/reports/${crypto.randomUUID()}/resolve`)
          .set("Authorization", `Bearer ${adminToken}`)
          .send({
            status: ReportReviewStatus.DESESTIMADO,
            resolutionNotes: ["Nota no string"],
          })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/followups/${crypto.randomUUID()}/report/1`)
          .set("Authorization", `Bearer ${token}`)
          .send({ notes: ["Nota array"] })
      ).status
    ).toBe(400);

    const particular = await seedUser({ role: Role.PARTICULAR });
    expect(
      (
        await request(app)
          .post("/api/animals")
          .set("Authorization", `Bearer ${generateTestToken(particular)}`)
          .send({
            name: ["Firulais"],
            species: Species.PERRO,
            sex: Sex.MACHO,
            size: Size.CHICO,
            ageCategory: AgeCategory.ADULTO,
            description: "Descripción suficientemente larga para validar animal.",
            modality: Modality.ADOPCION_DEFINITIVA,
            province: "BA",
            city: "CABA",
          })
      ).status
    ).toBe(400);
  });

  it("6. Limpia archivos huérfanos en createAnimal / submitInstitutionalVerification y aplica rate-limit 20/h", async () => {
    const particular = await seedUser({ role: Role.PARTICULAR });
    const particularToken = generateTestToken(particular);

    const deleteSpy = vi.spyOn(cloudinaryConfig, "deleteFromCloudinary").mockResolvedValue();
    vi.spyOn(cloudinaryConfig, "uploadToCloudinary")
      .mockResolvedValueOnce({ url: "https://cdn.test/img1.jpg", publicId: "cumpa/animales/img1" })
      .mockRejectedValueOnce(new Error("Fallo en 2da imagen"));

    const failUploadRes = await request(app)
      .post("/api/animals")
      .set("Authorization", `Bearer ${particularToken}`)
      .field("name", "Firulais")
      .field("species", Species.PERRO)
      .field("sex", Sex.MACHO)
      .field("size", Size.MEDIANO)
      .field("ageCategory", AgeCategory.JOVEN)
      .field("description", "Descripción suficientemente larga para testear limpieza.")
      .field("modality", Modality.ADOPCION_DEFINITIVA)
      .field("province", "Buenos Aires")
      .field("city", "La Plata")
      .attach("images", fakeJpeg("1"), "1.jpg")
      .attach("images", fakeJpeg("2"), "2.jpg");

    expect(failUploadRes.status).toBe(500);
    expect(deleteSpy).toHaveBeenCalledWith("cumpa/animales/img1");

    // Verificación institucional: limpieza en error de DB y borrado del documento anterior al reemplazar
    vi.restoreAllMocks();
    const deleteDocSpy = vi.spyOn(cloudinaryConfig, "deleteFromCloudinary").mockResolvedValue();
    vi.spyOn(cloudinaryConfig, "uploadToCloudinary").mockResolvedValue({
      url: "cld-auth:image:pdf:cumpa/documentos_cuit/nuevo_doc",
      publicId: "cumpa/documentos_cuit/nuevo_doc",
    });

    const inst = await seedUser({ role: Role.INSTITUCION });
    const instToken = generateTestToken(inst);

    vi.spyOn(prisma.institutionalProfile, "create").mockRejectedValueOnce(new Error("DB down"));
    const dbFailRes = await request(app)
      .post("/api/users/institutional-verification")
      .set("Authorization", `Bearer ${instToken}`)
      .field("legalName", "Refugio Fallido")
      .field("cuit", "30-11111111-8")
      .attach("documentFile", fakePdf("new"), { filename: "doc.pdf", contentType: "application/pdf" });
    expect(dbFailRes.status).toBe(500);
    expect(deleteDocSpy).toHaveBeenCalledWith("cumpa/documentos_cuit/nuevo_doc", { private: true });

    deleteDocSpy.mockClear();
    seedInstitutionalProfile(inst.id, {
      cuit: "30111111118",
      verificationStatus: VerificationStatus.RECHAZADA,
      documentUrl: "cld-auth:image:pdf:cumpa/documentos_cuit/viejo_doc",
    });

    const reverifyRes = await request(app)
      .post("/api/users/institutional-verification")
      .set("Authorization", `Bearer ${instToken}`)
      .field("legalName", "Refugio Renovado")
      .field("cuit", "30-11111111-8")
      .attach("documentFile", fakePdf("new2"), { filename: "doc2.pdf", contentType: "application/pdf" });
    expect(reverifyRes.status).toBe(201);
    expect(deleteDocSpy).toHaveBeenCalledWith("cumpa/documentos_cuit/viejo_doc", { private: true });

    // Rate limit 20/h por usuario en POST /api/admin/reports y en rutas de subida
    const targetUser = await seedUser();
    const reporter = await seedUser();
    const reporterToken = generateTestToken(reporter);
    const reportStatuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      const r = await request(app)
        .post("/api/admin/reports")
        .set("Authorization", `Bearer ${reporterToken}`)
        .send({
          targetType: ReportTargetType.USER,
          targetId: targetUser.id,
          reason: ReportReason.SPAM,
          description: `Denuncia número ${i} con longitud suficiente para validar.`,
        });
      reportStatuses.push(r.status);
    }
    expect(reportStatuses.slice(0, 20).every((s) => s === 201)).toBe(true);
    expect(reportStatuses[20]).toBe(429);

    const rateUser = await seedUser({ role: Role.PARTICULAR });
    const rateUserToken = generateTestToken(rateUser);
    const rateInst = await seedUser({ role: Role.INSTITUCION });
    const rateInstToken = generateTestToken(rateInst);

    db.rateLimitHits.push(
      {
        key: `animal-create:user:${rateUser.id}`,
        count: 20,
        windowStart: new Date(),
        blockedUntil: null,
        updatedAt: new Date(),
      },
      {
        key: `followup-report:user:${rateUser.id}`,
        count: 20,
        windowStart: new Date(),
        blockedUntil: null,
        updatedAt: new Date(),
      },
      {
        key: `institutional-verification:user:${rateInst.id}`,
        count: 20,
        windowStart: new Date(),
        blockedUntil: null,
        updatedAt: new Date(),
      }
    );
    expect(
      (
        await request(app)
          .post("/api/animals")
          .set("Authorization", `Bearer ${rateUserToken}`)
      ).status
    ).toBe(429);
    expect(
      (
        await request(app)
          .post(`/api/followups/${crypto.randomUUID()}/report/1`)
          .set("Authorization", `Bearer ${rateUserToken}`)
      ).status
    ).toBe(429);
    expect(
      (
        await request(app)
          .post("/api/users/institutional-verification")
          .set("Authorization", `Bearer ${rateInstToken}`)
      ).status
    ).toBe(429);
  });
});
