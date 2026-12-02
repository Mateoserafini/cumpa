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
