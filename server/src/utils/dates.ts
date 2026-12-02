/** Zona horaria oficial de la plataforma. Argentina no aplica horario de verano (UTC-3 fijo). */
export const AR_TIMEZONE = "America/Argentina/Buenos_Aires";
const AR_UTC_OFFSET_HOURS = -3;

/**
 * Devuelve el instante que corresponde a las 23:59:59.999 hora argentina
 * del día (en Argentina) en que cae `date`.
 */
export function endOfDayAR(date: Date): Date {
  const shifted = new Date(date.getTime() + AR_UTC_OFFSET_HOURS * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  // 23:59:59.999 en AR equivale a 02:59:59.999 UTC del día siguiente
  return new Date(Date.UTC(y, m, d, 23 - AR_UTC_OFFSET_HOURS, 59, 59, 999));
}

/** Formatea una fecha como dd/mm/aaaa en hora argentina, sin depender de la TZ del servidor. */
export function formatDateAR(date: Date): string {
  return date.toLocaleDateString("es-AR", {
    timeZone: AR_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Suma días a una fecha. */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}
