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

export async function ensureBranch(run: RunCmd, repoDir: string, branch: string): Promise<void> {
  const existing = await run("git", ["checkout", branch], repoDir);
  if (existing.code === 0) return;
  const created = await run("git", ["checkout", "-b", branch], repoDir);
  if (created.code !== 0) throw new Error(`could not create branch ${branch}: ${created.stdout}`);
}

export async function pushBranch(run: RunCmd, repoDir: string, branch: string): Promise<void> {
  const res = await run("git", ["push", "-u", "origin", branch], repoDir);
  if (res.code !== 0) throw new Error(`push failed for ${branch}: ${res.stdout}`);
}
