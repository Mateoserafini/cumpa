import passport from "passport";
import { Strategy as GoogleStrategy, Profile } from "passport-google-oauth20";
import type { Request } from "express";
import prisma from "./prisma";
import { Role, User } from "@prisma/client";
import { verifyOAuthState } from "../utils/oauthState";

const ALLOWED_OAUTH_ROLES: ReadonlySet<Role> = new Set<Role>([
  Role.PARTICULAR,
  Role.INSTITUCION,
  Role.VETERINARIA,
]);

/**
 * Valida y normaliza el rol recibido por query/state en el flujo de Google OAuth.
 * Nunca permite escalar a ADMIN; ante cualquier valor inválido retorna PARTICULAR.
 */
export function parseOAuthRole(rawRole: unknown): Role {
  if (typeof rawRole !== "string") return Role.PARTICULAR;
  const normalized = rawRole.trim().toUpperCase() as Role;
  return ALLOWED_OAUTH_ROLES.has(normalized) ? normalized : Role.PARTICULAR;
}

type GoogleProfileInput = Pick<Profile, "id" | "displayName" | "emails" | "photos"> & {
  _json?: { email_verified?: boolean | string };
};

/** Google debe confirmar que el email está verificado; si no, no se puede confiar en él. */
export function isGoogleEmailVerified(profile: GoogleProfileInput): boolean {
  const fromJson = profile._json?.email_verified;
  if (fromJson !== undefined) return fromJson === true || fromJson === "true";
  const fromEmails = (profile.emails?.[0] as { verified?: boolean | string } | undefined)?.verified;
  return fromEmails === true || fromEmails === "true";
}

/**
 * Resuelve o crea el usuario a partir de un perfil de Google OAuth y el rol solicitado.
 * - Exige que Google haya verificado el email (si no, devuelve `null`).
 * - Normaliza el correo electrónico.
 * - Rechaza cuentas dadas de baja lógicamente (`deletedAt !== null`) devolviendo `null`.
 * - Nunca sobrescribe el rol de una cuenta existente ni permite escalar a ADMIN.
 * - Al vincular una cuenta local NO verificada, descarta su contraseña: quien la creó pudo
 *   no ser el dueño real del email (previene el secuestro anticipado de cuentas).
 */
export async function resolveGoogleOAuthUser(
  profile: GoogleProfileInput,
  rawState: unknown
): Promise<User | null> {
  const rawEmail = profile.emails?.[0]?.value;
  if (!rawEmail || rawEmail.trim().length === 0) {
    throw new Error("No se pudo obtener el correo de la cuenta de Google.");
  }

  if (!isGoogleEmailVerified(profile)) {
    return null;
  }

  const email = rawEmail.trim().toLowerCase();
  const [localPart, domain] = email.split("@");
  const gmailCanonicalEmail =
    localPart && (domain === "gmail.com" || domain === "googlemail.com")
      ? `${localPart.split("+")[0].replace(/\./g, "")}@gmail.com`
      : null;
  const normalizedStorageEmail = gmailCanonicalEmail ?? email;

  // Priorizar búsqueda por googleId para evitar que un alias borrado bloquee la cuenta activa
  let user = await prisma.user.findFirst({
    where: { googleId: profile.id },
  });

  if (!user) {
    const emailConditions: Array<{ email: string }> = [{ email }];
    if (gmailCanonicalEmail && gmailCanonicalEmail !== email) {
      emailConditions.push({ email: gmailCanonicalEmail });
    }
    user = await prisma.user.findFirst({
      where: { OR: emailConditions },
    });
  }

  if (user && user.deletedAt !== null) {
    // Cuenta dada de baja / suspendida: denegar acceso OAuth limpiamente
    return null;
  }

  if (!user) {
    // Crear usuario con el rol validado proveniente del parámetro state (o PARTICULAR por defecto)
    const assignedRole = parseOAuthRole(rawState);

    user = await prisma.user.create({
      data: {
        email: normalizedStorageEmail,
        name: profile.displayName || "Usuario Google",
        googleId: profile.id,
        avatarUrl: profile.photos?.[0]?.value,
        role: assignedRole,
        isEmailVerified: true,
        province: "Buenos Aires", // Default inicial editable en su perfil
        city: "CABA",
      },
    });
  } else if (!user.googleId) {
    // Si existía por email sin googleId, asociar googleId sin alterar su rol actual.
    const wasUnverified = !user.isEmailVerified;
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        googleId: profile.id,
        isEmailVerified: true,
        avatarUrl: user.avatarUrl || profile.photos?.[0]?.value,
        ...(wasUnverified
          ? {
              // La cuenta local nunca probó ser dueña del email: se invalidan sus credenciales
              passwordHash: null,
              verificationToken: null,
              verificationExpires: null,
              resetPasswordToken: null,
              resetPasswordExpires: null,
              tokenVersion: { increment: 1 },
            }
          : {}),
      },
    });
  }

  return user;
}

export function configurePassport(): void {
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const callbackUrl =
    process.env.GOOGLE_CALLBACK_URL || "http://localhost:3000/api/auth/google/callback";

  if (
    googleClientId &&
    googleClientSecret &&
    !googleClientId.includes("tu_google") &&
    googleClientId.trim().length > 0
  ) {
    console.log(`🔑 [Passport] Google OAuth activo. Callback URL registrado: ${callbackUrl}`);

    passport.use(
      new GoogleStrategy(
        {
          clientID: googleClientId,
          clientSecret: googleClientSecret,
          callbackURL: callbackUrl,
          proxy: true, // Respeta encabezados X-Forwarded-Proto en Render/Cloudflare para https
          passReqToCallback: true,
        },
        async (req: Request, _accessToken, _refreshToken, profile, done) => {
          try {
            // El state debe venir firmado por este servidor y sin vencer (anti CSRF / manipulación)
            const statePayload = verifyOAuthState(req.query?.state);
            if (!statePayload) {
              return done(null, false);
            }
            (req as Request & { oauthNonce?: string }).oauthNonce = statePayload.nonce;

            const user = await resolveGoogleOAuthUser(profile, statePayload.role);
            if (!user) {
              return done(null, false);
            }
            return done(null, user);
          } catch (error) {
            return done(error as Error, undefined);
          }
        }
      )
    );
  } else {
    console.warn(
      "⚠️ [Passport] Google OAuth no configurado. Las rutas de Google OAuth responderán con aviso en desarrollo."
    );
  }
}

export default passport;
