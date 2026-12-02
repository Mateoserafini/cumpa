import { body, param } from "express-validator";
import { Role } from "@prisma/client";

/**
 * IMPORTANTE (seguridad): todos los campos que terminan en un `where` de Prisma se validan
 * con `isString()`. Sin esto, un body como {"token": {"not": ""}} pasa `notEmpty()` y Prisma
 * lo interpreta como operador de filtro (inyección de operadores).
 */

const oneTimeToken = (field: ReturnType<typeof body> | ReturnType<typeof param>, label: string) =>
  field
    .isString()
    .withMessage(`El token de ${label} es obligatorio.`)
    .bail()
    .trim()
    .isHexadecimal()
    .withMessage(`El token de ${label} es inválido.`)
    .bail()
    .isLength({ min: 64, max: 64 })
    .withMessage(`El token de ${label} es inválido.`);

const emailField = () =>
  body("email")
    .isString()
    .withMessage("Debe proporcionar un correo electrónico válido.")
    .bail()
    .trim()
    .isEmail()
    .withMessage("Debe proporcionar un correo electrónico válido.")
    // Mismas opciones por defecto que antes: los emails ya guardados se normalizaron así.
    .normalizeEmail()
    .isLength({ max: 254 })
    .withMessage("El correo electrónico es demasiado largo.");

const newPasswordField = (name: string, label: string) =>
  body(name)
    .isString()
    .withMessage(`${label} es obligatoria.`)
    .bail()
    .isLength({ min: 8, max: 128 })
    .withMessage(`${label} debe tener entre 8 y 128 caracteres.`)
    .matches(/\d/)
    .withMessage(`${label} debe contener al menos un número.`);

export const registerValidation = [
  emailField(),
  newPasswordField("password", "La contraseña"),
  body("name")
    .isString()
    .withMessage("El nombre o razón social es obligatorio.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("El nombre o razón social es obligatorio.")
    .isLength({ min: 2, max: 100 })
    .withMessage("El nombre debe tener entre 2 y 100 caracteres."),
  body("role")
    .isIn([Role.PARTICULAR, Role.VETERINARIA, Role.INSTITUCION])
    .withMessage("El rol debe ser PARTICULAR, VETERINARIA o INSTITUCION."),
  body("province")
    .isString()
    .withMessage("La provincia es obligatoria.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("La provincia es obligatoria.")
    .isLength({ max: 100 }),
  body("city")
    .isString()
    .withMessage("La localidad/ciudad es obligatoria.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("La localidad/ciudad es obligatoria.")
    .isLength({ max: 100 }),
  body("phone")
    .optional({ checkFalsy: true })
    .isString()
    .withMessage("El teléfono debe tener un formato válido.")
    .bail()
    .trim()
    .isLength({ min: 6, max: 25 })
    .withMessage("El teléfono debe tener un formato válido."),
];

export const loginValidation = [
  emailField(),
  body("password")
    .isString()
    .withMessage("La contraseña es requerida.")
    .bail()
    .notEmpty()
    .withMessage("La contraseña es requerida.")
    .isLength({ max: 128 })
    .withMessage("Credenciales inválidas."),
];

export const verifyEmailValidation = [oneTimeToken(param("token"), "verificación")];

export const forgotPasswordValidation = [emailField()];

export const resendVerificationValidation = [emailField()];

export const resetPasswordValidation = [
  oneTimeToken(body("token"), "restablecimiento"),
  newPasswordField("newPassword", "La nueva contraseña"),
];
