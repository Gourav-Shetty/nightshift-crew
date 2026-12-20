import { describe, expect, it } from "vitest";
import { branchName, ensureBranch, findOpenPR, pushBranch, type RunCmd } from "../src/github.js";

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

describe("ensureBranch", () => {
  it("checks out an existing branch without -b", async () => {
    const calls: string[][] = [];
    const run: RunCmd = async (cmd, args) => {
      calls.push([cmd, ...args]);
      return { code: 0, stdout: "" };
    };
    await ensureBranch(run, "repo", "night/x");
    expect(calls).toEqual([["git", "checkout", "night/x"]]);
  });
  it("creates the branch when checkout fails", async () => {
    const calls: string[][] = [];
    const run: RunCmd = async (cmd, args) => {
      calls.push([cmd, ...args]);
      return { code: args.includes("-b") ? 0 : 1, stdout: "" };
    };
    await ensureBranch(run, "repo", "night/x");
    expect(calls).toEqual([
      ["git", "checkout", "night/x"],
      ["git", "checkout", "-b", "night/x"]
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
    expect(calls).toEqual([["git", "push", "-u", "origin", "night/x"]]);
  });
});
