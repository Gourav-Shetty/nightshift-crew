import { branchName, ensureBranch, type RunCmd } from "../github.js";
import { runTirion, type TirionRunResult } from "../tirion.js";
import type { FixPlan } from "./planner.js";

export interface SolveResult {
  branch: string;
  committed: boolean;
  tirion: TirionRunResult;
}

function promptFor(plan: FixPlan): string {
  return (
    `Fix this SonarQube issue in ${plan.file}: ${plan.rule}.\n` +
    `Approach: ${plan.approach}\n` +
    `Acceptance: ${plan.acceptance.join("; ")}.\n` +
    `Keep the change minimal and leave the tests passing.`
  );
}

export async function solve(
  plan: FixPlan,
  opts: { repoDir: string; tirion: typeof runTirion; run: RunCmd }
): Promise<SolveResult> {
  const branch = branchName(plan.issueKey);
  await ensureBranch(opts.run, opts.repoDir, branch);
  const tirion = await opts.tirion({
    cwd: opts.repoDir,
    prompt: promptFor(plan),
    timeoutSec: 15 * 60
  });
  if (!tirion.ok) return { branch, committed: false, tirion };

  const diff = await opts.run("git", ["status", "--porcelain"], opts.repoDir);
  if (diff.stdout.trim() === "") return { branch, committed: false, tirion };

  const add = await opts.run("git", ["add", "-A"], opts.repoDir);
  if (add.code !== 0) return { branch, committed: false, tirion };
  const commit = await opts.run(
    "git",
    ["commit", "-m", `night: fix ${plan.issueKey} (${plan.rule})`],
    opts.repoDir
  );
  return { branch, committed: commit.code === 0, tirion };
}
