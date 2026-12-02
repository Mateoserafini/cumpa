import "./mockDb";
import { resetMockDb } from "./mockDb";
import { beforeEach } from "vitest";

beforeEach(() => {
  resetMockDb();
});
