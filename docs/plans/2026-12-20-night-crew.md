# Night Shift: Tech-Debt Night Crew - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A crash-safe Omega agent crew that fixes SonarQube tech-debt issues overnight in a sample repo, using Tirion headless as the fixer, and leaves a morning report.

**Architecture:** One durable Omega workflow (`AgentWorkflowRunner` + file checkpoints) with role steps scout → planner → solver → verifier → reporter, scheduled by a durable-task tick and logged as JSONL. Tirion is supervised as a headless CLI worker inside the solver step. SonarQube Cloud decides what is fixed and whether a fix is accepted.

**Tech Stack:** TypeScript, Node 22+, tsx, vitest, @future-agi/omega-core (plus -sdk, -memory), Tirion CLI (headless `--prompt`), SonarQube Cloud Web API, GitHub CLI (`gh`), SQLite (`SqliteDurableRunStore`).

**Spec:** `docs/specs/2026-12-20-nightshift-design.md`

## Global Constraints

- Node.js >= 22.18; TypeScript strict; ESM ("type": "module").
- Never commit secrets: `.env` is gitignored; `.env.example` lists names only.
- Submission repo `main` branch must pass the SonarQube quality gate; never weaken it.
- Target repo is where smells live; submission repo stays clean.
- Unattended: no step may wait for human input; anything needing a human is parked as `needs-you`.
- Max 2 solver retries per issue, max 5 PRs per night, one task at a time.
- Every step appends a JSONL line to `runs/<YYYY-MM-DD>.jsonl` (timestamp, step, task, status, detail).
- Windows dev machine; code must avoid platform-specific shell features (no bash-isms in npm scripts).

## Review Focus

- A restart mid-task must not re-fix an already-fixed issue or open a duplicate PR (idempotency keyed by issue key / branch name).
- Tirion exits non-zero or times out: solver must treat it as a failed attempt, never as success with an empty diff.
- SonarQube API errors/404s (project not yet analyzed, branch unknown): verifier must fail closed (park), not pass.
- Backlog drained: the night continues ticking with heartbeats, no crash on empty task list.
- An issue whose fix breaks tests: retry budget then `needs-you`, never merged.

---

### Task 1: Scaffold the crew repo

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `.env.example`, `README.md`, `LICENSE`
- Test: `tests/smoke.test.ts`

**Interfaces:**
- Produces: npm scripts `test`, `night`, `tick`; env names `SONAR_TOKEN`, `SONAR_HOST_URL`, `SONAR_PROJECT_KEY_TARGET`, `SONAR_PROJECT_KEY_CREW`, `TARGET_REPO_DIR`, `OMEGA_MODEL`, `DISCORD_WEBHOOK_URL` (optional).

- [ ] **Step 1: Init project and deps**

```powershell
cd C:\Users\unusu\nightshift-crew
npm init -y
npm i @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory
npm i -D typescript tsx vitest @types/node
```

- [ ] **Step 2: Write `tsconfig.json`** (strict, ESM, NodeNext) and `.gitignore` (node_modules, .env, runs/*.sqlite, .omega/)

- [ ] **Step 3: Write `.env.example`**

```text
SONAR_TOKEN=
SONAR_HOST_URL=https://sonarcloud.io
SONAR_PROJECT_KEY_TARGET=
SONAR_PROJECT_KEY_CREW=
TARGET_REPO_DIR=
OMEGA_MODEL=openai:gpt-4o-mini
DISCORD_WEBHOOK_URL=
```

- [ ] **Step 4: Write the failing smoke test**

```ts
import { expect, test } from "vitest";
import pkg from "../package.json" with { type: "json" };
test("package is ESM and has the night script", () => {
  expect(pkg.type).toBe("module");
  expect(pkg.scripts.night).toBeDefined();
});
```

- [ ] **Step 5: Add scripts and run the test**

`"test": "vitest run"`, `"night": "tsx src/main.ts"`, `"tick": "tsx src/main.ts tick"`.
Run: `npm test` - Expected: 1 passed.

- [ ] **Step 6: Create the public GitHub repo and commit**

```powershell
git init; git add -A; git commit -m "scaffold night crew"
gh repo create nightshift-crew --public --source=. --push
```

---

### Task 2: The target sample app (clean baseline)

**Files:**
- Create: `../nightshift-target/package.json`, `src/fines.ts`, `src/server.ts`, `tests/fines.test.ts`, `sonar-project.properties`, `README.md`

**Interfaces:**
- Produces: target repo with `npm test` passing and an HTTP entry `node src/server.ts` on port 3000. The crew treats it as an opaque repo at `TARGET_REPO_DIR`.

- [ ] **Step 1: Create the app** - a tiny library-fines service: `computeFine(daysLate, bookValue)`, `applyWaiver(...)`, `summarize(...)`, `node:http` server exposing `/fine?days=..&value=..`.

- [ ] **Step 2: Write real tests**

```ts
expect(computeFine(0, 10)).toBe(0);
expect(computeFine(3, 10)).toBeCloseTo(0.75);
expect(computeFine(30, 10)).toBeCloseTo(10); // capped at book value
```

- [ ] **Step 3: Run `npm test`** - Expected: PASS.

- [ ] **Step 4: Add `sonar-project.properties`** (`sonar.projectKey` = org_nightshift-target, sources `src`, tests `tests`).

- [ ] **Step 5: Commit and create the repo**

```powershell
git init; git add -A; git commit -m "library fines service"
gh repo create nightshift-target --public --source=. --push
```

---

### Task 3: Seed the tech-debt backlog

**Files:**
- Modify: `../nightshift-target/src/fines.ts`, `src/server.ts`
- Test: `../nightshift-target/tests/fines.test.ts`

**Interfaces:**
- Produces: 15+ SonarQube-fixable findings (code smells, no vulnerabilities) while tests stay green.

- [ ] **Step 1: Introduce smells one family at a time, running `npm test` after each**
  - Duplicated logic (copy-paste `applyWaiver` branch)
  - Long function + deep nesting in `summarize`
  - Magic numbers (0.25, 30, 10)
  - Unused variable and dead code
  - `==` instead of `===`, empty catch, `console.log` left in
  - Repeated string literals, too many params (`computeFineV2` with 6 params)

- [ ] **Step 2: Run `npm test`** - Expected: still PASS (behavior unchanged).

- [ ] **Step 3: Commit** `git commit -m "seed tech debt backlog"` and push.

- [ ] **Step 4: Connect both repos to SonarQube Cloud** (user, in browser: sign in with GitHub, import `nightshift-crew` and `nightshift-target`, generate a token, save it to `.env`). Add `.github/workflows`-free automatic analysis or the `sonar-scanner` fallback per the design.

---

### Task 4: Types and the JSONL run log

**Files:**
- Create: `src/types.ts`, `src/log.ts`
- Test: `tests/log.test.ts`

**Interfaces:**
- Produces (exact):

```ts
export type Severity = "BLOCKER" | "CRITICAL" | "MAJOR" | "MINOR" | "INFO";
export interface SonarIssue { key: string; rule: string; severity: Severity; file: string; line?: number; message: string; }
export type TaskStatus = "pending" | "planned" | "solving" | "verifying" | "fixed" | "failed" | "needs-you" | "skipped";
export interface Task { issue: SonarIssue; status: TaskStatus; attempts: number; branch?: string; pr?: number; note?: string; }
export interface LogEntry { ts: string; step: string; task?: string; status: string; detail?: string; }
export interface RunLog { append(e: Omit<LogEntry, "ts">): Promise<void>; heartbeat(step: string): Promise<void>; }
export function createRunLog(file: string, now?: () => Date): RunLog;
```

- [ ] **Step 1: Failing test** - `createRunLog(file, fixedClock)`, append two entries + heartbeat, read the file: 3 lines, each valid JSON, first has `ts: "2026-12-20T00:00:00.000Z"` and `step`, heartbeat has `status: "heartbeat"`.
- [ ] **Step 2: Run** `npx vitest run tests/log.test.ts` - Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `log.ts` with `fs/promises` `appendFile`, `mkdir` recursive; inject `now` for the test.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add types and jsonl run log"`.

---

### Task 5: SonarQube Cloud API client

**Files:**
- Create: `src/sonar.ts`
- Test: `tests/sonar.test.ts`

**Interfaces:**
- Consumes: `SonarIssue` from `types.ts`.
- Produces (exact):

```ts
export interface SonarConfig { hostUrl: string; token: string; projectKey: string; }
export type HttpGet = (url: string, headers: Record<string, string>) => Promise<{ status: number; body: string }>;
export function defaultHttpGet(url: string, headers: Record<string, string>): Promise<{ status: number; body: string }>;
export async function fetchIssues(cfg: SonarConfig, http?: HttpGet): Promise<SonarIssue[]>;
export async function fetchQualityGate(cfg: SonarConfig, branch: string, http?: HttpGet): Promise<"OK" | "ERROR" | "NONE">;
export async function fetchIssueStatus(cfg: SonarConfig, issueKey: string, http?: HttpGet): Promise<"OPEN" | "CLOSED">;
```

- [ ] **Step 1: Failing tests** with a fake `http`: `fetchIssues` maps `/api/issues/search?componentKeys=...&types=CODE_SMELL&ps=100` JSON `{ issues: [...] }` to `SonarIssue[]`; a non-200 throws `SonarError`; `fetchQualityGate` maps `{ projectStatus: { status: "OK" } }`; `fetchIssueStatus` maps `{ issues: [{ status: "CLOSED" }] }` and an empty list to `"CLOSED"`.
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement** with `fetch`, `Authorization: Bearer <token>`; token never logged.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add sonar cloud client"`.

---

### Task 6: Tirion headless runner

**Files:**
- Create: `src/tirion.ts`
- Test: `tests/tirion.test.ts`, `tests/fixtures/fake-tirion.mjs`

**Interfaces:**
- Produces (exact):

```ts
export interface TirionRunOptions { cwd: string; prompt: string; timeoutSec: number; command?: string[]; }
export interface TirionRunResult { ok: boolean; exitCode: number; stdout: string; stderr: string; }
export function runTirion(o: TirionRunOptions): Promise<TirionRunResult>;
```

- [ ] **Step 1: Failing tests** - fixture prints args it got to stdout and exits 0 → `ok: true`, stdout contains the prompt; fixture exits 3 → `ok: false, exitCode: 3`; fixture hangs 5s with `timeoutSec: 1` → `ok: false` and the child is killed.
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement** with `node:child_process` `spawn`, default `command = ["tirion"]`, args `["--prompt", prompt, "--prompt-permission-mode", "fail-on-ask"]`, kill on timeout.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add headless tirion runner"`.

---

### Task 7: Git/GitHub helpers with PR dedupe

**Files:**
- Create: `src/github.ts`
- Test: `tests/github.test.ts`

**Interfaces:**
- Produces (exact):

```ts
export type RunCmd = (cmd: string, args: string[], cwd: string) => Promise<{ code: number; stdout: string }>;
export function branchName(issueKey: string): string;            // "night/<issueKey sanitized to [a-z0-9-]>"
export function findOpenPR(run: RunCmd, repoDir: string, branch: string): Promise<number | null>;
export function ensureBranch(run: RunCmd, repoDir: string, branch: string): Promise<void>; // checkout existing or -b new
export function pushBranch(run: RunCmd, repoDir: string, branch: string): Promise<void>;
```

- [ ] **Step 1: Failing tests** with a fake `RunCmd`: `branchName("AYz...")` is deterministic and sanitized; `findOpenPR` parses `[{"number": 12}]` → 12 and `[]` → null; `ensureBranch` runs checkout of an existing branch without `-b`, and with `-b` when missing (fake returns code 1 for the first checkout).
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement** (`gh pr list --head <branch> --state open --json number`, `git checkout`, `git push -u origin <branch>`).
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add git and github helpers"`.

---

### Task 8: Scout and Planner

**Files:**
- Create: `src/agents/scout.ts`, `src/agents/planner.ts`
- Test: `tests/scout.test.ts`, `tests/planner.test.ts`

**Interfaces:**
- Consumes: `SonarIssue`, `Task`, `runAgent` from omega-core.
- Produces (exact):

```ts
export const SAFE_RULES: ReadonlySet<string>;                       // allowlist of fixable rules
export function rankIssues(issues: SonarIssue[]): SonarIssue[];     // allowlist, severity order, dedupe by file
export function pickNext(ranked: SonarIssue[], taken: Set<string>): SonarIssue | null;
export interface FixPlan { issueKey: string; rule: string; file: string; approach: string; acceptance: string[]; }
export const plannerAgent: ReturnType<typeof agent>;                // omega agent(), exposes write_plan tool
export function planFix(issue: SonarIssue, fileContent: string, model?: string): Promise<FixPlan>;
```

- [ ] **Step 1: Failing tests** - `rankIssues` drops rules not in the allowlist and security issues, orders BLOCKER before MAJOR, keeps one issue per file; `pickNext` skips issues whose key is in `taken` and returns null on empty; `planFix` with a recorded/mocked model reply returns a `FixPlan` whose acceptance includes "tests pass" and "issue closed".
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement** - pure functions first (testable), then the agent spec wrapping them.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add scout and planner"`.

---

### Task 9: Solver and Verifier with retry budget

**Files:**
- Create: `src/agents/solver.ts`, `src/agents/verifier.ts`
- Test: `tests/solver.test.ts`, `tests/verifier.test.ts`

**Interfaces:**
- Consumes: `runTirion`, `ensureBranch`, `pushBranch`, `fetchIssueStatus`, `fetchQualityGate`, `FixPlan`.
- Produces (exact):

```ts
export interface SolveResult { branch: string; committed: boolean; tirion: TirionRunResult; }
export function solve(plan: FixPlan, opts: { repoDir: string; tirion: typeof runTirion; run: RunCmd }): Promise<SolveResult>;
export interface VerifyResult { passed: boolean; findings: string[]; }
export function verify(plan: FixPlan, opts: {
  repoDir: string; runTest: (dir: string) => Promise<{ ok: boolean; output: string }>;
  issueStatus: () => Promise<"OPEN" | "CLOSED">; gate: () => Promise<"OK" | "ERROR" | "NONE">;
}): Promise<VerifyResult>;
export async function verifyWithRetries(plan: FixPlan, deps: { solve: () => Promise<SolveResult>; verify: () => Promise<VerifyResult>; maxAttempts?: number }): Promise<{ status: "fixed" | "needs-you"; attempts: number; findings: string[] }>;
```

- [ ] **Step 1: Failing tests** - solver with fake tirion `ok: true` commits; `ok: false` returns `committed: false`; verifier passes only when tests ok AND issue CLOSED AND gate !== "ERROR"; gate "NONE" fails closed; `verifyWithRetries` retries once then returns `needs-you` after `maxAttempts`.
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement** - solver writes the plan to a temp prompt file, runs Tirion, `git add -A && git commit` only when tirion.ok and the diff is non-empty.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add solver and verifier"`.

---

### Task 10: Reporter (morning report)

**Files:**
- Create: `src/report.ts`
- Test: `tests/report.test.ts`

**Interfaces:**
- Consumes: `Task[]`.
- Produces (exact):

```ts
export function renderMorningReport(tasks: Task[], gate: { before: string; after: string }, startedAt: string, endedAt: string): string;
export function postToDiscord(webhookUrl: string, content: string, http?: typeof fetch): Promise<void>;
```

- [ ] **Step 1: Failing tests** - report contains one line per fixed task with its PR number, a "Needs you" section only when some task is `needs-you`, the gate before/after, and elapsed hours; failed tasks say what failed; `postToDiscord` POSTs JSON `{ content }` (fake fetch).
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement** - plain template strings, write to `runs/<date>-morning-report.md`.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add morning report"`.

---

### Task 11: The durable workflow

**Files:**
- Create: `src/workflow.ts`, `src/main.ts`
- Test: `tests/workflow.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces (exact):

```ts
export interface NightInput { maxTasks: number; dryRun: boolean; }
export interface NightOutput { fixed: string[]; needsYou: string[]; gateAfter: string; }
export function buildNightWorkflow(deps: NightDeps): ReturnType<typeof defineWorkflow>;   // defineWorkflow: scan → per-task (plan → solve → verify) → report
export function createNightRunner(opts: { checkpointFile: string; runStorePath: string; deps: NightDeps }): AgentWorkflowRunner;
```

- [ ] **Step 1: Failing test** - with fake deps (one issue, solver fixes it) the workflow returns `fixed: ["<key>"]` and writes a checkpoint event for each superstep (checkpoint saver called >= 3 times); with zero issues it returns `fixed: []`, still writes the report, and does not throw.
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement** - follow `examples/cookbook/39-crash-safe-workflow` and 41 for store wiring; checkpoint saver: write tmp file then rename.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add durable night workflow"`.

---

### Task 12: Crash-resume test (the pull-the-plug proof)

**Files:**
- Create: `tests/crash-resume.test.ts`
- Modify: `src/main.ts` (flags `--resume`, `--checkpoint <file>`, `--dry-run`)

**Interfaces:**
- Consumes: `createNightRunner`, fake-Tirion fixture (slow on task 2).
- Produces: a repeatable test = the demo's plug test in miniature.

- [ ] **Step 1: Write the failing test** - spawn `npx tsx src/main.ts --dry-run --checkpoint tmp/ckpt.json` with fixture that sleeps 30s on the second issue; poll the run log until `solving <key2>`; `child.kill("SIGKILL")` (Windows: `taskkill /F /PID`); restart with `--resume --checkpoint tmp/ckpt.json`; wait for exit; assert `<key1>` appears in `fixed` once and the solver log for `<key1>` has exactly 1 entry.
- [ ] **Step 2: Run** - Expected: FAIL (no --resume yet).
- [ ] **Step 3: Implement** resume: load checkpoint JSON, `runner.resume(workflow, input, { checkpoint })`; on Windows use `taskkill`.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "prove crash resume without repeated work"`.

---

### Task 13: Nightly scheduler tick and heartbeat

**Files:**
- Create: `src/scheduler.ts`
- Modify: `src/main.ts` (`tick` subcommand)
- Test: `tests/scheduler.test.ts`

**Interfaces:**
- Produces (exact):

```ts
export interface TickResult { due: boolean; ran: boolean; lastRunAt: string; }
export async function tick(dir: string, now: string): Promise<TickResult>;
```

- [ ] **Step 1: Failing test** - two ticks with pinned clock (before and after `lastRunAt + 24h`): first `due: false`, second `due: true, ran: true`; the run store file exists; a third tick same night `due: false` (epoch dedupe).
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement** - `SqliteDurableRunStore` + `DurableRunDueTaskScheduler` + `DurableRunWorker` per `docs/public-docs/how-to/workflows/schedule-a-nightly-agent.md`; schedule file `nightly.schedule.json` with `scheduleId: "night-crew"`, cadence `daily`; every tick writes a heartbeat line.
- [ ] **Step 4: Run** - Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add nightly tick"`.

---

### Task 14: End-to-end dry run with stand-in Tirion

**Files:**
- Create: `scripts/dry-run.ps1` (or `.mjs`)
- Test: manual acceptance checklist

- [ ] **Step 1: Script** - clones target to a temp dir, sets `TIRION_CMD` stand-in that applies a canned patch, runs `npm run night -- --dry-run --max-tasks 2`.
- [ ] **Step 2: Run it** - Expected: 2 tasks fixed, morning report written, `runs/<date>.jsonl` has scan/solve/verify/report lines, no PRs opened (dry run).
- [ ] **Step 3: Kill and resume once by hand** - Expected: no repeated task.
- [ ] **Step 4: Commit** `git commit -m "add e2e dry run"`.

---

### Task 15: Submission polish

**Files:**
- Modify: `README.md`, `.env.example`
- Create: `docs/demo-script.md`

- [ ] **Step 1: README** - what the crew does, architecture diagram (text), setup, env, how to run a night, crash-safety explanation, other AI tools used.
- [ ] **Step 2: Demo script** - 3-minute shot list: Tirion building (10-20s), SonarQube issues (20s), night run log scrolling (30s), kill + restart (40s), morning report (30s), close.
- [ ] **Step 3: Real night** - configure real models, start the 6h unattended run before Dec 22 night, save log.
- [ ] **Step 4: Submit** - repo link, SonarQube project link (gate green on main of the crew repo), video, feedback form, social posts.
