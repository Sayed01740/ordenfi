import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isDbConfigured } from "./db";

const NAMES = ["ORDENFI_DB_POSTGRES_PRISMA_URL", "ORDENFI_DB_POSTGRES_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING", "DATABASE_URL"];

beforeEach(() => NAMES.forEach((name) => vi.stubEnv(name, "")));
afterEach(() => vi.unstubAllEnvs());

it.each(NAMES.slice(0, 5))("uses %s", (name) => {
  expect(isDbConfigured()).toBe(false);
  vi.stubEnv(name, "postgresql://user:pass@localhost/db");
  expect(isDbConfigured()).toBe(true);
});

it("ignores the old DATABASE_URL", () => {
  vi.stubEnv("DATABASE_URL", "postgresql://user:pass@localhost/db");
  expect(isDbConfigured()).toBe(false);
});
