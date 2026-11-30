/**
 * Enmascara un email para los logs (ej.: "ju***@gmail.com"), evitando volcar datos personales.
 */
export function maskEmail(email: string | null | undefined): string {
  if (!email || typeof email !== "string") return "<sin-email>";
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}
