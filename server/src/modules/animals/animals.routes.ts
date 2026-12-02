import { Router } from "express";
import animalsController from "./animals.controller";
import {
  getAnimalsValidation,
  createAnimalValidation,
  updateAnimalValidation,
  updateAnimalStatusValidation,
  animalIdParamValidation,
} from "./animals.validation";
import { validateRequest } from "../../middlewares/validateRequest.middleware";
import { authenticateToken, optionalAuthenticate } from "../../middlewares/auth.middleware";
import { requireVerifiedPublisher } from "../../middlewares/roles.middleware";
import { uploadImages, verifyFileSignatures, MAX_ANIMAL_IMAGES } from "../../config/cloudinary.config";
import { userActionRateLimit } from "../../middlewares/rateLimiter.middleware";

const router = Router();
const createAnimalRateLimit = userActionRateLimit("animal-create", 20);

router.get("/", getAnimalsValidation, validateRequest, animalsController.getAnimals);

router.get("/my-publications", authenticateToken, animalsController.getMyPublications);

router.get(
  "/:id",
  optionalAuthenticate,
  animalIdParamValidation,
  validateRequest,
  animalsController.getAnimalById
);

router.post(
  "/",
  authenticateToken,
  requireVerifiedPublisher,
  createAnimalRateLimit,
  uploadImages.array("images", MAX_ANIMAL_IMAGES),
  verifyFileSignatures("image"),
  createAnimalValidation,
  validateRequest,
  animalsController.createAnimal
);

router.put(
  "/:id",
  authenticateToken,
  updateAnimalValidation,
  validateRequest,
  animalsController.updateAnimal
);

router.patch(
  "/:id/status",
  authenticateToken,
  updateAnimalStatusValidation,
  validateRequest,
  animalsController.updateStatus
);

router.delete(
  "/:id",
  authenticateToken,
  animalIdParamValidation,
  validateRequest,
  animalsController.deleteAnimal
);

export default router;
