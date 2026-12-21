export type RunCmd = (
  cmd: string,
  args: string[],
  cwd: string
) => Promise<{ code: number; stdout: string }>;

export function branchName(issueKey: string): string {
  const slug = issueKey
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `night/${slug}`;
}

export async function findOpenPR(run: RunCmd, repoDir: string, branch: string): Promise<number | null> {
  const { code, stdout } = await run(
    "gh",
    ["pr", "list", "--head", branch, "--state", "open", "--json", "number"],
    repoDir
  );
  if (code !== 0) return null;
  const prs = JSON.parse(stdout || "[]") as Array<{ number: number }>;
  return prs[0]?.number ?? null;
}

/**
 * Get the target onto a fresh issue branch cut from the base branch:
 * back to base, hard-reset, clean, then create the branch from it.
 */
export async function prepareBranch(run: RunCmd, repoDir: string, branch: string, base: string): Promise<void> {
  await run("git", ["checkout", base], repoDir);
  const reset = await run("git", ["reset", "--hard", `origin/${base}`], repoDir);
  if (reset.code !== 0) await run("git", ["reset", "--hard", base], repoDir);
  await run("git", ["clean", "-fd"], repoDir);
  const created = await run("git", ["checkout", "-B", branch], repoDir);
  if (created.code !== 0) throw new Error(`could not create branch ${branch}: ${created.stdout}`);
}

export async function pushBranch(run: RunCmd, repoDir: string, branch: string): Promise<void> {
  // Night branches are rebuilt from the base branch on every attempt, so a leftover
  // remote branch from an earlier attempt must be replaced, not fast-forwarded.
  const res = await run("git", ["push", "-u", "--force", "origin", branch], repoDir);
  if (res.code !== 0) throw new Error(`push failed for ${branch}: ${res.stdout}`);
}
