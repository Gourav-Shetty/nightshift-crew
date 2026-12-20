import { describe, expect, it } from "vitest";
import { pickNext, rankIssues } from "../src/agents/scout.js";
import type { SonarIssue } from "../src/types.js";

const issue = (over: Partial<SonarIssue>): SonarIssue => ({
  key: "k",
  rule: "typescript:S1481",
  severity: "MAJOR",
  file: "a.ts",
  message: "m",
  ...over
});

describe("rankIssues", () => {
  it("drops rules outside the allowlist", () => {
    const ranked = rankIssues([issue({ key: "bad", rule: "typescript:S1234" }), issue({ key: "ok" })]);
    expect(ranked.map((i) => i.key)).toEqual(["ok"]);
  });
  it("orders by severity", () => {
    const ranked = rankIssues([
      issue({ key: "minor", severity: "MINOR", file: "m.ts" }),
      issue({ key: "blocker", severity: "BLOCKER", file: "b.ts" })
    ]);
    expect(ranked.map((i) => i.key)).toEqual(["blocker", "minor"]);
  });
  it("keeps one issue per file", () => {
    const ranked = rankIssues([
      issue({ key: "a1", file: "a.ts" }),
      issue({ key: "a2", file: "a.ts" }),
      issue({ key: "b1", file: "b.ts" })
    ]);
    expect(ranked.map((i) => i.key)).toEqual(["a1", "b1"]);
  });
});

describe("pickNext", () => {
  it("skips taken issues", () => {
    expect(pickNext([issue({ key: "a" }), issue({ key: "b" })], new Set(["a"]))?.key).toBe("b");
  });
  it("returns null when everything is taken", () => {
    expect(pickNext([issue({ key: "a" })], new Set(["a"]))).toBeNull();
  });
});
