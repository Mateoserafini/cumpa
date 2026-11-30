/**
 * Tests de regresión de la auditoría: integridad de datos, reglas de negocio y crons.
 * Cada test cubre un hallazgo concreto; no deben modificarse para "hacerlos pasar".
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import crypto from "crypto";
import {
  Role,
  AnimalStatus,
  RequestStatus,
  FollowUpStatus,
  ReportStatus,
  Modality,
  VerificationStatus,
  ReportTargetType,
  ReportReviewStatus,
} from "@prisma/client";
import app from "../app";
import { db } from "./mockDb";
import { seedUser, seedAnimal, seedInstitutionalProfile, seedReport, generateTestToken, fakeJpeg } from "./helpers";
import emailService from "../modules/notifications/email.service";
import { runFollowUpReminderJob } from "../jobs/followupReminder.job";
import { runFollowUpBreachAlertJob } from "../jobs/followupBreachAlert.job";
import { endOfDayAR, formatDateAR } from "../utils/dates";

afterEach(() => {
  vi.restoreAllMocks();
});

const DAY = 24 * 60 * 60 * 1000;

async function apply(applicantToken: string, animalId: string, type: Modality = Modality.ADOPCION_DEFINITIVA) {
  return request(app)
    .post("/api/contacts/apply")
    .set("Authorization", `Bearer ${applicantToken}`)
    .send({
      animalId,
      type,
      message: "Tengo un hogar amplio y mucho tiempo para dedicarle.",
      phone: "1122334455",
      hasOtherPets: false,
      hasYard: true,
    });
}

function resolve(token: string, requestId: string, status: RequestStatus, rejectionReason?: string) {
  return request(app)
    .patch(`/api/contacts/${requestId}/status`)
    .set("Authorization", `Bearer ${token}`)
    .send({ status, ...(rejectionReason ? { rejectionReason } : {}) });
}

function seedFollowUp(params: {
  animalId: string;
  adopterId: string;
  guardianId: string;
  status?: FollowUpStatus;
  endDate?: Date;
  reports: Array<{ monthNumber?: number; dueDate: Date; status?: ReportStatus; alertSentAt?: Date | null }>;
}) {
  const followUpId = crypto.randomUUID();
  const now = new Date();
  db.followUps.push({
    id: followUpId,
    animalId: params.animalId,
    adopterId: params.adopterId,
    guardianId: params.guardianId,
    startDate: now,
    endDate: params.endDate ?? new Date(now.getTime() + 180 * DAY),
    durationMonths: 6,
    status: params.status ?? FollowUpStatus.ACTIVO,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  });
  const reportIds = params.reports.map((r, i) => {
    const id = crypto.randomUUID();
    db.followUpReports.push({
      id,
      followUpId,
      monthNumber: r.monthNumber ?? i + 1,
      dueDate: r.dueDate,
      submittedAt: null,
      imageUrl: null,
      imagePublicId: null,
      notes: null,
      status: r.status ?? ReportStatus.PENDIENTE,
      reminderSentAt: null,
      alertSentAt: r.alertSentAt ?? null,
      criticalAlertSentAt: null,
      reviewedByGuardian: false,
      guardianFeedback: null,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  });
  return { followUpId, reportIds };
}

describe("[Auditoría] Postulaciones: condiciones de carrera y atomicidad", () => {
  it("dos aprobaciones simultáneas del mismo animal: una gana (200) y la otra recibe 409", async () => {
    const publisher = await seedUser();
    const a1 = await seedUser();
    const a2 = await seedUser();
    const animal = seedAnimal(publisher.id);
    const r1 = await apply(generateTestToken(a1), animal.id);
    const r2 = await apply(generateTestToken(a2), animal.id);
    const pubToken = generateTestToken(publisher);

    const [res1, res2] = await Promise.all([
      resolve(pubToken, r1.body.requestId, RequestStatus.APROBADA),
      resolve(pubToken, r2.body.requestId, RequestStatus.APROBADA),
    ]);

    expect([res1.status, res2.status].sort()).toEqual([200, 409]);
    expect(db.adoptionRequests.filter((r) => r.status === RequestStatus.APROBADA)).toHaveLength(1);
    expect(db.followUps.filter((f) => f.animalId === animal.id)).toHaveLength(1);
    expect(db.animals.find((a) => a.id === animal.id)!.status).toBe(AnimalStatus.ADOPTADO);
  });

  it("aprobar y rechazar la misma postulación a la vez: el estado final es coherente con el animal", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser();
    const animal = seedAnimal(publisher.id);
    const r = await apply(generateTestToken(applicant), animal.id);
    const pubToken = generateTestToken(publisher);

    const results = await Promise.all([
      resolve(pubToken, r.body.requestId, RequestStatus.APROBADA),
      resolve(pubToken, r.body.requestId, RequestStatus.RECHAZADA, "No cumple los requisitos."),
    ]);

    expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
    const finalRequest = db.adoptionRequests.find((x) => x.id === r.body.requestId)!;
    const finalAnimal = db.animals.find((a) => a.id === animal.id)!;
    if (finalRequest.status === RequestStatus.APROBADA) {
      expect(finalAnimal.status).toBe(AnimalStatus.ADOPTADO);
    } else {
      expect(finalRequest.status).toBe(RequestStatus.RECHAZADA);
      expect(finalAnimal.status).toBe(AnimalStatus.DISPONIBLE);
      expect(db.followUps).toHaveLength(0);
    }
  });

  it("si el animal ya tiene un seguimiento activo, la aprobación se revierte por completo (rollback)", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser();
    const other = await seedUser();
    const animal = seedAnimal(publisher.id);
    seedFollowUp({ animalId: animal.id, adopterId: other.id, guardianId: publisher.id, reports: [] });
    const r = await apply(generateTestToken(applicant), animal.id);

    const res = await resolve(generateTestToken(publisher), r.body.requestId, RequestStatus.APROBADA);

    expect(res.status).toBe(409);
    expect(db.adoptionRequests.find((x) => x.id === r.body.requestId)!.status).toBe(RequestStatus.PENDIENTE);
    expect(db.animals.find((a) => a.id === animal.id)!.status).toBe(AnimalStatus.DISPONIBLE);
  });

  it("al aprobar, avisa por email a los postulantes cuyas solicitudes se cancelaron", async () => {
    const publisher = await seedUser();
    const winner = await seedUser({ email: "ganador@cumpa.org" });
    const loser = await seedUser({ email: "perdedor@cumpa.org" });
    const animal = seedAnimal(publisher.id);
    const rw = await apply(generateTestToken(winner), animal.id);
    await apply(generateTestToken(loser), animal.id);
    const spy = vi.spyOn(emailService, "sendApplicationStatusChangeNotice").mockResolvedValue({ id: "x", success: true });

    await resolve(generateTestToken(publisher), rw.body.requestId, RequestStatus.APROBADA).expect(200);

    const recipients = spy.mock.calls.map((c) => [c[0], c[3]]);
    expect(recipients).toContainEqual(["ganador@cumpa.org", RequestStatus.APROBADA]);
    expect(recipients).toContainEqual(["perdedor@cumpa.org", RequestStatus.CANCELADA]);
  });

  it("pasar una postulación a EN_REVISION marca al animal como EN_PROCESO", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser();
    const animal = seedAnimal(publisher.id);
    const r = await apply(generateTestToken(applicant), animal.id);
    await resolve(generateTestToken(publisher), r.body.requestId, RequestStatus.EN_REVISION).expect(200);
    expect(db.animals.find((a) => a.id === animal.id)!.status).toBe(AnimalStatus.EN_PROCESO);
  });

  it("un doble envío simultáneo de la misma postulación crea una sola solicitud activa", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser();
    const animal = seedAnimal(publisher.id);
    const token = generateTestToken(applicant);

    const [x, y] = await Promise.all([apply(token, animal.id), apply(token, animal.id)]);

    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect(db.adoptionRequests.filter((r) => r.applicantId === applicant.id)).toHaveLength(1);
  });

  it("los vencimientos del seguimiento se fijan al final del día en hora argentina", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser();
    const animal = seedAnimal(publisher.id);
    const r = await apply(generateTestToken(applicant), animal.id);
    await resolve(generateTestToken(publisher), r.body.requestId, RequestStatus.APROBADA).expect(200);

    const reports = db.followUpReports.sort((a, b) => a.monthNumber - b.monthNumber);
    expect(reports).toHaveLength(6);
    for (const report of reports) {
      // 23:59:59.999 en Argentina = 02:59:59.999 UTC
      expect(report.dueDate.getUTCHours()).toBe(2);
      expect(report.dueDate.getUTCMinutes()).toBe(59);
      expect(report.dueDate.getTime()).toBe(endOfDayAR(report.dueDate).getTime());
    }
  });
});

describe("[Auditoría] Ciclo de vida de tránsitos y publicaciones", () => {
  it("un tránsito puede finalizar (EN_TRANSITO → DISPONIBLE) y luego el animal tiene una adopción con nuevo seguimiento", async () => {
    const publisher = await seedUser();
    const transitante = await seedUser();
    const adoptante = await seedUser();
    const animal = seedAnimal(publisher.id, { modality: Modality.AMBAS });
    const pubToken = generateTestToken(publisher);

    const t = await apply(generateTestToken(transitante), animal.id, Modality.TRANSITO_TEMPORARIO);
    await resolve(pubToken, t.body.requestId, RequestStatus.APROBADA).expect(200);
    expect(db.animals.find((a) => a.id === animal.id)!.status).toBe(AnimalStatus.EN_TRANSITO);

    const end = await request(app)
      .patch(`/api/animals/${animal.id}/status`)
      .set("Authorization", `Bearer ${pubToken}`)
      .send({ status: AnimalStatus.DISPONIBLE });
    expect(end.status).toBe(200);
    expect(db.followUps.find((f) => f.adopterId === transitante.id)!.status).toBe(FollowUpStatus.COMPLETADO);

    const a = await apply(generateTestToken(adoptante), animal.id, Modality.ADOPCION_DEFINITIVA);
    const approved = await resolve(pubToken, a.body.requestId, RequestStatus.APROBADA);
    expect(approved.status).toBe(200);
    expect(approved.body.followUpCreated).toBe(true);
    expect(db.followUps.filter((f) => f.animalId === animal.id)).toHaveLength(2);
  });

  it("un animal en tránsito no puede pasar a PAUSADA ni a otros estados distintos de DISPONIBLE", async () => {
    const publisher = await seedUser();
    const animal = seedAnimal(publisher.id, { status: AnimalStatus.EN_TRANSITO });
    const res = await request(app)
      .patch(`/api/animals/${animal.id}/status`)
      .set("Authorization", `Bearer ${generateTestToken(publisher)}`)
      .send({ status: AnimalStatus.PAUSADA });
    expect(res.status).toBe(409);
  });

  it("pausar una publicación cancela sus postulaciones pendientes y avisa a los postulantes", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser({ email: "avisado@cumpa.org" });
    const animal = seedAnimal(publisher.id);
    const r = await apply(generateTestToken(applicant), animal.id);
    const spy = vi.spyOn(emailService, "sendApplicationStatusChangeNotice").mockResolvedValue({ id: "x", success: true });

    await request(app)
      .patch(`/api/animals/${animal.id}/status`)
      .set("Authorization", `Bearer ${generateTestToken(publisher)}`)
      .send({ status: AnimalStatus.PAUSADA })
      .expect(200);

    expect(db.adoptionRequests.find((x) => x.id === r.body.requestId)!.status).toBe(RequestStatus.CANCELADA);
    expect(spy).toHaveBeenCalledWith("avisado@cumpa.org", expect.any(String), animal.name, RequestStatus.CANCELADA, expect.any(String));
  });

  it("el dueño no puede borrar una publicación con un seguimiento en curso", async () => {
    const publisher = await seedUser();
    const adopter = await seedUser();
    const animal = seedAnimal(publisher.id, { status: AnimalStatus.ADOPTADO });
    seedFollowUp({ animalId: animal.id, adopterId: adopter.id, guardianId: publisher.id, reports: [] });

    const res = await request(app)
      .delete(`/api/animals/${animal.id}`)
      .set("Authorization", `Bearer ${generateTestToken(publisher)}`);
    expect(res.status).toBe(409);
    expect(db.animals.find((a) => a.id === animal.id)!.deletedAt).toBeNull();
  });

  it("una publicación PAUSADA no es visible para terceros pero sí para su dueño y un admin", async () => {
    const publisher = await seedUser();
    const admin = await seedUser({ role: Role.ADMIN });
    const stranger = await seedUser();
    const animal = seedAnimal(publisher.id, { status: AnimalStatus.PAUSADA });

    expect((await request(app).get(`/api/animals/${animal.id}`)).status).toBe(404);
    expect(
      (await request(app).get(`/api/animals/${animal.id}`).set("Authorization", `Bearer ${generateTestToken(stranger)}`)).status
    ).toBe(404);
    expect(
      (await request(app).get(`/api/animals/${animal.id}`).set("Authorization", `Bearer ${generateTestToken(publisher)}`)).status
    ).toBe(200);
    expect(
      (await request(app).get(`/api/animals/${animal.id}`).set("Authorization", `Bearer ${generateTestToken(admin)}`)).status
    ).toBe(200);
  });
});

describe("[Auditoría] Sanciones de moderación", () => {
  it("BAN_USER oculta sus publicaciones, cancela postulaciones, revoca su sesión y no puede repetirse", async () => {
    const admin = await seedUser({ role: Role.ADMIN });
    const offender = await seedUser();
    const applicant = await seedUser();
    const reporter = await seedUser();
    const animal = seedAnimal(offender.id, { name: "Publicación del infractor" });
    const offenderToken = generateTestToken(offender);
    expect((await apply(generateTestToken(applicant), animal.id)).status).toBe(201);
    const report = seedReport(reporter.id, { targetType: ReportTargetType.USER, targetId: offender.id });
    const adminToken = generateTestToken(admin);

    const ban = await request(app)
      .patch(`/api/admin/reports/${report.id}/resolve`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: ReportReviewStatus.RESUELTO, resolutionNotes: "Sanción por estafa comprobada.", takeAction: "BAN_USER" });
    expect(ban.status).toBe(200);

    const catalog = await request(app).get("/api/animals");
    expect(catalog.body.data.map((a: any) => a.id)).not.toContain(animal.id);
    expect((await request(app).get(`/api/animals/${animal.id}`)).status).toBe(404);
    expect(db.adoptionRequests[0].status).toBe(RequestStatus.CANCELADA);
    expect((await request(app).get("/api/auth/me").set("Authorization", `Bearer ${offenderToken}`)).status).toBe(401);

    const again = await request(app)
      .patch(`/api/admin/reports/${report.id}/resolve`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: ReportReviewStatus.RESUELTO, resolutionNotes: "Segundo intento de resolución.", takeAction: "NONE" });
    expect(again.status).toBe(409);
  });

  it("BAN_USER sobre un usuario inexistente responde 404 y deja la denuncia sin resolver", async () => {
    const admin = await seedUser({ role: Role.ADMIN });
    const reporter = await seedUser();
    const report = seedReport(reporter.id, { targetType: ReportTargetType.USER, targetId: crypto.randomUUID() });
    const res = await request(app)
      .patch(`/api/admin/reports/${report.id}/resolve`)
      .set("Authorization", `Bearer ${generateTestToken(admin)}`)
      .send({ status: ReportReviewStatus.RESUELTO, resolutionNotes: "Intento de sanción inválido.", takeAction: "BAN_USER" });
    expect(res.status).toBe(404);
    expect(db.reports.find((r) => r.id === report.id)!.status).toBe(ReportReviewStatus.PENDIENTE);
  });

  it("una verificación institucional solo se dictamina una vez y el rechazo no registra fecha de aprobación", async () => {
    const admin = await seedUser({ role: Role.ADMIN });
    const inst = await seedUser({ role: Role.INSTITUCION });
    const profile = seedInstitutionalProfile(inst.id, { verificationStatus: VerificationStatus.PENDIENTE, verifiedAt: null as any });
    const token = generateTestToken(admin);

    const reject = await request(app)
      .patch(`/api/admin/institutions/${profile.id}/verify`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: VerificationStatus.RECHAZADA, notes: "Documentación ilegible." });
    expect(reject.status).toBe(200);
    expect(db.institutionalProfiles[0].verifiedAt).toBeNull();

    const approveAfter = await request(app)
      .patch(`/api/admin/institutions/${profile.id}/verify`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: VerificationStatus.APROBADA });
    expect(approveAfter.status).toBe(409);
  });
});

describe("[Auditoría] Reportes mensuales de seguimiento", () => {
  async function setup(dueInDays: number, followUpStatus: FollowUpStatus = FollowUpStatus.ACTIVO) {
    const guardian = await seedUser();
    const adopter = await seedUser();
    const animal = seedAnimal(guardian.id, { status: AnimalStatus.ADOPTADO });
    const { followUpId, reportIds } = seedFollowUp({
      animalId: animal.id,
      adopterId: adopter.id,
      guardianId: guardian.id,
      status: followUpStatus,
      reports: [{ monthNumber: 1, dueDate: new Date(Date.now() + dueInDays * DAY) }],
    });
    return { guardian, adopter, followUpId, reportId: reportIds[0], adopterToken: generateTestToken(adopter) };
  }

  function submit(token: string, followUpId: string) {
    return request(app)
      .post(`/api/followups/${followUpId}/report/1`)
      .set("Authorization", `Bearer ${token}`)
      .field("notes", "Está feliz y sano.")
      .attach("image", fakeJpeg(), { filename: "foto.jpg", contentType: "image/jpeg" });
  }

  it("no se puede entregar un reporte antes de su ventana (7 días antes del vencimiento)", async () => {
    const { followUpId, adopterToken } = await setup(20);
    const res = await submit(adopterToken, followUpId);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/se habilita a partir del/);
  });

  it("dentro de la ventana la entrega funciona", async () => {
    const { followUpId, adopterToken } = await setup(5);
    expect((await submit(adopterToken, followUpId)).status).toBe(200);
  });

  it("un seguimiento ya COMPLETADO no admite nuevos reportes", async () => {
    const { followUpId, adopterToken } = await setup(2, FollowUpStatus.COMPLETADO);
    expect((await submit(adopterToken, followUpId)).status).toBe(409);
  });

  it("dos entregas simultáneas del mismo mes: solo una se registra", async () => {
    const { followUpId, adopterToken } = await setup(2);
    const [a, b] = await Promise.all([submit(adopterToken, followUpId), submit(adopterToken, followUpId)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(db.followUpReports.filter((r) => r.status === ReportStatus.CUMPLIDO)).toHaveLength(1);
  });

  it("un feedback vacío del tutor no borra el comentario anterior", async () => {
    const { followUpId, adopterToken, guardian, reportId } = await setup(2);
    expect((await submit(adopterToken, followUpId)).status).toBe(200);
    const token = generateTestToken(guardian);
    await request(app)
      .patch(`/api/followups/report/${reportId}/review`)
      .set("Authorization", `Bearer ${token}`)
      .send({ reviewedByGuardian: true, guardianFeedback: "Excelente seguimiento." })
      .expect(200);
    await request(app)
      .patch(`/api/followups/report/${reportId}/review`)
      .set("Authorization", `Bearer ${token}`)
      .send({ reviewedByGuardian: true, guardianFeedback: "" })
      .expect(200);
    expect(db.followUpReports.find((r) => r.id === reportId)!.guardianFeedback).toBe("Excelente seguimiento.");
  });
});

describe("[Auditoría] Crons idempotentes", () => {
  it("dos ejecuciones simultáneas del recordatorio envían un solo email por reporte", async () => {
    const guardian = await seedUser();
    const adopter = await seedUser();
    const animal = seedAnimal(guardian.id);
    seedFollowUp({ animalId: animal.id, adopterId: adopter.id, guardianId: guardian.id, reports: [{ dueDate: new Date(Date.now() + 2 * DAY) }] });
    const spy = vi.spyOn(emailService, "sendFollowUpReminderEmail").mockResolvedValue({ id: "x", success: true });

    const [r1, r2] = await Promise.all([runFollowUpReminderJob(), runFollowUpReminderJob()]);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(r1.remindersSent + r2.remindersSent).toBe(1);
  });

  it("si el recordatorio falla, se libera para reintentarse en la siguiente ejecución", async () => {
    const guardian = await seedUser();
    const adopter = await seedUser();
    const animal = seedAnimal(guardian.id);
    const { reportIds } = seedFollowUp({ animalId: animal.id, adopterId: adopter.id, guardianId: guardian.id, reports: [{ dueDate: new Date(Date.now() + 2 * DAY) }] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi
      .spyOn(emailService, "sendFollowUpReminderEmail")
      .mockResolvedValueOnce({ id: "f", success: false, error: "SMTP caído" })
      .mockResolvedValueOnce({ id: "ok", success: true });

    const first = await runFollowUpReminderJob();
    expect(first).toEqual({ remindersSent: 0, failed: 1 });
    expect(db.followUpReports.find((r) => r.id === reportIds[0])!.reminderSentAt).toBeNull();

    const second = await runFollowUpReminderJob();
    expect(second).toEqual({ remindersSent: 1, failed: 0 });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("no envía recordatorios a adoptantes dados de baja", async () => {
    const guardian = await seedUser();
    const adopter = await seedUser();
    db.users.find((u) => u.id === adopter.id)!.deletedAt = new Date();
    const animal = seedAnimal(guardian.id);
    seedFollowUp({ animalId: animal.id, adopterId: adopter.id, guardianId: guardian.id, reports: [{ dueDate: new Date(Date.now() + DAY) }] });
    const spy = vi.spyOn(emailService, "sendFollowUpReminderEmail").mockResolvedValue({ id: "x", success: true });
    await runFollowUpReminderJob();
    expect(spy).not.toHaveBeenCalled();
  });

  it("una alerta de mora que falló se reenvía en la siguiente ejecución y nunca se duplica", async () => {
    const guardian = await seedUser();
    const adopter = await seedUser();
    const animal = seedAnimal(guardian.id);
    seedFollowUp({ animalId: animal.id, adopterId: adopter.id, guardianId: guardian.id, reports: [{ dueDate: new Date(Date.now() - 2 * DAY) }] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi
      .spyOn(emailService, "sendFollowUpAlertEmail")
      .mockResolvedValueOnce({ id: "f", success: false, error: "SMTP caído" })
      .mockResolvedValue({ id: "ok", success: true });

    await runFollowUpBreachAlertJob();
    const second = await runFollowUpBreachAlertJob();
    const third = await runFollowUpBreachAlertJob();

    expect(second.alertsSent).toBe(1);
    expect(third.alertsSent).toBe(0);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("la alerta crítica se envía una sola vez aunque el cron corra varias veces", async () => {
    const guardian = await seedUser();
    const adopter = await seedUser();
    const animal = seedAnimal(guardian.id);
    seedFollowUp({
      animalId: animal.id,
      adopterId: adopter.id,
      guardianId: guardian.id,
      status: FollowUpStatus.EN_MORA,
      reports: [{ dueDate: new Date(Date.now() - 20 * DAY), status: ReportStatus.ATRASADO, alertSentAt: new Date() }],
    });
    const spy = vi.spyOn(emailService, "sendFollowUpBreachCriticalEmail").mockResolvedValue({ id: "x", success: true });

    await Promise.all([runFollowUpBreachAlertJob(), runFollowUpBreachAlertJob()]);
    await runFollowUpBreachAlertJob();

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("cierra los seguimientos vencidos cuyos reportes ya están todos resueltos", async () => {
    const guardian = await seedUser();
    const adopter = await seedUser();
    const animal = seedAnimal(guardian.id);
    const past = new Date(Date.now() - 10 * DAY);
    const { followUpId } = seedFollowUp({
      animalId: animal.id,
      adopterId: adopter.id,
      guardianId: guardian.id,
      status: FollowUpStatus.ALERTA_DISPARADA,
      endDate: past,
      reports: [
        { dueDate: past, status: ReportStatus.CUMPLIDO },
        { dueDate: past, status: ReportStatus.INCUMPLIDO, alertSentAt: new Date() },
      ],
    });
    vi.spyOn(emailService, "sendFollowUpBreachCriticalEmail").mockResolvedValue({ id: "x", success: true });

    const result = await runFollowUpBreachAlertJob();

    expect(result.followUpsClosed).toBe(1);
    expect(db.followUps.find((f) => f.id === followUpId)!.status).toBe(FollowUpStatus.COMPLETADO);
  });
});

describe("[Auditoría] Fechas en hora argentina", () => {
  it("formatDateAR no depende de la zona horaria del servidor (UTC en Vercel)", () => {
    // 10/03/2026 01:30 UTC = 09/03/2026 22:30 en Argentina
    expect(formatDateAR(new Date("2026-03-10T01:30:00Z"))).toBe("09/03/2026");
  });

  it("endOfDayAR devuelve las 23:59:59.999 del día argentino", () => {
    expect(endOfDayAR(new Date("2026-03-10T01:30:00Z")).toISOString()).toBe("2026-03-10T02:59:59.999Z");
    expect(endOfDayAR(new Date("2026-03-10T15:00:00Z")).toISOString()).toBe("2026-03-11T02:59:59.999Z");
  });

  it("el email de recordatorio muestra la fecha argentina", async () => {
    const { EmailService } = await import("../modules/notifications/email.service");
    const service = new EmailService();
    const sendSpy = vi.spyOn(service as any, "sendEmail").mockResolvedValue({ id: "x", success: true });
    await service.sendFollowUpReminderEmail("a@b.com", "Ana", "Luna", 1, new Date("2026-03-10T01:30:00Z"));
    expect(sendSpy.mock.calls[0][2]).toContain("09/03/2026");
  });
});
