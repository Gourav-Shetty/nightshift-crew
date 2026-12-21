import { branchName, prepareBranch, pushBranch, type RunCmd } from "../github.js";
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
    `Make the minimal edit only, then stop. Do not run tests or other shell commands - an independent verifier runs them after you.`
  );
}

export async function solve(
  plan: FixPlan,
  opts: { repoDir: string; tirion: typeof runTirion; run: RunCmd; base?: string; push?: boolean }
): Promise<SolveResult> {
  const branch = branchName(plan.issueKey);
  const base = opts.base ?? process.env.TARGET_BASE_BRANCH ?? "master";
  await prepareBranch(opts.run, opts.repoDir, branch, base);
  const tirion = await opts.tirion({
    cwd: opts.repoDir,
    prompt: promptFor(plan),
    timeoutSec: 15 * 60,
    permissionMode: "allow-and-record"
  });

  const diff = await opts.run("git", ["status", "--porcelain"], opts.repoDir);
  if (diff.stdout.trim() === "") return { branch, committed: false, tirion };

  const add = await opts.run("git", ["add", "-A"], opts.repoDir);
  if (add.code !== 0) return { branch, committed: false, tirion };
  const commit = await opts.run(
    "git",
    ["commit", "-m", `night: fix ${plan.issueKey} (${plan.rule})`],
    opts.repoDir
  );
  if (commit.code !== 0) return { branch, committed: false, tirion };
  // Push before verification: SonarQube Cloud only sees the branch once it is on the remote.
  if (opts.push !== false) await pushBranch(opts.run, opts.repoDir, branch);
  return { branch, committed: true, tirion };
}
