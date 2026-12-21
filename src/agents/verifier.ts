import type { FixPlan } from "./planner.js";
import type { SolveResult } from "./solver.js";

export interface VerifyResult {
  passed: boolean;
  findings: string[];
}

export async function verify(
  plan: FixPlan,
  opts: {
    repoDir: string;
    runTest: (dir: string) => Promise<{ ok: boolean; output: string }>;
    gate: () => Promise<"OK" | "ERROR" | "NONE">;
  }
): Promise<VerifyResult> {
  const findings: string[] = [];
  const test = await opts.runTest(opts.repoDir);
  if (!test.ok) findings.push(`tests fail: ${test.output.slice(-500)}`);
  const gate = await opts.gate();
  if (gate !== "OK") findings.push(`quality gate is ${gate}`);
  return { passed: findings.length === 0, findings };
}

export async function verifyWithRetries(
  plan: FixPlan,
  deps: {
    solve: () => Promise<SolveResult>;
    verify: () => Promise<VerifyResult>;
    maxAttempts?: number;
  }
): Promise<{ status: "fixed" | "needs-you"; attempts: number; findings: string[] }> {
  const maxAttempts = deps.maxAttempts ?? 2;
  let findings: string[] = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const solved = await deps.solve();
    if (!solved.committed) {
      const tail = (solved.tirion.stderr || solved.tirion.stdout).trim().slice(-300);
      findings = [`solver made no verified change (tirion exit ${solved.tirion.exitCode}${tail ? `: ${tail}` : ""})`];
      continue;
    }
    const result = await deps.verify();
    if (result.passed) return { status: "fixed", attempts: attempt, findings: [] };
    findings = result.findings;
  }
  return { status: "needs-you", attempts: maxAttempts, findings };
}
