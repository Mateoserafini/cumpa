import { Router } from "express";
import contactsController from "./contacts.controller";
import {
  submitApplicationValidation,
  updateApplicationStatusValidation,
  animalApplicationsParamValidation,
} from "./contacts.validation";
import { validateRequest } from "../../middlewares/validateRequest.middleware";
import { authenticateToken } from "../../middlewares/auth.middleware";
import { applicationRateLimit } from "../../middlewares/rateLimiter.middleware";

const router = Router();

router.post(
  "/apply",
  authenticateToken,
  applicationRateLimit,
  submitApplicationValidation,
  validateRequest,
  contactsController.submitApplication
);

router.get("/my-applications", authenticateToken, contactsController.getMyApplications);

router.get("/received", authenticateToken, contactsController.getReceivedApplications);

router.get(
  "/animal/:animalId",
  authenticateToken,
  animalApplicationsParamValidation,
  validateRequest,
  contactsController.getApplicationsByAnimal
);

router.patch(
  "/:id/status",
  authenticateToken,
  updateApplicationStatusValidation,
  validateRequest,
  contactsController.updateApplicationStatus
);

export default router;
