import {
  AgentWorkflowRunner,
  createOmega,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  type JsonValue,
  toolStep
} from "@future-agi/omega-core";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { FixPlan } from "./agents/planner.js";
import type { RunLog } from "./log.js";
import type { SonarIssue } from "./types.js";

export interface NightInput {
  issue: SonarIssue;
  dryRun: boolean;
}

export interface WorkOutcome {
  status: "fixed" | "needs-you";
  attempts: number;
  findings: string[];
  branch?: string;
}

export interface NightOutput {
  fixed: string[];
  needsYou: string[];
  gateAfter: string;
}

export interface NightDeps {
  log: RunLog;
  plan: (issue: SonarIssue) => Promise<FixPlan>;
  work: (plan: FixPlan) => Promise<WorkOutcome>;
  publish: (plan: FixPlan) => Promise<number | null>;
  gate: () => Promise<"OK" | "ERROR" | "NONE">;
}

export type NightTool = ReturnType<typeof tool>;

export function buildNightTools(deps: NightDeps): NightTool[] {
  const planTool = tool({
    name: "plan_fix",
    description: "Plan the fix for the SonarQube issue.",
    inputSchema: { issue: "object" },
    execute: async (input) => {
      const { issue } = input as unknown as { issue: SonarIssue };
      await deps.log.append({ step: "plan", task: issue.key, status: "started" });
      const plan = await deps.plan(issue);
      await deps.log.append({ step: "plan", task: issue.key, status: "done", detail: plan.approach.slice(0, 200) });
      return plan as unknown as JsonValue;
    }
  });

  const fixTool = tool({
    name: "fix_issue",
    description: "Run the solver and verifier loop for the planned fix.",
    inputSchema: { plan: "object" },
    execute: async (input) => {
      const { plan } = input as unknown as { plan: FixPlan };
      await deps.log.append({ step: "fix", task: plan.issueKey, status: "started" });
      const outcome = await deps.work(plan);
      await deps.log.append({
        step: "fix",
        task: plan.issueKey,
        status: outcome.status,
        detail: `attempts=${outcome.attempts}${outcome.findings.length ? ` findings=${outcome.findings.join(" | ").slice(0, 300)}` : ""}`
      });
      return outcome as unknown as JsonValue;
    }
  });

  const gateTool = tool({
    name: "check_gate",
    description: "Snapshot the quality gate after the fix attempt.",
    inputSchema: { plan: "object" },
    execute: async (input) => {
      const { plan } = input as unknown as { plan: FixPlan };
      const gate = await deps.gate();
      await deps.log.append({ step: "verify", task: plan.issueKey, status: gate });
      return { gate };
    }
  });

  const publishTool = tool({
    name: "publish_pr",
    description: "Open a pull request for a verified fix (skipped on dry runs).",
    inputSchema: { plan: "object", outcome: "object" },
    execute: async (input) => {
      const { plan, outcome } = input as unknown as { plan: FixPlan; outcome: WorkOutcome };
      const pr = outcome.status === "fixed" ? await deps.publish(plan) : null;
      const status = outcome.status !== "fixed" ? "skipped" : pr === null ? "failed" : "pr";
      await deps.log.append({
        step: "publish",
        task: plan.issueKey,
        status,
        detail: pr === null ? undefined : `#${pr}`
      });
      return { pr };
    }
  });

  const reportTool = tool({
    name: "collect_report",
    description: "Assemble the night's output for this issue.",
    inputSchema: { plan: "object", outcome: "object", gate: "object" },
    execute: async (input) => {
      const { plan, outcome, gate } = input as unknown as {
        plan: FixPlan;
        outcome: WorkOutcome;
        gate: { gate: string };
      };
      const out: NightOutput = {
        fixed: outcome.status === "fixed" ? [plan.issueKey] : [],
        needsYou: outcome.status === "needs-you" ? [plan.issueKey] : [],
        gateAfter: gate.gate
      };
      await deps.log.append({ step: "report", task: plan.issueKey, status: "done" });
      return out as unknown as JsonValue;
    }
  });

  return [planTool, fixTool, gateTool, publishTool, reportTool];
}

/**
 * One run = one issue: plan -> fix -> verify -> publish -> report.
 * The night loop (many runs, resume, pacing) lives in main.ts.
 * Tools are registered on the runtime and referenced by name in the steps.
 */
export function buildNightWorkflow(deps: NightDeps): ReturnType<typeof defineWorkflow> {
  return defineWorkflow({
    id: "night-shift",
    name: "Night Shift crew",
    description: "Plan, fix, verify and publish one tech-debt fix.",
    steps: [
      inputStep("in"),
      toolStep("plan", "plan_fix", { arguments: { issue: "{{input.issue}}" } }),
      toolStep("fix", "fix_issue", { arguments: { plan: "{{nodes.plan.content}}" } }),
      toolStep("verify", "check_gate", { arguments: { plan: "{{nodes.plan.content}}" } }),
      toolStep("publish", "publish_pr", {
        arguments: { plan: "{{nodes.plan.content}}", outcome: "{{nodes.fix.content}}" }
      }),
      toolStep("report", "collect_report", {
        arguments: {
          plan: "{{nodes.plan.content}}",
          outcome: "{{nodes.fix.content}}",
          gate: "{{nodes.verify.content}}"
        }
      }),
      outputStep("out", { inputFrom: "nodes.report.content" })
    ]
  });
}

export function createNightRunner(opts: { checkpointFile: string; deps: NightDeps }): AgentWorkflowRunner {
  const app = createOmega({ tools: buildNightTools(opts.deps) });
  return new AgentWorkflowRunner({
    runtime: app.runtime,
    onCheckpoint: async (checkpoint) => {
      await mkdir(dirname(opts.checkpointFile), { recursive: true });
      await writeFile(`${opts.checkpointFile}.tmp`, JSON.stringify(checkpoint));
      await rename(`${opts.checkpointFile}.tmp`, opts.checkpointFile);
    }
  });
}
