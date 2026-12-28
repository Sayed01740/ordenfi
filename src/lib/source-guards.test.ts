import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** These were once forced by a script that rewrote the source on every build. */
describe("source the build must not rewrite", () => {
  it("keeps the unsupported capabilities block out of the wallet adapter", () => {
    expect(readFileSync("src/sdk/wallet-adapter.ts", "utf8")).not.toMatch(/supportedChains:\s*\[/);
  });

  it("no build script writes to src", () => {
    const build = JSON.parse(readFileSync("package.json", "utf8")).scripts.build as string;
    const scripts = readdirSync("scripts").filter((name) => build.includes(name));
    expect(scripts.length).toBeGreaterThan(0);
    for (const name of scripts) expect(readFileSync(`scripts/${name}`, "utf8")).not.toMatch(/["'`]src\//);
  });
});
