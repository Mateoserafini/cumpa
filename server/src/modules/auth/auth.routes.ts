import { Router } from "express";
import passport from "passport";
import authController from "./auth.controller";
import {
  registerValidation,
  loginValidation,
  verifyEmailValidation,
  resendVerificationValidation,
  forgotPasswordValidation,
  resetPasswordValidation,
} from "./auth.validation";
import { validateRequest } from "../../middlewares/validateRequest.middleware";
import { authenticateToken } from "../../middlewares/auth.middleware";
import {
  loginRateLimiterMiddleware,
  registerRateLimit,
  emailActionRateLimit,
  emailTargetRateLimit,
} from "../../middlewares/rateLimiter.middleware";
import { getPrimaryFrontendUrl } from "../../utils/frontendUrl";
import { parseOAuthRole } from "../../config/passport.config";
import { createOAuthState, isValidOAuthNonce } from "../../utils/oauthState";

const router = Router();

// Registro e inicio de sesión tradicional (rate limiting persistente compartido entre instancias)
router.post("/register", registerRateLimit, registerValidation, validateRequest, authController.register);
router.post("/login", loginRateLimiterMiddleware, loginValidation, validateRequest, authController.login);

// Verificación de email y reseteo de password
router.get("/verify-email/:token", verifyEmailValidation, validateRequest, authController.verifyEmail);
router.post(
  "/resend-verification",
  emailActionRateLimit("resend-verification"),
  resendVerificationValidation,
  validateRequest,
  emailTargetRateLimit("resend-verification"),
  authController.resendVerification
);
router.post(
  "/forgot-password",
  emailActionRateLimit("forgot-password"),
  forgotPasswordValidation,
  validateRequest,
  emailTargetRateLimit("forgot-password"),
  authController.forgotPassword
);
router.post(
  "/reset-password",
  emailActionRateLimit("reset-password"),
  resetPasswordValidation,
  validateRequest,
  authController.resetPassword
);

// Sesión actual
router.get("/me", authenticateToken, authController.getMe);

// Google OAuth 2.0
function isGoogleConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    !process.env.GOOGLE_CLIENT_ID.includes("tu_google") &&
    process.env.GOOGLE_CLIENT_ID.trim().length > 0
  );
}

router.get("/google", (req, res, next) => {
  if (!isGoogleConfigured()) {
    res.status(501).json({
      message: "Google OAuth no se encuentra configurado en este entorno.",
    });
    return;
  }
  // El navegador genera un nonce, lo guarda en sessionStorage y lo envía aquí.
  // Viaja firmado dentro del `state` y vuelve al frontend, que lo compara (anti login-CSRF).
  const nonce = req.query.nonce;
  if (!isValidOAuthNonce(nonce)) {
    res.redirect(`${getPrimaryFrontendUrl()}/login?error=oauth_failed`);
    return;
  }
  const requestedRole = parseOAuthRole(req.query.role);
  passport.authenticate("google", {
    scope: ["profile", "email"],
    session: false,
    state: createOAuthState(requestedRole, nonce),
  })(req, res, next);
});

router.get(
  "/google/callback",
  (req, res, next) => {
    if (!isGoogleConfigured()) {
      res.status(501).json({
        message: "Google OAuth no se encuentra configurado en este entorno.",
      });
      return;
    }
    const failureRedirectUrl = `${getPrimaryFrontendUrl()}/login?error=oauth_failed`;
    passport.authenticate("google", { session: false, failureRedirect: failureRedirectUrl })(
      req,
      res,
      next
    );
  },
  authController.googleCallback
);

export default router;
