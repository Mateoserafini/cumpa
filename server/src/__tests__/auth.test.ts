import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../app";
import { db, resetMockDb } from "./mockDb";
import { seedUser, makeOneTimeToken } from "./helpers";
import { Role } from "@prisma/client";
import { loginRateLimiter } from "../middlewares/rateLimiter.middleware";

describe("Auth Integration Tests (/api/auth)", () => {
  beforeEach(() => {
    resetMockDb();
    loginRateLimiter.reset();
  });

  describe("POST /api/auth/register", () => {
    it("debe registrar un usuario exitosamente con rol PARTICULAR y email no verificado", async () => {
      const payload = {
        email: "nuevo.usuario@cumpa.org",
        password: "Password123!",
        name: "Carlos Adoptante",
        role: Role.PARTICULAR,
        province: "Buenos Aires",
        city: "Mar del Plata",
        phone: "2234567890",
      };

      const response = await request(app)
        .post("/api/auth/register")
        .send(payload);

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty("userId");
      expect(response.body.message).toMatch(/éxito/i);

      // Verificar persistencia en base de datos
      const userInDb = db.users.find((u) => u.email === payload.email);
      expect(userInDb).toBeDefined();
      expect(userInDb?.isEmailVerified).toBe(false);
      expect(userInDb?.verificationToken).toBeTruthy();
    });

    it("debe rechazar el registro con código 409 si el email ya existe", async () => {
      await seedUser({ email: "existente@cumpa.org" });

      const response = await request(app)
        .post("/api/auth/register")
        .send({
          email: "existente@cumpa.org",
          password: "Password123!",
          name: "Carlos Duplicado",
          role: Role.PARTICULAR,
          province: "Buenos Aires",
          city: "La Plata",
        });

      expect(response.status).toBe(409);
      expect(response.body.message).toMatch(/ya existe/i);
    });

    it("debe rechazar con código 400 si los campos obligatorios están ausentes o son inválidos", async () => {
      const response = await request(app)
        .post("/api/auth/register")
        .send({
          email: "email-invalido",
          password: "123", // Muy corta
        });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty("errors");
    });
  });

  describe("POST /api/auth/login y Rate Limiting (3 intentos fallidos)", () => {
    it("debe iniciar sesión exitosamente si las credenciales son válidas y el email está verificado", async () => {
      const user = await seedUser({
        email: "activo@cumpa.org",
        passwordHash: "Password123!",
        isEmailVerified: true,
      });

      const response = await request(app)
        .post("/api/auth/login")
        .send({
          email: user.email,
          password: "Password123!",
        });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty("token");
      expect(response.body.user.email).toBe(user.email);
      expect(response.body.user.isEmailVerified).toBe(true);
    });

    it("debe responder con 403 si el usuario tiene credenciales válidas pero el email NO está verificado", async () => {
      const user = await seedUser({
        email: "no-verificado@cumpa.org",
        passwordHash: "Password123!",
        isEmailVerified: false,
      });

      const response = await request(app)
        .post("/api/auth/login")
        .send({
          email: user.email,
          password: "Password123!",
        });

      expect(response.status).toBe(403);
      expect(response.body.message).toMatch(/debe verificar su dirección de correo/i);
    });

    it("debe bloquear con HTTP 429 tras exactamente 3 intentos fallidos de login", async () => {
      const user = await seedUser({
        email: "victima.fuerzabruta@cumpa.org",
        passwordHash: "CorrectPassword123!",
        isEmailVerified: true,
      });

      // Intento fallido 1
      const res1 = await request(app)
        .post("/api/auth/login")
        .send({ email: user.email, password: "WrongPassword1" });
      expect(res1.status).toBe(401);

      // Intento fallido 2
      const res2 = await request(app)
        .post("/api/auth/login")
        .send({ email: user.email, password: "WrongPassword2" });
      expect(res2.status).toBe(401);

      // Intento fallido 3
      const res3 = await request(app)
        .post("/api/auth/login")
        .send({ email: user.email, password: "WrongPassword3" });
      expect(res3.status).toBe(401);

      // Intento 4: Debe disparar rate limiting (429) inmediatamente
      const res4 = await request(app)
        .post("/api/auth/login")
        .send({ email: user.email, password: "CorrectPassword123!" });
      expect(res4.status).toBe(429);
      expect(res4.body.message).toMatch(/límite de 3 intentos fallidos/i);
    });
  });

  describe("GET /api/auth/verify-email/:token", () => {
    it("debe confirmar el email y habilitar la cuenta con un token válido", async () => {
      const token = makeOneTimeToken();
      const user = await seedUser({
        email: "pendiente.verificar@cumpa.org",
        isEmailVerified: false,
        verificationToken: token,
      });

      const response = await request(app).get(`/api/auth/verify-email/${token}`);

      expect(response.status).toBe(200);
      expect(response.body.verified).toBe(true);

      const updatedUser = db.users.find((u) => u.id === user.id);
      expect(updatedUser?.isEmailVerified).toBe(true);
      expect(updatedUser?.verificationToken).toBeNull();
    });

    it("debe devolver 400 si el token de verificación no existe o ya fue usado", async () => {
      const response = await request(app).get(`/api/auth/verify-email/${makeOneTimeToken()}`);

      expect(response.status).toBe(400);
      expect(response.body.message).toMatch(/inválido o ya fue utilizado/i);
    });
  });

  describe("POST /api/auth/forgot-password y POST /api/auth/reset-password", () => {
    it("debe generar un token de reseteo para un usuario existente", async () => {
      const user = await seedUser({
        email: "olvidadizo@cumpa.org",
        isEmailVerified: true,
      });

      const response = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: user.email });

      expect(response.status).toBe(200);
      expect(response.body.message).toMatch(/recibirá las instrucciones/i);

      const updated = db.users.find((u) => u.id === user.id);
      expect(updated?.resetPasswordToken).toBeTruthy();
      expect(updated?.resetPasswordExpires).toBeInstanceOf(Date);
    });

    it("debe actualizar la contraseña y permitir login con la nueva clave", async () => {
      const resetToken = makeOneTimeToken();
      const user = await seedUser({
        email: "reseteador@cumpa.org",
        isEmailVerified: true,
        resetPasswordToken: resetToken,
        resetPasswordExpires: new Date(Date.now() + 3600000), // 1 hora a futuro
      });

      const resetRes = await request(app)
        .post("/api/auth/reset-password")
        .send({
          token: resetToken,
          newPassword: "NuevaClaveSuperSegura99!",
        });

      expect(resetRes.status).toBe(200);
      expect(resetRes.body.message).toMatch(/actualizada con éxito/i);

      // Ahora el login debe funcionar con la nueva contraseña
      const loginRes = await request(app)
        .post("/api/auth/login")
        .send({
          email: user.email,
          password: "NuevaClaveSuperSegura99!",
        });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body).toHaveProperty("token");
    });

    it("debe rechazar con 400 si el token de restablecimiento es inválido", async () => {
      const response = await request(app)
        .post("/api/auth/reset-password")
        .send({
          token: makeOneTimeToken(), // formato válido pero inexistente
          newPassword: "Password123!",
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toMatch(/inválido o ha expirado/i);
    });

    it("debe rechazar reset-password con contraseña débil (400) e impedir reutilizar un token ya consumido (400)", async () => {
      const resetToken = makeOneTimeToken();
      await seedUser({
        email: "singleuse@cumpa.org",
        isEmailVerified: true,
        resetPasswordToken: resetToken,
        resetPasswordExpires: new Date(Date.now() + 3600_000),
      });

      const weakRes = await request(app)
        .post("/api/auth/reset-password")
        .send({ token: resetToken, newPassword: "sinnumeros" });
      expect(weakRes.status).toBe(400);

      const firstOk = await request(app)
        .post("/api/auth/reset-password")
        .send({ token: resetToken, newPassword: "NuevaPassword2026" });
      expect(firstOk.status).toBe(200);

      const reuseRes = await request(app)
        .post("/api/auth/reset-password")
        .send({ token: resetToken, newPassword: "OtraPassword2026" });
      expect(reuseRes.status).toBe(400);
    });
  });

  describe("POST /api/auth/resend-verification y GET /api/auth/me", () => {
    it("debe rotar el token de verificación para una cuenta no verificada y responder 200 neutro para emails inexistentes", async () => {
      const unverified = await seedUser({
        email: "reenvio@cumpa.org",
        isEmailVerified: false,
        verificationToken: "old-token-123",
      });

      const resOk = await request(app)
        .post("/api/auth/resend-verification")
        .send({ email: unverified.email });
      expect(resOk.status).toBe(200);

      const updated = db.users.find((u) => u.id === unverified.id);
      expect(updated?.verificationToken).toBeTruthy();
      expect(updated?.verificationToken).not.toBe("old-token-123");

      const resMissing = await request(app)
        .post("/api/auth/resend-verification")
        .send({ email: "fantasma@cumpa.org" });
      expect(resMissing.status).toBe(200);
    });

    it("GET /api/auth/me debe retornar el perfil autenticado omitiendo campos sensibles", async () => {
      const user = await seedUser({
        email: "me@cumpa.org",
        passwordHash: "Password123!",
        isEmailVerified: true,
        verificationToken: "tok-v",
        resetPasswordToken: "tok-r",
      });

      const loginRes = await request(app)
        .post("/api/auth/login")
        .send({ email: user.email, password: "Password123!" });

      const meRes = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${loginRes.body.token}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.email).toBe(user.email);
      expect(meRes.body).not.toHaveProperty("passwordHash");
      expect(meRes.body).not.toHaveProperty("verificationToken");
      expect(meRes.body).not.toHaveProperty("resetPasswordToken");
    });
  });
});
