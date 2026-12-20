import { describe, expect, it } from "vitest";
import { fetchIssues, fetchIssueStatus, fetchQualityGate, SonarError } from "../src/sonar.js";

const cfg = { hostUrl: "https://sonarcloud.io", token: "t", projectKey: "p" };

describe("fetchIssues", () => {
  it("maps the issues search response, stripping the project prefix from the file", async () => {
    const http = async () => ({
      status: 200,
      body: JSON.stringify({
        issues: [
          {
            key: "AY1",
            rule: "typescript:S1481",
            severity: "MAJOR",
            component: "p:src/a.ts",
            line: 3,
            message: "unused"
          }
        ]
      })
    });
    const issues = await fetchIssues(cfg, http);
    expect(issues).toEqual([
      { key: "AY1", rule: "typescript:S1481", severity: "MAJOR", file: "src/a.ts", line: 3, message: "unused" }
    ]);
  });
  it("throws SonarError on a non-200", async () => {
    const http = async () => ({ status: 401, body: "{}" });
    await expect(fetchIssues(cfg, http)).rejects.toBeInstanceOf(SonarError);
  });
});

describe("fetchQualityGate", () => {
  it("maps project status", async () => {
    const http = async () => ({ status: 200, body: JSON.stringify({ projectStatus: { status: "OK" } }) });
    expect(await fetchQualityGate(cfg, "main", http)).toBe("OK");
  });
});

describe("fetchIssueStatus", () => {
  it("maps an issue to CLOSED", async () => {
    const http = async () => ({ status: 200, body: JSON.stringify({ issues: [{ status: "CLOSED" }] }) });
    expect(await fetchIssueStatus(cfg, "AY1", http)).toBe("CLOSED");
  });
  it("treats a missing issue as CLOSED", async () => {
    const http = async () => ({ status: 200, body: JSON.stringify({ issues: [] }) });
    expect(await fetchIssueStatus(cfg, "AY1", http)).toBe("CLOSED");
  });
  it("maps an open issue to OPEN", async () => {
    const http = async () => ({ status: 200, body: JSON.stringify({ issues: [{ status: "OPEN" }] }) });
    expect(await fetchIssueStatus(cfg, "AY1", http)).toBe("OPEN");
  });
});
