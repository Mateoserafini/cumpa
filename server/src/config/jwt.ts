/** Valor de ejemplo publicado en .env.example: nunca debe usarse en producción. */
export const EXAMPLE_JWT_SECRET = "cumpa_jwt_secret_dev_key_change_in_production";
export const MIN_PRODUCTION_SECRET_LENGTH = 32;
export const JWT_ALGORITHM = "HS256" as const;

/**
 * Devuelve el secreto JWT. En producción exige un secreto robusto (>= 32 caracteres
 * y distinto del valor de ejemplo) para evitar la falsificación de tokens.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET no está configurada en el entorno.");
  }

  if (process.env.NODE_ENV === "production") {
    if (secret === EXAMPLE_JWT_SECRET || secret.length < MIN_PRODUCTION_SECRET_LENGTH) {
      throw new Error(
        `JWT_SECRET es débil o es el valor de ejemplo. En producción debe tener al menos ${MIN_PRODUCTION_SECRET_LENGTH} caracteres aleatorios.`
      );
    }
  }

  return secret;
}
