import { describe, expect, it } from "vitest";
import { solve } from "../src/agents/solver.js";
import type { FixPlan } from "../src/agents/planner.js";
import type { RunCmd } from "../src/github.js";
import type { TirionRunResult } from "../src/tirion.js";

const plan: FixPlan = {
  issueKey: "AY1",
  rule: "typescript:S1481",
  file: "src/fines.ts",
  approach: "Remove the unused variable.",
  acceptance: ["tests pass", "issue closed", "quality gate not worse"]
};

const tirionOk = async (): Promise<TirionRunResult> => ({ ok: true, exitCode: 0, stdout: "", stderr: "" });
const tirionFail = async (): Promise<TirionRunResult> => ({ ok: false, exitCode: 1, stdout: "", stderr: "boom" });

function recordingRun(statusOutput = " M src/fines.ts"): { run: RunCmd; calls: string[][] } {
  const calls: string[][] = [];
  const run: RunCmd = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === "status") return { code: 0, stdout: statusOutput };
    return { code: 0, stdout: "" };
  };
  return { run, calls };
}

describe("solve", () => {
  it("starts from the base branch, commits, then pushes", async () => {
    const { run, calls } = recordingRun();
    const result = await solve(plan, { repoDir: "repo", tirion: tirionOk, run, base: "master" });
    expect(result.committed).toBe(true);
    expect(result.branch).toBe("night/ay1");
    expect(calls[0]).toEqual(["git", "checkout", "master"]);
    expect(calls).toContainEqual(["git", "checkout", "-B", "night/ay1"]);
    expect(calls).toContainEqual(["git", "commit", "-m", "night: fix AY1 (typescript:S1481)"]);
    const commitIdx = calls.findIndex((c) => c[1] === "commit");
    const pushIdx = calls.findIndex((c) => c[1] === "push");
    expect(pushIdx).toBeGreaterThan(commitIdx);
  });

  it("commits a real diff even when Tirion exits non-zero (the verifier decides)", async () => {
    const { run, calls } = recordingRun();
    const result = await solve(plan, { repoDir: "repo", tirion: tirionFail, run });
    expect(result.committed).toBe(true);
    expect(calls.some((c) => c[1] === "commit")).toBe(true);
  });

  it("does not commit when Tirion fails and nothing changed", async () => {
    const { run, calls } = recordingRun("");
    const result = await solve(plan, { repoDir: "repo", tirion: tirionFail, run });
    expect(result.committed).toBe(false);
    expect(calls.some((c) => c[1] === "commit")).toBe(false);
  });

  it("does not push when push is false", async () => {
    const { run, calls } = recordingRun();
    const result = await solve(plan, { repoDir: "repo", tirion: tirionOk, run, push: false });
    expect(result.committed).toBe(true);
    expect(calls.some((c) => c[1] === "push")).toBe(false);
  });

  it("does not commit an empty diff", async () => {
    const { run } = recordingRun("");
    const result = await solve(plan, { repoDir: "repo", tirion: tirionOk, run });
    expect(result.committed).toBe(false);
  });
});
