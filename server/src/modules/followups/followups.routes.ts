import { Router } from "express";
import followUpsController from "./followups.controller";
import {
  getFollowUpByIdValidation,
  submitReportValidation,
  reviewReportValidation,
} from "./followups.validation";
import { validateRequest } from "../../middlewares/validateRequest.middleware";
import { authenticateToken } from "../../middlewares/auth.middleware";
import { uploadImages, verifyFileSignatures } from "../../config/cloudinary.config";

const router = Router();

router.get("/as-adopter", authenticateToken, followUpsController.getAsAdopter);

router.get("/as-guardian", authenticateToken, followUpsController.getAsGuardian);

router.get(
  "/:id",
  authenticateToken,
  getFollowUpByIdValidation,
  validateRequest,
  followUpsController.getFollowUpById
);

router.post(
  "/:followUpId/report/:monthNumber",
  authenticateToken,
  uploadImages.single("image"),
  verifyFileSignatures("image"),
  submitReportValidation,
  validateRequest,
  followUpsController.submitMonthlyReport
);

router.patch(
  "/report/:reportId/review",
  authenticateToken,
  reviewReportValidation,
  validateRequest,
  followUpsController.reviewReport
);

export default router;
