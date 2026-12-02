import { body } from "express-validator";
import { isCuitValid } from "../../utils/cuitValidator";

export const updateProfileValidation = [
  body("name")
    .optional()
    .isString()
    .withMessage("El nombre debe ser texto.")
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage("El nombre debe tener entre 2 y 100 caracteres."),
  body("phone")
    .optional({ checkFalsy: true })
    .isString()
    .withMessage("El número de teléfono debe tener un formato válido.")
    .bail()
    .trim()
    .isLength({ min: 6, max: 25 })
    .withMessage("El número de teléfono debe tener un formato válido."),
  body("province")
    .optional()
    .isString()
    .withMessage("La provincia debe ser texto.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("La provincia no puede estar vacía."),
  body("city")
    .optional()
    .isString()
    .withMessage("La ciudad debe ser texto.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("La ciudad no puede estar vacía."),
  body("address")
    .optional({ checkFalsy: true })
    .isString()
    .withMessage("La dirección debe ser texto.")
    .bail()
    .trim()
    .isLength({ max: 200 })
    .withMessage("La dirección no puede superar los 200 caracteres."),
  body("avatarUrl")
    .optional({ checkFalsy: true })
    .isString()
    .withMessage("La URL del avatar debe ser texto.")
    .bail()
    .trim()
    .isURL({ protocols: ["https"], require_protocol: true })
    .withMessage("El avatar debe ser una URL segura (https).")
    .isLength({ max: 500 })
    .withMessage("La URL del avatar es demasiado larga."),
];

export const institutionalVerificationValidation = [
  body("legalName")
    .isString()
    .withMessage("La razón social o nombre legal es obligatorio.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("La razón social o nombre legal es obligatorio.")
    .isLength({ min: 2, max: 150 })
    .withMessage("La razón social debe tener entre 2 y 150 caracteres."),
  body("cuit")
    .isString()
    .withMessage("El CUIT es obligatorio.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("El CUIT es obligatorio.")
    .custom((cuit) => {
      if (!isCuitValid(cuit)) {
        throw new Error("El CUIT ingresado no es válido según el algoritmo oficial de AFIP (Módulo 11).");
      }
      return true;
    }),
  body("websiteUrl")
    .optional({ checkFalsy: true })
    .isString()
    .bail()
    .trim()
    .isURL({ protocols: ["https"], require_protocol: true })
    .withMessage("El sitio web debe ser una URL segura que comience con https://.")
    .isLength({ max: 300 }),
  body("instagramUrl")
    .optional({ checkFalsy: true })
    .isString()
    .bail()
    .trim()
    .isLength({ max: 150 })
    .withMessage("El usuario o enlace de Instagram no es válido."),
];
