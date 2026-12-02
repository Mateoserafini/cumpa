import "./mockDb";
import { resetMockDb } from "./mockDb";
import { beforeEach } from "vitest";

beforeEach(() => {
  // Limpia todas las colecciones, incluida la tabla de rate limiting
  resetMockDb();
});
