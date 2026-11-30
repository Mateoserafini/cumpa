import "dotenv/config";
import path from "node:path";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  migrations: {
    path: path.join("prisma", "migrations"),
    // El seed tiene guarda de entorno: nunca corre contra producción sin ALLOW_SEED=1.
    seed: "tsx prisma/seed.ts",
  },
});
