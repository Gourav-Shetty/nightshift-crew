import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runTirion } from "../src/tirion.js";

const fixture = fileURLToPath(new URL("./fixtures/fake-tirion.mjs", import.meta.url));
const command = [process.execPath, fixture];

describe("runTirion", () => {
  it("returns ok with stdout for a successful run", async () => {
    const r = await runTirion({ cwd: process.cwd(), prompt: "hello crew", timeoutSec: 10, command });
    expect(r.ok).toBe(true);
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("hello crew");
  });

  it("uses the requested permission mode", async () => {
    const r = await runTirion({ cwd: process.cwd(), prompt: "hello", timeoutSec: 10, command, permissionMode: "allow-and-record" });
    expect(r.stdout).toContain("--prompt-permission-mode allow-and-record");
  });

  it("reports a non-zero exit as not ok", async () => {
    const r = await runTirion({ cwd: process.cwd(), prompt: "please fail", timeoutSec: 10, command });
    expect(r.ok).toBe(false);
    expect(r.exitCode).toBe(3);
  });

  it("kills a hanging run at the timeout", async () => {
    const started = Date.now();
    const r = await runTirion({ cwd: process.cwd(), prompt: "please hang", timeoutSec: 1, command });
    expect(r.ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(4500);
  });
});
