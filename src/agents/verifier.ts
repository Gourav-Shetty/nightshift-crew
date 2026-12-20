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
    issueStatus: () => Promise<"OPEN" | "CLOSED">;
    gate: () => Promise<"OK" | "ERROR" | "NONE">;
  }
): Promise<VerifyResult> {
  const findings: string[] = [];
  const test = await opts.runTest(opts.repoDir);
  if (!test.ok) findings.push(`tests fail: ${test.output.slice(-500)}`);
  const issue = await opts.issueStatus();
  if (issue !== "CLOSED") findings.push(`issue ${plan.issueKey} is still open`);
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
    await deps.solve();
    const result = await deps.verify();
    if (result.passed) return { status: "fixed", attempts: attempt, findings: [] };
    findings = result.findings;
  }
  return { status: "needs-you", attempts: maxAttempts, findings };
}
