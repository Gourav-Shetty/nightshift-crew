import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { JsonValue } from "@future-agi/omega-core";
import { planFix } from "./agents/planner.js";
import { pickNext, rankIssues } from "./agents/scout.js";
import { solve } from "./agents/solver.js";
import { verify, verifyWithRetries } from "./agents/verifier.js";
import { branchName, findOpenPR, type RunCmd } from "./github.js";
import { createRunLog } from "./log.js";
import { postToDiscord, renderMorningReport } from "./report.js";
import { fetchIssues, fetchQualityGate, type SonarConfig } from "./sonar.js";
import { runTirion } from "./tirion.js";
import type { SonarIssue, Task } from "./types.js";
import { buildNightWorkflow, createNightRunner, type NightDeps, type NightOutput } from "./workflow.js";

export interface Flags {
  resume: boolean;
  checkpoint: string;
  dryRun: boolean;
  maxTasks: number;
  tick: boolean;
  durationMin: number;
}

export function parseFlags(argv: string[]): Flags {
  const flags: Flags = {
    resume: false,
    checkpoint: join("runs", "checkpoint.json"),
    dryRun: false,
    maxTasks: 5,
    tick: argv[0] === "tick",
    durationMin: 0
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--resume") flags.resume = true;
    else if (a === "--dry-run") flags.dryRun = true;
    else if (a === "--checkpoint") flags.checkpoint = argv[++i] ?? flags.checkpoint;
    else if (a === "--max-tasks") {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0) flags.maxTasks = n;
    } else if (a === "--duration-min") {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0) flags.durationMin = n;
    }
  }
  return flags;
}

// npm is npm.cmd on Windows and needs a shell; git/gh are .exe and must NOT go through cmd.exe
// (cmd mangles arguments such as commit messages containing parentheses).
const needsShell = (cmd: string) => process.platform === "win32" && cmd.toLowerCase().includes("npm");

const run: RunCmd = (cmd, args, cwd) =>
  new Promise((resolve) => {
    execFile(cmd, args, { cwd, shell: needsShell(cmd) }, (err, stdout, stderr) => {
      const code = err && typeof err.code === "number" ? err.code : err ? 1 : 0;
      // stderr is folded in: it is where git and gh put their error text
      resolve({ code, stdout: String(stdout) + String(stderr ?? "") });
    });
  });

const toJson = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const runWithStdin = (command: string[], stdin: string) =>
  new Promise<{ code: number; stdout: string }>((resolve) => {
    const child = spawn(command[0]!, command.slice(1), { shell: process.platform === "win32" });
    let out = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString()));
    child.on("close", (code) => resolve({ code: code ?? 1, stdout: out }));
    child.stdin.end(stdin);
  });

async function main(): Promise<void> {
  try {
    process.loadEnvFile();
  } catch {
    // no .env file: rely on the environment
  }
  const flags = parseFlags(process.argv.slice(2));
  if (flags.tick) {
    const { tick } = await import("./scheduler.js");
    const result = await tick(process.cwd(), new Date().toISOString());
    console.log(`tick: due=${result.due} ran=${result.ran} lastRunAt=${result.lastRunAt}`);
    return;
  }
  const {
    SONAR_TOKEN,
    SONAR_HOST_URL,
    SONAR_PROJECT_KEY_TARGET,
    TARGET_REPO_DIR,
    TARGET_BASE_BRANCH,
    OMEGA_MODEL,
    DISCORD_WEBHOOK_URL,
    TIRION_CMD,
    PLANNER_CMD
  } = process.env;
  if (!SONAR_TOKEN || !SONAR_PROJECT_KEY_TARGET || !TARGET_REPO_DIR) {
    throw new Error("set SONAR_TOKEN, SONAR_PROJECT_KEY_TARGET and TARGET_REPO_DIR (in .env or the environment)");
  }
  const sonar: SonarConfig = {
    hostUrl: SONAR_HOST_URL ?? "https://sonarcloud.io",
    token: SONAR_TOKEN,
    projectKey: SONAR_PROJECT_KEY_TARGET
  };
  const targetDir = TARGET_REPO_DIR;
  const baseBranch = TARGET_BASE_BRANCH ?? "master";
  const model = OMEGA_MODEL ?? "openai:gpt-4o-mini";
  const tirionCommand = TIRION_CMD ? TIRION_CMD.split(" ") : undefined;
  const day = new Date().toISOString().slice(0, 10);
  const log = createRunLog(join("runs", `${day}.jsonl`));
  const tasksFile = join("runs", `tasks-${day}.json`);
  const tasks: Task[] = existsSync(tasksFile) ? (JSON.parse(await readFile(tasksFile, "utf8")) as Task[]) : [];
  const taken = new Set(
    tasks.filter((t) => t.status === "fixed" || t.status === "needs-you").map((t) => t.issue.key)
  );
  await mkdir("runs", { recursive: true });
  await log.append({ step: "night", status: "started", detail: `duration ${flags.durationMin} min, max ${flags.maxTasks} tasks` });

  // SonarQube Cloud analyzes a pushed branch asynchronously: poll a few times before failing closed.
  const gateFor = async (branch: string): Promise<"OK" | "ERROR" | "NONE"> => {
    for (let i = 0; i < 3; i++) {
      try {
        const g = await fetchQualityGate(sonar, branch);
        if (g !== "NONE") return g;
      } catch {
        // network hiccup: keep polling, fail closed at the end
      }
      if (i < 2) await sleep(20_000);
    }
    return "NONE";
  };

  const runTest = async (dir: string) => {
    const res = await run("npm", ["test"], dir);
    return { ok: res.code === 0, output: res.stdout };
  };

  const deps: NightDeps = {
    log,
    plan: async (issue) => {
      const content = await readFile(join(targetDir, issue.file), "utf8");
      const runner = PLANNER_CMD
        ? async ({ prompt }: { prompt: string }) =>
            (await runWithStdin(PLANNER_CMD.split(" "), prompt)).stdout.trim()
        : undefined;
      return planFix(issue, content, model, runner);
    },
    work: async (plan) => {
      const outcome = await verifyWithRetries(plan, {
        solve: () =>
          solve(plan, {
            repoDir: targetDir,
            base: baseBranch,
            push: !flags.dryRun,
            tirion: (o) => runTirion({ ...o, command: tirionCommand }),
            run
          }),
        verify: () =>
          verify(plan, {
            repoDir: targetDir,
            runTest,
            // SonarQube Cloud automatic analysis only covers the default branch and PRs:
            // a pushed night branch has no gate of its own before its PR exists.
            gate: () => gateFor(baseBranch)
          }),
        maxAttempts: 2
      });
      return { ...outcome, branch: branchName(plan.issueKey) };
    },
    publish: async (plan) => {
      if (flags.dryRun) return null;
      const branch = branchName(plan.issueKey);
      const existing = await findOpenPR(run, targetDir, branch);
      if (existing !== null) return existing;
      const bodyFile = resolve("runs", `pr-${plan.issueKey}.md`);
      await writeFile(
        bodyFile,
        `Automated fix for ${plan.rule} in ${plan.file}.\n\n${plan.approach}\n\nAcceptance: ${plan.acceptance.join("; ")}.\n`
      );
      const pr = await run(
        "gh",
        [
          "pr", "create",
          "--head", branch,
          "--base", baseBranch,
          "--title", `night: fix ${plan.issueKey}`,
          "--body-file", bodyFile
        ],
        targetDir
      );
      if (pr.code !== 0) throw new Error(`gh pr create failed: ${pr.stdout.slice(0, 300)}`);
      const match = pr.stdout.match(/\d+/);
      return match ? Number(match[0]) : null;
    },
    gate: () => gateFor(baseBranch)
  };

  const graph = buildNightWorkflow(deps);
  const runner = createNightRunner({ checkpointFile: flags.checkpoint, deps });
  const gateBefore = await deps.gate();
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  let resume = flags.resume;
  let processed = 0;
  try {
    while (processed < flags.maxTasks) {
      let issueNow: SonarIssue | null = null;
      try {
        let result;
        if (resume && existsSync(flags.checkpoint)) {
          const checkpoint = JSON.parse(await readFile(flags.checkpoint, "utf8"));
          issueNow = (checkpoint.state.input as { issue: SonarIssue }).issue;
          taken.add(issueNow.key);
          result = await runner.resume(graph.workflow, { input: checkpoint.state.input }, { checkpoint });
          resume = false;
        } else {
          const next = pickNext(rankIssues(await fetchIssues(sonar)), taken);
          if (!next) {
            await log.heartbeat("backlog empty");
            break;
          }
          taken.add(next.key);
          issueNow = next;
          result = await runner.run(graph.workflow, { input: toJson({ issue: next, dryRun: flags.dryRun }) });
        }
        if (result.status !== "succeeded") {
          throw new Error(`workflow run ${result.status}: ${JSON.stringify(result.output).slice(0, 400)}`);
        }
        const out = result.output as unknown as NightOutput;
        const status = out.fixed.length > 0 ? "fixed" : "needs-you";
        const existing = tasks.find((t) => t.issue.key === issueNow!.key);
        if (existing) existing.status = status;
        else tasks.push({ issue: issueNow!, status, attempts: 1 });
        await writeFile(tasksFile, JSON.stringify(tasks, null, 2));
        await log.append({ step: "night", task: issueNow!.key, status, detail: `run ${result.id} ${result.status}` });
        await rename(flags.checkpoint, `${flags.checkpoint}.done`).catch(() => {});
        processed++;
      } catch (error) {
        if (issueNow) {
          const existing = tasks.find((t) => t.issue.key === issueNow!.key);
          const note = (error instanceof Error ? (error.stack ?? error.message) : String(error)).slice(0, 500);
          if (existing) existing.status = "failed";
          else tasks.push({ issue: issueNow, status: "failed", attempts: 1, note });
          await writeFile(tasksFile, JSON.stringify(tasks, null, 2));
        }
        await log.append({ step: "night", task: issueNow?.key, status: "failed", detail: String(error).slice(0, 500) });
        processed++;
      }
    }

    // Stay up for the rest of the shift so an unattended run covers the window even with an empty backlog.
    const deadline = startMs + flags.durationMin * 60_000;
    while (Date.now() < deadline) {
      await log.heartbeat("idle");
      await sleep(Math.max(1_000, Math.min(10 * 60_000, deadline - Date.now())));
    }
    if (flags.durationMin > 0) await log.heartbeat("shift complete");
  } finally {
    let gateAfter = "NONE";
    try {
      gateAfter = await deps.gate();
    } catch {
      // keep the report even when Sonar is unreachable
    }
    const report = renderMorningReport(
      tasks,
      { before: gateBefore, after: gateAfter },
      startedAt,
      new Date().toISOString()
    );
    await writeFile(join("runs", `${day}-morning-report.md`), report);
    if (DISCORD_WEBHOOK_URL) await postToDiscord(DISCORD_WEBHOOK_URL, report.slice(0, 1900)).catch(() => {});
    console.log(report);
  }
}

if (process.argv[1] === import.meta.filename) await main();
