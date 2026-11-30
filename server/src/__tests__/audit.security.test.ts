/**
 * Tests de regresión de la auditoría de seguridad (noviembre 2026).
 * Cada test cubre un hallazgo concreto; no deben modificarse para "hacerlos pasar".
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { Role, VerificationStatus } from "@prisma/client";
import app from "../app";
import { db } from "./mockDb";
import {
  seedUser,
  seedAnimal,
  seedInstitutionalProfile,
  generateTestToken,
  makeOneTimeToken,
  fakeJpeg,
  fakePdf,
  TEST_JWT_SECRET,
} from "./helpers";
import { hashToken } from "../utils/tokens";
import { getJwtSecret, EXAMPLE_JWT_SECRET } from "../config/jwt";
import { createOAuthState, verifyOAuthState, OAUTH_STATE_TTL_MS } from "../utils/oauthState";
import { resolveGoogleOAuthUser, isGoogleEmailVerified } from "../config/passport.config";
import { getSeedBlockReason, assertSeedAllowed } from "../utils/seedGuard";
import { errorHandler } from "../middlewares/errorHandler.middleware";
import { detectFileType } from "../config/cloudinary.config";
import { EmailService } from "../modules/notifications/email.service";
import emailService from "../modules/notifications/email.service";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
});

function createMockRes() {
  return {
    statusCode: 200,
    body: undefined as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
}

describe("[Auditoría] C1 — Inyección de operadores Prisma en tokens", () => {
  it("rechaza reset-password con token objeto {not: ''} y NO cambia la contraseña de la víctima", async () => {
    const victim = await seedUser({
      email: "admin-victima@cumpa.org",
      role: Role.ADMIN,
      resetPasswordToken: makeOneTimeToken(),
      resetPasswordExpires: new Date(Date.now() + 3600_000),
    });
    const originalHash = db.users.find((u) => u.id === victim.id)!.passwordHash;

    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: { not: "" }, newPassword: "Hacked12345" });

    expect(res.status).toBe(400);
    expect(db.users.find((u) => u.id === victim.id)!.passwordHash).toBe(originalHash);
  });

  it("rechaza tokens con forma de array, número u operador anidado", async () => {
    for (const token of [["a"], 12345, { gt: "" }, { contains: "a" }]) {
      const res = await request(app).post("/api/auth/reset-password").send({ token, newPassword: "Password123" });
      expect(res.status).toBe(400);
    }
  });

  it("rechaza verify-email con un token que no tiene el formato emitido (hex de 64)", async () => {
    const res = await request(app).get("/api/auth/verify-email/abc");
    expect(res.status).toBe(400);
  });

  it("rechaza login con password u email que no son texto (400, sin error 500)", async () => {
    const user = await seedUser({ email: "tipos@cumpa.org" });
    const res1 = await request(app).post("/api/auth/login").send({ email: user.email, password: { not: "" } });
    expect(res1.status).toBe(400);
    const res2 = await request(app).post("/api/auth/login").send({ email: { contains: "@" }, password: "x" });
    expect(res2.status).toBe(400);
  });

  it("el servicio también rechaza tokens no string aunque se saltee la validación (defensa en profundidad)", async () => {
    const { authService } = await import("../modules/auth/auth.service");
    await expect(authService.resetPassword({ not: "" } as any, "Password123")).rejects.toMatchObject({ statusCode: 400 });
    await expect(authService.verifyEmail({ not: "" } as any)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("[Auditoría] M6 — Tokens de un solo uso hasheados y con vencimiento", () => {
  it("forgot-password guarda solo el hash SHA-256 del token enviado por email", async () => {
    const user = await seedUser({ email: "hash@cumpa.org" });
    const spy = vi.spyOn(emailService, "sendPasswordResetEmail").mockResolvedValue({ id: "x", success: true });

    await request(app).post("/api/auth/forgot-password").send({ email: user.email }).expect(200);

    const sentToken = spy.mock.calls[0][2];
    expect(sentToken).toMatch(/^[a-f0-9]{64}$/);
    const stored = db.users.find((u) => u.id === user.id)!.resetPasswordToken;
    expect(stored).toBe(hashToken(sentToken));
    expect(stored).not.toBe(sentToken);
  });

  it("register guarda el hash del token de verificación con vencimiento de 24 h", async () => {
    const spy = vi.spyOn(emailService, "sendVerificationEmail").mockResolvedValue({ id: "x", success: true });
    await request(app)
      .post("/api/auth/register")
      .send({
        email: "nuevo.hash@cumpa.org",
        password: "Password123",
        name: "Nuevo",
        role: "PARTICULAR",
        province: "Córdoba",
        city: "Córdoba",
      })
      .expect(201);

    const sentToken = spy.mock.calls[0][2];
    const stored = db.users.find((u) => u.email === "nuevo.hash@cumpa.org")!;
    expect(stored.verificationToken).toBe(hashToken(sentToken));
    const ttl = stored.verificationExpires!.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(23 * 3600_000);
    expect(ttl).toBeLessThanOrEqual(24 * 3600_000);
  });

  it("un enlace de verificación vencido se rechaza con 400 y la cuenta sigue sin verificar", async () => {
    const token = makeOneTimeToken();
    const user = await seedUser({
      isEmailVerified: false,
      verificationToken: token,
      verificationExpires: new Date(Date.now() - 1000),
    });

    const res = await request(app).get(`/api/auth/verify-email/${token}`);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/expiró/i);
    expect(db.users.find((u) => u.id === user.id)!.isEmailVerified).toBe(false);
  });
});

describe("[Auditoría] A3/M2 — JWT: secreto robusto, algoritmo fijo y revocación", () => {
  it("en producción rechaza un JWT_SECRET corto o el valor de ejemplo, y acepta uno robusto", () => {
    process.env.NODE_ENV = "production";
    process.env.JWT_SECRET = "corto";
    expect(() => getJwtSecret()).toThrow(/débil/);
    process.env.JWT_SECRET = EXAMPLE_JWT_SECRET;
    expect(() => getJwtSecret()).toThrow(/débil/);
    process.env.JWT_SECRET = "x".repeat(48);
    expect(getJwtSecret()).toBe("x".repeat(48));
  });

  it("rechaza un token firmado con otro algoritmo (HS512) aunque use el mismo secreto", async () => {
    const user = await seedUser();
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role, tv: 0 }, TEST_JWT_SECRET, {
      algorithm: "HS512",
    });
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("rechaza un token sin firma (alg: none)", async () => {
    const user = await seedUser();
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ id: user.id, role: "ADMIN", tv: 0 })).toString("base64url");
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${header}.${payload}.`);
    expect(res.status).toBe(401);
  });

  it("restablecer la contraseña revoca los JWT emitidos antes del cambio", async () => {
    const resetToken = makeOneTimeToken();
    const user = await seedUser({
      email: "revocar@cumpa.org",
      resetPasswordToken: resetToken,
      resetPasswordExpires: new Date(Date.now() + 3600_000),
    });
    const oldJwt = generateTestToken(user);
    await request(app).get("/api/auth/me").set("Authorization", `Bearer ${oldJwt}`).expect(200);

    await request(app).post("/api/auth/reset-password").send({ token: resetToken, newPassword: "NuevaClave2026" }).expect(200);

    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${oldJwt}`);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/revocada/i);

    const login = await request(app).post("/api/auth/login").send({ email: user.email, password: "NuevaClave2026" });
    expect(login.status).toBe(200);
    await request(app).get("/api/auth/me").set("Authorization", `Bearer ${login.body.token}`).expect(200);
  });

  it("el JWT emitido en el login lleva algoritmo HS256 y la versión de sesión", async () => {
    const user = await seedUser({ email: "hs256@cumpa.org" });
    const res = await request(app).post("/api/auth/login").send({ email: user.email, password: "Password123!" });
    expect(res.status).toBe(200);
    const decoded = jwt.decode(res.body.token, { complete: true }) as any;
    expect(decoded.header.alg).toBe("HS256");
    expect(decoded.payload.tv).toBe(0);
  });
});

describe("[Auditoría] A1/M4 — Google OAuth", () => {
  const baseProfile = {
    id: "google-123",
    displayName: "Víctima Real",
    emails: [{ value: "victima@gmail.com", verified: true }],
    photos: [],
  };

  it("rechaza perfiles cuyo email no fue verificado por Google", async () => {
    const result = await resolveGoogleOAuthUser(
      { ...baseProfile, emails: [{ value: "x@gmail.com", verified: false }] } as any,
      "PARTICULAR"
    );
    expect(result).toBeNull();
    expect(isGoogleEmailVerified({ ...baseProfile, _json: { email_verified: false } } as any)).toBe(false);
    expect(db.users).toHaveLength(0);
  });

  it("al vincular una cuenta local NO verificada borra la contraseña del atacante y revoca sus sesiones", async () => {
    const attacker = await seedUser({
      email: "victima@gmail.com",
      isEmailVerified: false,
      passwordHash: "ClaveDelAtacante1",
      role: Role.INSTITUCION,
    });

    const linked = await resolveGoogleOAuthUser(baseProfile as any, "PARTICULAR");

    expect(linked?.id).toBe(attacker.id);
    const stored = db.users.find((u) => u.id === attacker.id)!;
    expect(stored.passwordHash).toBeNull();
    expect(stored.isEmailVerified).toBe(true);
    expect(stored.tokenVersion).toBe(1);

    const login = await request(app).post("/api/auth/login").send({ email: "victima@gmail.com", password: "ClaveDelAtacante1" });
    expect(login.status).toBe(401);
  });

  it("al vincular una cuenta local YA verificada conserva su contraseña", async () => {
    const owner = await seedUser({ email: "victima@gmail.com", isEmailVerified: true });
    const hashBefore = db.users.find((u) => u.id === owner.id)!.passwordHash;
    await resolveGoogleOAuthUser(baseProfile as any, "PARTICULAR");
    const stored = db.users.find((u) => u.id === owner.id)!;
    expect(stored.passwordHash).toBe(hashBefore);
    expect(await bcrypt.compare("Password123!", stored.passwordHash!)).toBe(true);
  });

  it("el state firmado detecta manipulación, firma ajena y vencimiento", () => {
    const now = Date.now();
    const state = createOAuthState(Role.INSTITUCION, "nonce_valido_123456789", now);
    expect(verifyOAuthState(state, now)?.role).toBe(Role.INSTITUCION);

    const [data, sig] = state.split(".");
    const forged = Buffer.from(JSON.stringify({ role: "ADMIN", nonce: "nonce_valido_123456789", exp: now + 60_000 })).toString("base64url");
    expect(verifyOAuthState(`${forged}.${sig}`, now)).toBeNull();
    expect(verifyOAuthState(`${data}.firma-falsa`, now)).toBeNull();
    expect(verifyOAuthState("PARTICULAR", now)).toBeNull();
    expect(verifyOAuthState(state, now + OAUTH_STATE_TTL_MS + 1)).toBeNull();
  });

  it("GET /api/auth/google sin nonce válido redirige al login con error y no inicia el flujo", async () => {
    process.env.GOOGLE_CLIENT_ID = "real-client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "real-client-secret";
    process.env.FRONTEND_URL = "https://cumpa.vercel.app";

    const res = await request(app).get("/api/auth/google?role=PARTICULAR");
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("https://cumpa.vercel.app/login?error=oauth_failed");

    const bad = await request(app).get("/api/auth/google?nonce=<script>");
    expect(bad.headers.location).toBe("https://cumpa.vercel.app/login?error=oauth_failed");
  });
});

describe("[Auditoría] M1 — Rate limiting persistente y en endpoints que envían emails", () => {
  it("bloquea el registro masivo desde una IP (6.º intento → 429)", async () => {
    vi.spyOn(emailService, "sendVerificationEmail").mockResolvedValue({ id: "x", success: true });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await request(app)
        .post("/api/auth/register")
        .send({
          email: `masivo${i}@cumpa.org`,
          password: "Password123",
          name: "Bot",
          role: "PARTICULAR",
          province: "BA",
          city: "BA",
        });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 201)).toBe(true);
    expect(statuses[5]).toBe(429);
  });

  it("limita forgot-password a 3 solicitudes por hora para el mismo email", async () => {
    const spy = vi.spyOn(emailService, "sendPasswordResetEmail").mockResolvedValue({ id: "x", success: true });
    const user = await seedUser({ email: "bombardeo@cumpa.org" });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await request(app).post("/api/auth/forgot-password").send({ email: user.email })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("bloquea la fuerza bruta distribuida en muchos emails desde una misma IP", async () => {
    for (let i = 0; i < 20; i++) {
      await request(app).post("/api/auth/login").send({ email: `random${i}@cumpa.org`, password: "x1234567" });
    }
    const res = await request(app).post("/api/auth/login").send({ email: "otro@cumpa.org", password: "x1234567" });
    expect(res.status).toBe(429);
  });

  it("los contadores viven en la base (compartidos entre instancias serverless)", async () => {
    await request(app).post("/api/auth/login").send({ email: "persistente@cumpa.org", password: "x1234567" });
    expect(db.rateLimitHits.some((h) => h.key.includes("persistente@cumpa.org"))).toBe(true);
  });

  it("si la base de rate limiting falla, el login sigue funcionando (fail-open)", async () => {
    const user = await seedUser({ email: "failopen@cumpa.org" });
    const { default: prisma } = await import("../config/prisma");
    vi.spyOn(prisma.rateLimitHit, "findUnique").mockRejectedValue(new Error("DB caída"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await request(app).post("/api/auth/login").send({ email: user.email, password: "Password123!" });
    expect(res.status).toBe(200);
  });

  it("limita las postulaciones a 10 por hora por usuario", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser();
    const token = generateTestToken(applicant);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const animal = seedAnimal(publisher.id, { name: `Animal ${i}` });
      const res = await request(app)
        .post("/api/contacts/apply")
        .set("Authorization", `Bearer ${token}`)
        .send({
          animalId: animal.id,
          type: "ADOPCION_DEFINITIVA",
          message: "Tengo mucho amor y espacio para darle.",
          phone: "1122334455",
          hasOtherPets: false,
          hasYard: true,
        });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe("[Auditoría] L3/M5 — Archivos: tipo real y documentos privados", () => {
  it("detecta el tipo real por magic bytes", () => {
    expect(detectFileType(fakeJpeg())).toBe("jpeg");
    expect(detectFileType(fakePdf())).toBe("pdf");
    expect(detectFileType(Buffer.from("<svg onload=alert(1)></svg>"))).toBeNull();
  });

  it("rechaza una 'foto' de animal que en realidad no es una imagen (mimetype falsificado)", async () => {
    const user = await seedUser();
    const res = await request(app)
      .post("/api/animals")
      .set("Authorization", `Bearer ${generateTestToken(user)}`)
      .field("name", "Falso")
      .field("species", "PERRO")
      .field("sex", "MACHO")
      .field("size", "CHICO")
      .field("ageCategory", "ADULTO")
      .field("description", "Descripción suficientemente larga para validar.")
      .field("modality", "ADOPCION_DEFINITIVA")
      .field("province", "BA")
      .field("city", "BA")
      .attach("images", Buffer.from("<html><script>alert(1)</script></html>"), {
        filename: "foto.jpg",
        contentType: "image/jpeg",
      });
    expect(res.status).toBe(400);
    expect(db.animals).toHaveLength(0);
  });

  it("no acepta PDF como foto de animal", async () => {
    const user = await seedUser();
    const res = await request(app)
      .post("/api/animals")
      .set("Authorization", `Bearer ${generateTestToken(user)}`)
      .field("name", "Pdf")
      .field("species", "PERRO")
      .field("sex", "MACHO")
      .field("size", "CHICO")
      .field("ageCategory", "ADULTO")
      .field("description", "Descripción suficientemente larga para validar.")
      .field("modality", "ADOPCION_DEFINITIVA")
      .field("province", "BA")
      .field("city", "BA")
      .attach("images", fakePdf(), { filename: "foto.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(400);
  });

  it("la constancia de CUIT se guarda como referencia privada y el admin recibe una URL temporal", async () => {
    const inst = await seedUser({ role: Role.INSTITUCION });
    const res = await request(app)
      .post("/api/users/institutional-verification")
      .set("Authorization", `Bearer ${generateTestToken(inst)}`)
      .field("legalName", "Refugio Privado")
      .field("cuit", "30-11111111-8")
      .attach("documentFile", fakePdf(), { filename: "constancia.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(201);

    const stored = db.institutionalProfiles.find((p) => p.userId === inst.id)!;
    expect(stored.documentUrl).toMatch(/^cld-auth:/);
    expect(stored.documentUrl).not.toContain("constancia");

    const admin = await seedUser({ role: Role.ADMIN });
    const pending = await request(app)
      .get("/api/admin/institutions/pending")
      .set("Authorization", `Bearer ${generateTestToken(admin)}`);
    expect(pending.status).toBe(200);
    expect(pending.body[0].documentUrl).toMatch(/^https:\/\//);
    expect(pending.body[0].documentUrl).not.toMatch(/^cld-auth:/);
  });
});

describe("[Auditoría] Validaciones de entrada endurecidas", () => {
  it("avatarUrl y websiteUrl deben ser https", async () => {
    const user = await seedUser({ role: Role.INSTITUCION });
    const token = generateTestToken(user);
    const http = await request(app).put("/api/users/profile").set("Authorization", `Bearer ${token}`).send({ avatarUrl: "http://tracker.example/pixel.png" });
    expect(http.status).toBe(400);
    const https = await request(app).put("/api/users/profile").set("Authorization", `Bearer ${token}`).send({ avatarUrl: "https://res.cloudinary.com/x/avatar.png" });
    expect(https.status).toBe(200);

    const web = await request(app)
      .post("/api/users/institutional-verification")
      .set("Authorization", `Bearer ${token}`)
      .field("legalName", "Refugio Web")
      .field("cuit", "30-11111111-8")
      .field("websiteUrl", "http://inseguro.org");
    expect(web.status).toBe(400);
  });

  it("un nombre que no es texto en el perfil devuelve 400 (no 500)", async () => {
    const user = await seedUser();
    const res = await request(app).put("/api/users/profile").set("Authorization", `Bearer ${generateTestToken(user)}`).send({ name: ["a", "b"] });
    expect(res.status).toBe(400);
  });

  it("los booleanos de animales no aceptan valores ambiguos ('no' ya no se convierte en true)", async () => {
    const user = await seedUser();
    const animal = seedAnimal(user.id);
    const res = await request(app)
      .put(`/api/animals/${animal.id}`)
      .set("Authorization", `Bearer ${generateTestToken(user)}`)
      .send({ isNeutered: "no" });
    expect(res.status).toBe(400);
  });

  it("GET y DELETE /api/animals/:id exigen un UUID", async () => {
    const user = await seedUser();
    expect((await request(app).get("/api/animals/no-es-uuid")).status).toBe(400);
    expect((await request(app).delete("/api/animals/no-es-uuid").set("Authorization", `Bearer ${generateTestToken(user)}`)).status).toBe(400);
  });

  it("filtros repetidos del catálogo (?species=A&species=B) devuelven 400 en lugar de 500", async () => {
    const res = await request(app).get("/api/animals?species=PERRO&species=GATO");
    expect(res.status).toBe(400);
  });

  it("rechazar una postulación exige un motivo", async () => {
    const publisher = await seedUser();
    const applicant = await seedUser();
    const animal = seedAnimal(publisher.id);
    const apply = await request(app)
      .post("/api/contacts/apply")
      .set("Authorization", `Bearer ${generateTestToken(applicant)}`)
      .send({ animalId: animal.id, type: "ADOPCION_DEFINITIVA", message: "Quiero darle un hogar lleno de amor.", phone: "1122334455", hasOtherPets: false, hasYard: true });
    const res = await request(app)
      .patch(`/api/contacts/${apply.body.requestId}/status`)
      .set("Authorization", `Bearer ${generateTestToken(publisher)}`)
      .send({ status: "RECHAZADA" });
    expect(res.status).toBe(400);
    expect(db.adoptionRequests[0].status).toBe("PENDIENTE");
  });
});

describe("[Auditoría] Manejo de errores, CORS y logs", () => {
  it("un origen no permitido por CORS recibe 403 (no 500)", async () => {
    process.env.FRONTEND_URL = "https://cumpa.vercel.app";
    const res = await request(app).get("/api/animals").set("Origin", "https://evil.example");
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/CORS/);
  });

  it("en producción '*' en FRONTEND_URL no refleja orígenes arbitrarios", async () => {
    process.env.NODE_ENV = "production";
    process.env.FRONTEND_URL = "*";
    const res = await request(app).get("/api/animals").set("Origin", "https://evil.example");
    expect(res.status).toBe(403);
  });

  it("mapea P2025 a 404 y no etiqueta cualquier 400 como 'JSON inválido'", () => {
    const res404 = createMockRes();
    errorHandler({ code: "P2025" }, {} as any, res404 as any, vi.fn());
    expect(res404.statusCode).toBe(404);

    const res400 = createMockRes();
    errorHandler({ status: 400, message: "URIError" }, {} as any, res400 as any, vi.fn());
    expect(res400.statusCode).toBe(400);
    expect(res400.body.message).not.toMatch(/JSON/);
  });

  it("en producción sin SMTP no simula el envío ni imprime el email (que contiene tokens)", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    const service = new EmailService();
    const token = makeOneTimeToken();
    const result = await service.sendPasswordResetEmail("x@cumpa.org", "X", token);

    expect(result.success).toBe(false);
    const printed = logSpy.mock.calls.flat().join(" ");
    expect(printed).not.toContain(token);
  });
});

describe("[Auditoría] A2 — Guarda de entorno del seed", () => {
  it("bloquea el seed en producción y contra bases remotas, salvo ALLOW_SEED=1", () => {
    expect(getSeedBlockReason({ NODE_ENV: "production" } as any)).toMatch(/production/);
    expect(getSeedBlockReason({ DATABASE_URL: "postgresql://u:p@ep-x.sa-east-1.aws.neon.tech/db" } as any)).toMatch(/remota/);
    expect(getSeedBlockReason({ NODE_ENV: "production", ALLOW_SEED: "1" } as any)).toBeNull();
    expect(getSeedBlockReason({ DATABASE_URL: "postgresql://u:p@localhost:5432/cumpa" } as any)).toBeNull();
    expect(() => assertSeedAllowed({ NODE_ENV: "production" } as any)).toThrow(/ALLOW_SEED=1/);
  });
});

describe("[Auditoría] L1 — Login sin filtrar existencia de cuentas", () => {
  it("email inexistente y contraseña incorrecta responden igual (401, mismo mensaje)", async () => {
    const user = await seedUser({ email: "existe@cumpa.org" });
    const wrongPass = await request(app).post("/api/auth/login").send({ email: user.email, password: "Incorrecta1" });
    const noUser = await request(app).post("/api/auth/login").send({ email: "noexiste@cumpa.org", password: "Incorrecta1" });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(noUser.body.message).toBe(wrongPass.body.message);
  });

  it("el 403 por email no verificado incluye un código estable para el frontend", async () => {
    const user = await seedUser({ email: "sinverificar@cumpa.org", isEmailVerified: false });
    const res = await request(app).post("/api/auth/login").send({ email: user.email, password: "Password123!" });
    expect(res.status).toBe(403);
    expect(res.body.details?.code).toBe("EMAIL_NOT_VERIFIED");
  });
});

describe("[Auditoría] Verificación institucional", () => {
  it("una institución con CUIT aprobado no puede volver a solicitar ni sube archivos en vano", async () => {
    const inst = await seedUser({ role: Role.INSTITUCION });
    seedInstitutionalProfile(inst.id, { verificationStatus: VerificationStatus.APROBADA, cuit: "30111111118" });
    const cloud = await import("../config/cloudinary.config");
    const uploadSpy = vi.spyOn(cloud, "uploadToCloudinary");

    const res = await request(app)
      .post("/api/users/institutional-verification")
      .set("Authorization", `Bearer ${generateTestToken(inst)}`)
      .field("legalName", "Refugio")
      .field("cuit", "30-11111111-8")
      .attach("documentFile", fakePdf(), { filename: "c.pdf", contentType: "application/pdf" });

    expect(res.status).toBe(409);
    expect(uploadSpy).not.toHaveBeenCalled();
  });
});
