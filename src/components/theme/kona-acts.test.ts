import { describe, expect, it } from "vitest";
import { poseAt, type KonaAct, type KonaPose } from "./kona-acts";

describe.each<KonaAct>(["wave", "wink", "happy", "hide"])("Kona's %s", (act) => {
  const poses: KonaPose[] = [];
  for (let t = 0; t < 10; t += 1 / 120) { const pose = poseAt(act, t); if (!pose) break; poses.push(pose); }

  it("starts and ends at rest, and stays inside its sheet", () => {
    expect(poses.length).toBeLessThan(120 * 6);
    expect(poses[0]).toEqual({ frame: 0, lift: 0 });
    expect(Math.round(poses.at(-1)!.frame)).toBe(0);
    expect(poses.at(-1)!.lift).toBeCloseTo(0, 1);
    for (const { frame } of poses) { expect(frame).toBeGreaterThanOrEqual(0); expect(frame).toBeLessThanOrEqual(39); }
  });

  it("never jumps", () => {
    poses.slice(1).forEach((pose, index) => {
      const step = Math.abs(pose.frame - poses[index].frame);
      expect(Math.min(step, Math.abs(28 - step))).toBeLessThan(1);
      expect(Math.abs(pose.lift - poses[index].lift)).toBeLessThan(0.04);
    });
  });
});
