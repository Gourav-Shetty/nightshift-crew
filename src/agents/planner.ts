import { agent, runAgent } from "@future-agi/omega-core";
import type { SonarIssue } from "../types.js";

export interface FixPlan {
  issueKey: string;
  rule: string;
  file: string;
  approach: string;
  acceptance: string[];
}

export type AgentRunner = (req: { instructions: string; prompt: string; model: string }) => Promise<string>;

const PLANNER_INSTRUCTIONS =
  "You are the planner of a night-shift tech-debt crew. Read the SonarQube issue and the file it " +
  "points at, then propose a minimal fix in 2-4 sentences. Do not write code, do not touch tests.";

const ACCEPTANCE = ["tests pass", "issue closed", "quality gate not worse"];

export const plannerAgent = agent({
  name: "Planner",
  instructions: PLANNER_INSTRUCTIONS,
  model: process.env.OMEGA_MODEL ?? "openai:gpt-4o-mini",
  tools: []
});

const defaultRunner: AgentRunner = async (req) => {
  const result = await runAgent(
    { name: "Planner", instructions: req.instructions, model: req.model, tools: [] },
    req.prompt
  );
  const content = result.content;
  return typeof content === "string"
    ? content
    : content.map((part) => ("text" in part ? part.text : "")).join("");
};

export async function planFix(
  issue: SonarIssue,
  fileContent: string,
  model = process.env.OMEGA_MODEL ?? "openai:gpt-4o-mini",
  run: AgentRunner = defaultRunner
): Promise<FixPlan> {
  const approach = await run({
    instructions: PLANNER_INSTRUCTIONS,
    prompt:
      `Issue ${issue.rule} at ${issue.file}:${issue.line ?? "?"}: ${issue.message}\n\n` +
      `File content:\n${fileContent}`,
    model
  });
  return {
    issueKey: issue.key,
    rule: issue.rule,
    file: issue.file,
    approach,
    acceptance: ACCEPTANCE
  };
}
