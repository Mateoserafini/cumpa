import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../../config/prisma";
import { HttpError } from "../../middlewares/errorHandler.middleware";
import emailService from "../notifications/email.service";
import { getJwtSecret, JWT_ALGORITHM } from "../../config/jwt";
import { loginRateLimiter, LOGIN_BLOCKED_MESSAGE } from "../../middlewares/rateLimiter.middleware";
import { Role, User } from "@prisma/client";
import { JwtUserPayload } from "../../types";
import { generateOneTimeToken, hashToken, isOneTimeTokenFormat } from "../../utils/tokens";
import { maskEmail } from "../../utils/logging";

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  role: Role;
  province: string;
  city: string;
  phone?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

/** Vigencia del enlace de verificación de cuenta. */
export const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
/** Vigencia del enlace de restablecimiento de contraseña. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/**
 * Hash bcrypt de una contraseña aleatoria: se compara contra él cuando el usuario no existe,
 * para que la respuesta tarde lo mismo y no revele qué emails están registrados.
 */
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("cumpa-dummy-password-for-timing-1", 10);

export class AuthService {
  /**
   * Genera un token JWT para un usuario (incluye la versión de sesión para poder revocarlo).
   */
  public generateToken(user: Pick<User, "id" | "email" | "role"> & { tokenVersion?: number }): string {
    const secret = getJwtSecret();
    const expiresIn = (process.env.JWT_EXPIRES_IN || "7d") as jwt.SignOptions["expiresIn"];

    const payload: JwtUserPayload = {
      id: user.id,
      email: user.email,
      role: user.role,
      tv: user.tokenVersion ?? 0,
    };

    return jwt.sign(payload, secret, { expiresIn, algorithm: JWT_ALGORITHM });
  }

  /**
   * Registro de un nuevo usuario
   */
  async register(data: RegisterInput): Promise<{ message: string; userId: string }> {
    const existingUser = await prisma.user.findFirst({
      where: {
        email: data.email,
        deletedAt: null,
      },
    });

    if (existingUser) {
      throw new HttpError(409, "Ya existe una cuenta registrada con este correo electrónico.");
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(data.password, salt);
    const verificationToken = generateOneTimeToken();

    const newUser = await prisma.user.create({
      data: {
        email: data.email,
        passwordHash,
        name: data.name,
        role: data.role,
        province: data.province,
        city: data.city,
        phone: data.phone,
        verificationToken: hashToken(verificationToken),
        verificationExpires: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
        isEmailVerified: false,
      },
    });

    // Despacho de email de verificación (await para asegurar entrega en entornos Serverless como Vercel)
    try {
      const emailRes = await emailService.sendVerificationEmail(
        newUser.email,
        newUser.name,
        verificationToken
      );
      if (!emailRes.success) {
        console.error(
          `❌ [AuthService] Falló el despacho de correo de verificación a ${maskEmail(newUser.email)}:`,
          emailRes.error
        );
      }
    } catch (err) {
      console.error("❌ [AuthService] Error inesperado despachando email de verificación:", err);
    }

    return {
      message: "Usuario registrado con éxito. Revise su casilla de correo para verificar su cuenta.",
      userId: newUser.id,
    };
  }

  /**
   * Inicio de sesión tradicional con credenciales
   */
  async login(
    data: LoginInput,
    clientIp: string = "127.0.0.1"
  ): Promise<{
    token: string;
    user: {
      id: string;
      email: string;
      name: string;
      role: Role;
      isEmailVerified: boolean;
      avatarUrl: string | null;
    };
  }> {
    if (typeof data.email !== "string" || typeof data.password !== "string") {
      throw new HttpError(400, "Credenciales inválidas. Verifique su email y contraseña.");
    }

    // 1. Verificar si la IP/email superó los intentos fallidos permitidos
    if (await loginRateLimiter.isBlocked(clientIp, data.email)) {
      throw new HttpError(429, LOGIN_BLOCKED_MESSAGE);
    }

    const user = await prisma.user.findFirst({
      where: {
        email: data.email,
        deletedAt: null,
      },
    });

    // Se compara siempre contra un hash (real o ficticio) para no filtrar por tiempo de respuesta
    const isMatch = await bcrypt.compare(data.password, user?.passwordHash || DUMMY_PASSWORD_HASH);

    if (!user || !user.passwordHash || !isMatch) {
      await loginRateLimiter.recordFailure(clientIp, data.email);
      throw new HttpError(401, "Credenciales inválidas. Verifique su email y contraseña.");
    }

    // 2. Exigir correo verificado para cuentas registradas por flujo tradicional (no Google)
    if (!user.isEmailVerified) {
      throw new HttpError(
        403,
        "Debe verificar su dirección de correo electrónico antes de iniciar sesión. Revise su casilla de correo o solicite un nuevo enlace de confirmación.",
        { code: "EMAIL_NOT_VERIFIED" }
      );
    }

    // 3. Autenticación exitosa: resetear contador de fallos
    await loginRateLimiter.reset(clientIp, data.email);

    const token = this.generateToken(user);

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        avatarUrl: user.avatarUrl,
      },
    };
  }

  /**
   * Verificación de correo electrónico con token
   */
  async verifyEmail(token: string): Promise<{ message: string; verified: boolean }> {
    if (!isOneTimeTokenFormat(token)) {
      throw new HttpError(400, "El token de verificación es inválido o ya fue utilizado.");
    }

    const user = await prisma.user.findFirst({
      where: {
        verificationToken: hashToken(token),
        deletedAt: null,
      },
    });

    if (!user) {
      throw new HttpError(400, "El token de verificación es inválido o ya fue utilizado.");
    }

    if (!user.verificationExpires || user.verificationExpires.getTime() < Date.now()) {
      throw new HttpError(
        400,
        "El enlace de verificación expiró. Solicite uno nuevo desde la pantalla de inicio de sesión."
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        isEmailVerified: true,
        verificationToken: null,
        verificationExpires: null,
      },
    });

    return {
      message: "Su dirección de correo electrónico ha sido verificada exitosamente. Ya puede iniciar sesión en la aplicación.",
      verified: true,
    };
  }

  /**
   * Solicitud de restablecimiento de contraseña
   */
  async forgotPassword(email: string): Promise<{ message: string }> {
    const user =
      typeof email === "string"
        ? await prisma.user.findFirst({
            where: {
              email,
              deletedAt: null,
            },
          })
        : null;

    if (user) {
      const resetToken = generateOneTimeToken();

      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetPasswordToken: hashToken(resetToken),
          resetPasswordExpires: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        },
      });

      try {
        await emailService.sendPasswordResetEmail(user.email, user.name, resetToken);
      } catch (err) {
        console.error("Error al enviar email de restablecimiento:", err);
      }
    }

    // Respuesta neutra por seguridad (anti-enumeración de usuarios)
    return {
      message: "Si la dirección de correo coincide con una cuenta activa, recibirá las instrucciones para restablecer su clave.",
    };
  }

  /**
   * Aplicación del nuevo password con token
   */
  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    // Defensa en profundidad: aunque la validación ya lo exige, nunca pasar a Prisma algo que no sea un token.
    if (!isOneTimeTokenFormat(token) || typeof newPassword !== "string") {
      throw new HttpError(400, "El token de restablecimiento es inválido o ha expirado.");
    }

    const user = await prisma.user.findFirst({
      where: {
        resetPasswordToken: hashToken(token),
        resetPasswordExpires: { gt: new Date() },
        deletedAt: null,
      },
    });

    if (!user) {
      throw new HttpError(400, "El token de restablecimiento es inválido o ha expirado.");
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetPasswordToken: null,
        resetPasswordExpires: null,
        // Cierra todas las sesiones abiertas (JWT emitidos antes del cambio)
        tokenVersion: { increment: 1 },
      },
    });

    // Despacho de correo de confirmación de clave actualizada (await para entornos Serverless)
    try {
      await emailService.sendPasswordChangedNotice(user.email, user.name);
    } catch (err) {
      console.error("Error al enviar confirmación de cambio de contraseña:", err);
    }

    // Resetear bloqueo de rate limiter para este correo
    await loginRateLimiter.reset(undefined, user.email);

    return {
      message: "Su contraseña ha sido actualizada con éxito. Ya puede iniciar sesión con sus nuevas credenciales.",
    };
  }

  /**
   * Reenvío de correo de activación de cuenta
   */
  async resendVerificationEmail(email: string): Promise<{ message: string }> {
    const user =
      typeof email === "string"
        ? await prisma.user.findFirst({
            where: {
              email,
              deletedAt: null,
            },
          })
        : null;

    if (user && !user.isEmailVerified) {
      const verificationToken = generateOneTimeToken();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          verificationToken: hashToken(verificationToken),
          verificationExpires: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
        },
      });

      try {
        const res = await emailService.sendVerificationEmail(
          user.email,
          user.name,
          verificationToken
        );
        if (!res.success) {
          console.error(
            `❌ [AuthService] Falló el reenvío de correo de verificación a ${maskEmail(user.email)}:`,
            res.error
          );
        }
      } catch (err) {
        console.error("❌ [AuthService] Error inesperado reenviando email de verificación:", err);
      }
    }

    return {
      message: "Si la dirección coincide con una cuenta pendiente de verificación, se ha enviado un nuevo enlace de activación a su casilla.",
    };
  }

  /**
   * Obtener perfil actual del usuario autenticado
   */
  async getMe(userId: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        institutionalProfile: true,
      },
    });

    if (!user) {
      throw new HttpError(404, "Usuario no encontrado.");
    }

    const {
      passwordHash: _passwordHash,
      verificationToken: _verificationToken,
      verificationExpires: _verificationExpires,
      resetPasswordToken: _resetPasswordToken,
      resetPasswordExpires: _resetPasswordExpires,
      tokenVersion: _tokenVersion,
      googleId: _googleId,
      ...safeUser
    } = user as typeof user & { verificationExpires?: Date | null; tokenVersion?: number };
    return safeUser;
  }
}

export const authService = new AuthService();
export default authService;
