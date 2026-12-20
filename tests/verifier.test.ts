import { describe, expect, it } from "vitest";
import { verify, verifyWithRetries } from "../src/agents/verifier.js";
import type { FixPlan } from "../src/agents/planner.js";

const plan: FixPlan = {
  issueKey: "AY1",
  rule: "typescript:S1481",
  file: "src/fines.ts",
  approach: "Remove the unused variable.",
  acceptance: ["tests pass", "issue closed", "quality gate not worse"]
};

const okDeps = {
  repoDir: "repo",
  runTest: async () => ({ ok: true, output: "all green" }),
  gate: async () => "OK" as const
};

describe("verify", () => {
  it("passes when tests are green and the gate is OK", async () => {
    const r = await verify(plan, okDeps);
    expect(r.passed).toBe(true);
    expect(r.findings).toEqual([]);
  });
  it("fails when tests fail", async () => {
    const r = await verify(plan, { ...okDeps, runTest: async () => ({ ok: false, output: "1 failing" }) });
    expect(r.passed).toBe(false);
    expect(r.findings.join(" ")).toContain("tests");
  });
  it("fails when the quality gate is red", async () => {
    const r = await verify(plan, { ...okDeps, gate: async () => "ERROR" as const });
    expect(r.passed).toBe(false);
  });
  it("fails closed when the gate is unknown", async () => {
    const r = await verify(plan, { ...okDeps, gate: async () => "NONE" as const });
    expect(r.passed).toBe(false);
  });
});

describe("verifyWithRetries", () => {
  const solved = async () => ({
    branch: "night/ay1",
    committed: true,
    tirion: { ok: true, exitCode: 0, stdout: "", stderr: "" }
  });

  it("retries once and reports fixed", async () => {
    let verifies = 0;
    const r = await verifyWithRetries(plan, {
      solve: solved,
      verify: async () => {
        verifies += 1;
        return verifies === 1 ? { passed: false, findings: ["tests fail"] } : { passed: true, findings: [] };
      },
      maxAttempts: 2
    });
    expect(r).toEqual({ status: "fixed", attempts: 2, findings: [] });
  });

  it("parks as needs-you after the budget is spent", async () => {
    const r = await verifyWithRetries(plan, {
      solve: solved,
      verify: async () => ({ passed: false, findings: ["gate is NONE"] }),
      maxAttempts: 2
    });
    expect(r.status).toBe("needs-you");
    expect(r.attempts).toBe(2);
    expect(r.findings).toContain("gate is NONE");
  });

  it("does not declare success when the solver never committed", async () => {
    const r = await verifyWithRetries(plan, {
      solve: async () => ({
        branch: "night/ay1",
        committed: false,
        tirion: { ok: false, exitCode: 1, stdout: "", stderr: "boom" }
      }),
      verify: async () => ({ passed: true, findings: [] }),
      maxAttempts: 2
    });
    expect(r.status).toBe("needs-you");
  });
});
