import { Router } from "express";
import adminController from "./admin.controller";
import {
  verifyInstitutionValidation,
  createReportValidation,
  resolveReportValidation,
  getReportsValidation,
} from "./admin.validation";
import { validateRequest } from "../../middlewares/validateRequest.middleware";
import { authenticateToken } from "../../middlewares/auth.middleware";
import { requireRoles } from "../../middlewares/roles.middleware";
import { userActionRateLimit } from "../../middlewares/rateLimiter.middleware";
import { Role } from "@prisma/client";

const router = Router();
const createReportRateLimit = userActionRateLimit("admin-report", 20);

router.post(
  "/reports",
  authenticateToken,
  createReportRateLimit,
  createReportValidation,
  validateRequest,
  adminController.createReport
);

router.use(authenticateToken, requireRoles(Role.ADMIN));

router.get("/institutions/pending", adminController.getPendingInstitutions);
router.patch(
  "/institutions/:id/verify",
  verifyInstitutionValidation,
  validateRequest,
  adminController.verifyInstitution
);

router.get("/reports", getReportsValidation, validateRequest, adminController.getReports);
router.patch(
  "/reports/:id/resolve",
  resolveReportValidation,
  validateRequest,
  adminController.resolveReport
);

router.get("/stats", adminController.getAdminStats);

export default router;
