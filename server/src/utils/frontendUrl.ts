const DEFAULT_FRONTEND_URL = "http://localhost:5173";

export function getAllowedOrigins(rawEnv: string | undefined = process.env.FRONTEND_URL): string[] {
  const source = rawEnv && rawEnv.trim().length > 0 ? rawEnv : DEFAULT_FRONTEND_URL;

  const origins = source
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter((url) => url.length > 0);

  return origins.length > 0 ? origins : [DEFAULT_FRONTEND_URL];
}

export function getPrimaryFrontendUrl(rawEnv: string | undefined = process.env.FRONTEND_URL): string {
  const origins = getAllowedOrigins(rawEnv);
  const primary = origins.find((origin) => origin !== "*");
  return primary || DEFAULT_FRONTEND_URL;
}
