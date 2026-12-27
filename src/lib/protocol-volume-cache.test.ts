import { describe, expect, it } from "vitest";
import type { ProtocolVolumeSummary } from "./protocol-volume";
import { isFresherSummary } from "./protocol-volume-cache";

const make = (o: Partial<ProtocolVolumeSummary>) =>
  ({ lastScannedBlock: 100, totalUsdc: 10, updatedAt: "2026-12-27T00:00:10.000Z", ...o }) as ProtocolVolumeSummary;

describe("isFresherSummary", () => {
  it("rejects an older block and accepts a newer one, even with a lower total", () => {
    expect(isFresherSummary(make({ lastScannedBlock: 99 }), make({}))).toBe(false);
    expect(isFresherSummary(make({ lastScannedBlock: 101, totalUsdc: 5 }), make({}))).toBe(true);
  });
  it("accepts a newer reading of the same block", () => {
    expect(isFresherSummary(make({ updatedAt: "2026-12-27T00:00:11.000Z" }), make({}))).toBe(true);
    expect(isFresherSummary(make({ updatedAt: "2026-12-27T00:00:09.000Z" }), make({}))).toBe(false);
  });
  it("holds a complete total briefly before accepting a partial one", () => {
    const next = { lastScannedBlock: 101, partial: true };
    expect(isFresherSummary(make({ ...next, updatedAt: "2026-12-27T00:00:20.000Z" }), make({}))).toBe(false);
    expect(isFresherSummary(make({ ...next, updatedAt: "2026-12-27T00:01:20.000Z" }), make({}))).toBe(true);
  });
});
