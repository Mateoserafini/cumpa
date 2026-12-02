import express from "express";
import cors from "cors";
import helmet from "helmet";
import passport from "passport";
import { configurePassport } from "./config/passport.config";
import { getJwtSecret } from "./config/jwt";
import { errorHandler } from "./middlewares/errorHandler.middleware";
import { getAllowedOrigins } from "./utils/frontendUrl";
import { HttpError } from "./middlewares/errorHandler.middleware";

import authRoutes from "./modules/auth/auth.routes";
import usersRoutes from "./modules/users/users.routes";
import animalsRoutes from "./modules/animals/animals.routes";
import contactsRoutes from "./modules/contacts/contacts.routes";
import followupsRoutes from "./modules/followups/followups.routes";
import adminRoutes from "./modules/admin/admin.routes";
import cronRoutes from "./modules/cron/cron.routes";

const app = express();

app.set("trust proxy", 1);

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const allowedOrigins = getAllowedOrigins();
      const cleanOrigin = origin.replace(/\/+$/, "");
      const wildcardAllowed = allowedOrigins.includes("*") && process.env.NODE_ENV !== "production";
      if (
        allowedOrigins.includes(cleanOrigin) ||
        wildcardAllowed ||
        (process.env.NODE_ENV !== "production" &&
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(cleanOrigin))
      ) {
        return callback(null, true);
      }
      return callback(new HttpError(403, "Origen no permitido por la política CORS."));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));

export function validateProductionEnv(): void {
  if (process.env.NODE_ENV !== "production") return;

  getJwtSecret();

  if (!process.env.FRONTEND_URL || process.env.FRONTEND_URL.trim().length === 0) {
    throw new Error("FRONTEND_URL debe estar configurada en producción.");
  }

  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const googleEnabled = Boolean(
    googleClientId &&
      googleClientSecret &&
      !googleClientId.includes("tu_google") &&
      googleClientId.trim().length > 0 &&
      googleClientSecret.trim().length > 0
  );
  if (googleEnabled && (!process.env.GOOGLE_CALLBACK_URL || process.env.GOOGLE_CALLBACK_URL.trim().length === 0)) {
    throw new Error(
      "GOOGLE_CALLBACK_URL debe estar configurada en producción cuando Google OAuth está habilitado."
    );
  }
}

validateProductionEnv();
configurePassport();
app.use(passport.initialize());

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    service: "Cumpa API",
  });
});

app.use("/api/auth", authRoutes);
app.use("/auth", authRoutes);

app.use("/api/users", usersRoutes);
app.use("/users", usersRoutes);

app.use("/api/animals", animalsRoutes);
app.use("/animals", animalsRoutes);

app.use("/api/contacts", contactsRoutes);
app.use("/contacts", contactsRoutes);

app.use("/api/followups", followupsRoutes);
app.use("/followups", followupsRoutes);

app.use("/api/admin", adminRoutes);
app.use("/admin", adminRoutes);

app.use("/api/cron", cronRoutes);
app.use("/cron", cronRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: "Ruta no encontrada en la API." });
});

app.use(errorHandler);

export default app;
