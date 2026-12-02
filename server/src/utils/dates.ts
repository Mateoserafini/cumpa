export const AR_TIMEZONE = "America/Argentina/Buenos_Aires";
const AR_UTC_OFFSET_HOURS = -3;

export function endOfDayAR(date: Date): Date {
  const shifted = new Date(date.getTime() + AR_UTC_OFFSET_HOURS * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  return new Date(Date.UTC(y, m, d, 23 - AR_UTC_OFFSET_HOURS, 59, 59, 999));
}

export function formatDateAR(date: Date): string {
  return date.toLocaleDateString("es-AR", {
    timeZone: AR_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}
