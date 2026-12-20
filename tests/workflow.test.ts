import { describe, expect, it } from "vitest";
import { AgentWorkflowRunner, createOmega, type JsonValue } from "@future-agi/omega-core";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRunLog } from "../src/log.js";
import type { SonarIssue } from "../src/types.js";
import { buildNightTools, buildNightWorkflow, type NightDeps, type NightOutput } from "../src/workflow.js";

const issue: SonarIssue = {
  key: "AY1",
  rule: "typescript:S1481",
  severity: "MAJOR",
  file: "src/fines.ts",
  line: 4,
  message: "unused"
};

const toJson = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

async function makeDeps(over: Partial<NightDeps> = {}): Promise<NightDeps> {
  const dir = await mkdtemp(join(tmpdir(), "night-"));
  return {
    log: createRunLog(join(dir, "run.jsonl"), () => new Date("2026-12-20T22:00:00.000Z")),
    plan: async (i) => ({
      issueKey: i.key,
      rule: i.rule,
      file: i.file,
      approach: "Remove the unused variable.",
      acceptance: ["tests pass", "issue closed"]
    }),
    work: async () => ({ status: "fixed", attempts: 1, findings: [], branch: "night/ay1" }),
    publish: async () => 7,
    gate: async () => "OK",
    ...over
  };
}

describe("buildNightWorkflow", () => {
  it("fixes one issue and checkpoints every superstep", async () => {
    const deps = await makeDeps();
    const checkpoints: unknown[] = [];
    const runner = new AgentWorkflowRunner({
      runtime: createOmega({ tools: buildNightTools(deps) }).runtime,
      onEvent: (e) => {
        if (e.kind === "workflow.checkpointed") checkpoints.push(e.checkpoint);
      }
    });
    const run = await runner.run(buildNightWorkflow(deps).workflow, {
      input: toJson({ issue, dryRun: false })
    });
    expect(run.status).toBe("succeeded");
    const out = run.output as unknown as NightOutput;
    expect(out.fixed).toEqual(["AY1"]);
    expect(out.gateAfter).toBe("OK");
    expect(checkpoints.length).toBeGreaterThanOrEqual(3);
  });

  it("parks a task that could not be verified", async () => {
    const deps = await makeDeps({
      work: async () => ({ status: "needs-you", attempts: 2, findings: ["tests fail"] })
    });
    const runner = new AgentWorkflowRunner({
      runtime: createOmega({ tools: buildNightTools(deps) }).runtime
    });
    const run = await runner.run(buildNightWorkflow(deps).workflow, {
      input: toJson({ issue, dryRun: false })
    });
    const out = run.output as unknown as NightOutput;
    expect(out.fixed).toEqual([]);
    expect(out.needsYou).toEqual(["AY1"]);
  });
});
