import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const child = fileURLToPath(new URL("./fixtures/night-child.ts", import.meta.url));

interface Entry {
  step: string;
  task?: string;
  status: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function entries(file: string): Promise<Entry[]> {
  let text = "";
  try {
    text = await readFile(file, "utf8");
  } catch {
    return [];
  }
  return text
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Entry];
      } catch {
        return []; // a line still being written
      }
    });
}

async function waitFor(file: string, pred: (e: Entry) => boolean, timeoutMs: number): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if ((await entries(file)).some(pred)) return;
    await sleep(100);
  }
  throw new Error(`timed out waiting for an entry in ${file}`);
}

function startChild(args: string[], cwd: string): ChildProcess {
  return spawn(process.execPath, ["--import", "tsx", child, ...args], { cwd, stdio: "ignore" });
}

const exited = (p: ChildProcess) => new Promise<number | null>((resolve) => p.on("exit", (code) => resolve(code)));

const count = (log: Entry[], task: string, status: string) =>
  log.filter((e) => e.step === "solve" && e.task === task && e.status === status).length;

describe("crash resume", () => {
  it(
    "resumes without repeating finished work after a kill",
    { timeout: 90_000 },
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "crash-"));
      const checkpoint = join(dir, "ckpt.json");
      const logFile = join(dir, "run.jsonl");

      // First process: task 1 finishes, task 2 hangs in the solver.
      const first = startChild([checkpoint, logFile, "--slow"], process.cwd());
      await waitFor(logFile, (e) => e.step === "solve" && e.task === "AY2" && e.status === "started", 45_000);
      first.kill();
      await exited(first);

      // Second process: resume from the last checkpoint.
      const second = startChild([checkpoint, logFile, "--resume"], process.cwd());
      const code = await exited(second);
      expect(code).toBe(0);

      const log = await entries(logFile);
      expect(count(log, "AY1", "started")).toBe(1);
      expect(count(log, "AY1", "done")).toBe(1);
      expect(count(log, "AY2", "done")).toBe(1);
    }
  );
});
