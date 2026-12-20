import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { JsonValue } from "@future-agi/omega-core";
import { planFix } from "./agents/planner.js";
import { pickNext, rankIssues } from "./agents/scout.js";
import { solve } from "./agents/solver.js";
import { verify, verifyWithRetries } from "./agents/verifier.js";
import { branchName, findOpenPR, pushBranch, type RunCmd } from "./github.js";
import { createRunLog } from "./log.js";
import { postToDiscord, renderMorningReport } from "./report.js";
import { fetchIssues, fetchIssueStatus, fetchQualityGate, type SonarConfig } from "./sonar.js";
import { runTirion } from "./tirion.js";
import type { SonarIssue, Task } from "./types.js";
import { buildNightWorkflow, createNightRunner, type NightDeps, type NightOutput } from "./workflow.js";

export interface Flags {
  resume: boolean;
  checkpoint: string;
  dryRun: boolean;
  maxTasks: number;
  tick: boolean;
}

export function parseFlags(argv: string[]): Flags {
  const flags: Flags = { resume: false, checkpoint: join("runs", "checkpoint.json"), dryRun: false, maxTasks: 5, tick: argv[0] === "tick" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--resume") flags.resume = true;
    else if (a === "--dry-run") flags.dryRun = true;
    else if (a === "--checkpoint") flags.checkpoint = argv[++i] ?? flags.checkpoint;
    else if (a === "--max-tasks") flags.maxTasks = Number(argv[++i] ?? flags.maxTasks);
  }
  return flags;
}

const run: RunCmd = (cmd, args, cwd) =>
  new Promise((resolve) => {
    execFile(cmd, args, { cwd, shell: process.platform === "win32" }, (err, stdout) => {
      const code = err && typeof err.code === "number" ? err.code : err ? 1 : 0;
      resolve({ code, stdout: String(stdout) });
    });
  });

const toJson = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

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
  const model = OMEGA_MODEL ?? "openai:gpt-4o-mini";
  const tirionCommand = TIRION_CMD ? TIRION_CMD.split(" ") : undefined;
  const day = new Date().toISOString().slice(0, 10);
  const log = createRunLog(join("runs", `${day}.jsonl`));
  const tasksFile = join("runs", "tasks.json");
  const tasks: Task[] = existsSync(tasksFile) ? (JSON.parse(await readFile(tasksFile, "utf8")) as Task[]) : [];
  const taken = new Set(
    tasks.filter((t) => t.status === "fixed" || t.status === "needs-you").map((t) => t.issue.key)
  );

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
        solve: () => solve(plan, { repoDir: targetDir, tirion: (o) => runTirion({ ...o, command: tirionCommand }), run }),
        verify: () =>
          verify(plan, {
            repoDir: targetDir,
            runTest,
            issueStatus: () => fetchIssueStatus(sonar, plan.issueKey),
            gate: () => fetchQualityGate(sonar, branchName(plan.issueKey))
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
      await pushBranch(run, targetDir, branch);
      const pr = await run(
        "gh",
        [
          "pr", "create",
          "--head", branch,
          "--title", `night: fix ${plan.issueKey}`,
          "--body", `Automated fix for ${plan.rule} in ${plan.file}.\n\n${plan.approach}\n\nAcceptance: ${plan.acceptance.join("; ")}.`
        ],
        targetDir
      );
      const match = pr.stdout.match(/\d+/);
      return match ? Number(match[0]) : null;
    },
    gate: () => fetchQualityGate(sonar, "main")
  };

  const graph = buildNightWorkflow(deps);
  const runner = createNightRunner({ checkpointFile: flags.checkpoint, deps });
  const gateBefore = await deps.gate();
  const startedAt = new Date().toISOString();

  let resume = flags.resume;
  let processed = 0;
  let issue: SonarIssue | null = null;
  while (processed < flags.maxTasks) {
    let result;
    if (resume && existsSync(flags.checkpoint)) {
      const checkpoint = JSON.parse(await readFile(flags.checkpoint, "utf8"));
      issue = (checkpoint.state.input as { issue: SonarIssue }).issue;
      result = await runner.resume(graph.workflow, { input: checkpoint.state.input }, { checkpoint });
      resume = false;
    } else {
      const next = pickNext(rankIssues(await fetchIssues(sonar)), taken);
      if (!next) {
        await log.heartbeat("backlog empty");
        break;
      }
      taken.add(next.key);
      issue = next;
      result = await runner.run(graph.workflow, { input: toJson({ issue: next, dryRun: flags.dryRun }) });
    }
    const out = result.output as unknown as NightOutput;
    const status = out.fixed.length > 0 ? "fixed" : "needs-you";
    const existing = tasks.find((t) => t.issue.key === issue!.key);
    if (existing) existing.status = status;
    else tasks.push({ issue: issue!, status, attempts: 1 });
    await mkdir("runs", { recursive: true });
    await writeFile(tasksFile, JSON.stringify(tasks, null, 2));
    await log.append({ step: "night", task: issue!.key, status, detail: `run ${result.id} ${result.status}` });
    processed++;
  }

  const gateAfter = await deps.gate();
  const report = renderMorningReport(tasks, { before: gateBefore, after: gateAfter }, startedAt, new Date().toISOString());
  await mkdir("runs", { recursive: true });
  await writeFile(join("runs", `${day}-morning-report.md`), report);
  if (DISCORD_WEBHOOK_URL) await postToDiscord(DISCORD_WEBHOOK_URL, report.slice(0, 1900));
  console.log(report);
}

if (process.argv[1] === import.meta.filename) await main();
