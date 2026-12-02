/**
 * Decide si el seed de datos de prueba puede ejecutarse.
 *
 * El seed BORRA y recrea usuarios de prueba (incluido un ADMIN). Nunca debe correr contra
 * producción por accidente (por ejemplo, `prisma migrate reset` con el .env de producción).
 * Se bloquea si NODE_ENV=production o si la base es un host remoto conocido (Neon, Vercel,
 * Supabase, Railway, Render), salvo que se fuerce explícitamente con ALLOW_SEED=1.
 */
export function getSeedBlockReason(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.ALLOW_SEED === "1") return null;

  if (env.NODE_ENV === "production") {
    return "NODE_ENV=production";
  }

  const url = env.DATABASE_URL || "";
  if (/neon\.tech|vercel-storage|supabase\.co|railway\.app|render\.com|rds\.amazonaws\.com/i.test(url)) {
    return "DATABASE_URL apunta a una base remota";
  }

  return null;
}

export function assertSeedAllowed(env: NodeJS.ProcessEnv = process.env): void {
  const reason = getSeedBlockReason(env);
  if (reason) {
    throw new Error(
      `Seed bloqueado (${reason}). Si realmente querés poblar esta base, ejecutá con ALLOW_SEED=1.`
    );
  }
}
