import { readFile } from "node:fs/promises";
import { createRunLog } from "../../src/log.js";
import { buildNightWorkflow, createNightRunner, type NightDeps } from "../../src/workflow.js";

const checkpoint = process.argv[2]!;
const logFile = process.argv[3]!;
const resume = process.argv.includes("--resume");
const slow = process.argv.includes("--slow");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const issue = (key: string) => ({
  key,
  rule: "typescript:S1481",
  severity: "MAJOR" as const,
  file: "a.ts",
  message: "m"
});

function makeDeps(slowTask: string | null): NightDeps {
  const log = createRunLog(logFile);
  return {
    log,
    plan: async (i) => {
      await log.append({ step: "plan", task: i.key, status: "done" });
      return { issueKey: i.key, rule: i.rule, file: i.file, approach: "x", acceptance: ["tests pass"] };
    },
    work: async (plan) => {
      await log.append({ step: "solve", task: plan.issueKey, status: "started" });
      if (slowTask === plan.issueKey) await sleep(30_000);
      await log.append({ step: "solve", task: plan.issueKey, status: "done" });
      return { status: "fixed" as const, attempts: 1, findings: [] };
    },
    publish: async () => null,
    gate: async () => "OK" as const
  };
}

if (resume) {
  const ckpt = JSON.parse(await readFile(checkpoint, "utf8"));
  const deps = makeDeps(null);
  const runner = createNightRunner({ checkpointFile: checkpoint, deps });
  const graph = buildNightWorkflow(deps);
  const result = await runner.resume(graph.workflow, { input: ckpt.state.input }, { checkpoint: ckpt });
  console.log("resumed", result.status);
  if (result.status !== "succeeded") process.exit(1);
} else {
  for (const key of ["AY1", "AY2"]) {
    const deps = makeDeps(slow && key === "AY2" ? "AY2" : null);
    const runner = createNightRunner({ checkpointFile: checkpoint, deps });
    const graph = buildNightWorkflow(deps);
    const result = await runner.run(graph.workflow, { input: { issue: issue(key), dryRun: true } });
    console.log(key, result.status);
    if (result.status !== "succeeded") process.exit(1);
  }
}
