import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { LogEntry } from "./types.js";

export interface RunLog {
  append(e: Omit<LogEntry, "ts">): Promise<void>;
  heartbeat(step: string): Promise<void>;
}

export function createRunLog(file: string, now: () => Date = () => new Date()): RunLog {
  async function write(entry: LogEntry): Promise<void> {
    await mkdir(dirname(file), { recursive: true });
    await appendFile(file, JSON.stringify(entry) + "\n", "utf8");
  }
  return {
    append: (e) => write({ ts: now().toISOString(), ...e }),
    heartbeat: (step) => write({ ts: now().toISOString(), step, status: "heartbeat" })
  };
}
