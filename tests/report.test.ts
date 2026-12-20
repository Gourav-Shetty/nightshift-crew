import { describe, expect, it } from "vitest";
import { postToDiscord, renderMorningReport } from "../src/report.js";
import type { Task } from "../src/types.js";

const issue = (key: string) => ({
  key,
  rule: "typescript:S1481",
  severity: "MAJOR" as const,
  file: "src/fines.ts",
  message: "unused"
});

const fixed: Task = { issue: issue("AY1"), status: "fixed", attempts: 1, branch: "night/ay1", pr: 7 };
const parked: Task = { issue: issue("AY2"), status: "needs-you", attempts: 2, note: "tests fail" };
const failed: Task = { issue: issue("AY3"), status: "failed", attempts: 1, note: "tirion exited 1" };

describe("renderMorningReport", () => {
  const report = renderMorningReport(
    [fixed, parked, failed],
    { before: "ERROR", after: "OK" },
    "2026-12-20T22:00:00.000Z",
    "2026-12-21T06:30:00.000Z"
  );
  it("lists each fixed task with its PR", () => {
    expect(report).toContain("AY1");
    expect(report).toContain("#7");
  });
  it("has a needs-you section for parked tasks", () => {
    expect(report).toContain("Needs you");
    expect(report).toContain("AY2");
  });
  it("shows the gate before and after", () => {
    expect(report).toContain("ERROR");
    expect(report).toContain("OK");
  });
  it("shows elapsed hours", () => {
    expect(report).toContain("8.5 hours");
  });
  it("says what failed", () => {
    expect(report).toContain("AY3");
    expect(report).toContain("tirion exited 1");
  });
  it("omits the needs-you section when nothing is parked", () => {
    const clean = renderMorningReport([fixed], { before: "OK", after: "OK" }, "2026-12-20T22:00:00.000Z", "2026-12-21T04:00:00.000Z");
    expect(clean).not.toContain("Needs you");
  });
});

describe("postToDiscord", () => {
  it("posts the content as JSON", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return { ok: true, status: 204 } as Response;
    }) as typeof fetch;
    await postToDiscord("https://discord.test/hook", "hi", fakeFetch);
    expect(calls[0]!.url).toBe("https://discord.test/hook");
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ content: "hi" });
  });
});
