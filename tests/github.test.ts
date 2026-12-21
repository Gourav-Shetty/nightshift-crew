import { describe, expect, it } from "vitest";
import { branchName, findOpenPR, prepareBranch, pushBranch, type RunCmd } from "../src/github.js";

describe("branchName", () => {
  it("is deterministic and sanitized", () => {
    expect(branchName("AYz12_x")).toBe("night/ayz12-x");
    expect(branchName("AYz12_x")).toBe(branchName("AYz12_x"));
  });
});

describe("findOpenPR", () => {
  const runWith = (stdout: string): RunCmd => async () => ({ code: 0, stdout });
  it("parses an open PR number", async () => {
    expect(await findOpenPR(runWith('[{"number":12}]'), "repo", "night/x")).toBe(12);
  });
  it("returns null when no PR is open", async () => {
    expect(await findOpenPR(runWith("[]"), "repo", "night/x")).toBeNull();
  });
});

describe("prepareBranch", () => {
  it("resets to base, cleans, and force-creates the branch", async () => {
    const calls: string[][] = [];
    const run: RunCmd = async (cmd, args) => {
      calls.push([cmd, ...args]);
      // origin/master does not resolve in this fake: exercise the local fallback
      return { code: args.includes("origin/master") ? 1 : 0, stdout: "" };
    };
    await prepareBranch(run, "repo", "night/x", "master");
    expect(calls).toEqual([
      ["git", "checkout", "master"],
      ["git", "reset", "--hard", "origin/master"],
      ["git", "reset", "--hard", "master"],
      ["git", "clean", "-fd"],
      ["git", "checkout", "-B", "night/x"]
    ]);
  });
});

describe("pushBranch", () => {
  it("pushes with upstream tracking", async () => {
    const calls: string[][] = [];
    const run: RunCmd = async (cmd, args) => {
      calls.push([cmd, ...args]);
      return { code: 0, stdout: "" };
    };
    await pushBranch(run, "repo", "night/x");
    expect(calls).toEqual([["git", "push", "-u", "--force", "origin", "night/x"]]);
  });
});
