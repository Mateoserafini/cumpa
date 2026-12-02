import { Router } from "express";
import usersController from "./users.controller";
import {
  updateProfileValidation,
  institutionalVerificationValidation,
} from "./users.validation";
import { validateRequest } from "../../middlewares/validateRequest.middleware";
import { authenticateToken } from "../../middlewares/auth.middleware";
import { requireRoles } from "../../middlewares/roles.middleware";
import { uploadDocument, verifyFileSignatures } from "../../config/cloudinary.config";
import { userActionRateLimit } from "../../middlewares/rateLimiter.middleware";
import { Role } from "@prisma/client";

const router = Router();
const institutionalVerificationRateLimit = userActionRateLimit("institutional-verification", 20);

router.get("/profile", authenticateToken, usersController.getProfile);
router.put(
  "/profile",
  authenticateToken,
  updateProfileValidation,
  validateRequest,
  usersController.updateProfile
);

router.post(
  "/institutional-verification",
  authenticateToken,
  requireRoles(Role.INSTITUCION, Role.VETERINARIA),
  institutionalVerificationRateLimit,
  uploadDocument.single("documentFile"),
  verifyFileSignatures("document"),
  institutionalVerificationValidation,
  validateRequest,
  usersController.submitInstitutionalVerification
);

router.get(
  "/institutional-status",
  authenticateToken,
  requireRoles(Role.INSTITUCION, Role.VETERINARIA),
  usersController.getInstitutionalStatus
);

export default router;
