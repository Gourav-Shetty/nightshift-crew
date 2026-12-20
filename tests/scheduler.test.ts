import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { omegaDurableTaskScheduleRunKey, type OmegaDurableTaskDueRunQueuePort } from "@future-agi/omega-core";
import { describe, expect, it } from "vitest";
import { tick } from "../src/scheduler.js";

async function tmpDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "tick-"));
}

function recordingPort(): { port: OmegaDurableTaskDueRunQueuePort; keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    port: {
      queueDueTask: async (plan) => {
        keys.push(omegaDurableTaskScheduleRunKey(plan));
        return true;
      }
    }
  };
}

describe("tick", () => {
  it("creates the schedule file on first tick and is not due before 24h", async () => {
    const dir = await tmpDir();
    const { port } = recordingPort();
    const result = await tick(dir, "2026-12-20T22:00:00.000Z", port);
    expect(result.due).toBe(false);
    expect(result.ran).toBe(false);
    const schedule = JSON.parse(await readFile(join(dir, "nightly.schedule.json"), "utf8"));
    expect(schedule.scheduleId).toBe("night-crew");
    expect(schedule.cadence).toBe("daily");
    const heartbeat = await readFile(join(dir, "runs", "2026-12-20.jsonl"), "utf8");
    expect(heartbeat).toContain('"status":"heartbeat"');
  });

  it("is due after 24h and keeps the same epoch key for the same night", async () => {
    const dir = await tmpDir();
    const { port, keys } = recordingPort();
    await tick(dir, "2026-12-20T22:00:00.000Z", port);
    const due1 = await tick(dir, "2026-12-21T22:00:01.000Z", port);
    const due2 = await tick(dir, "2026-12-21T23:30:00.000Z", port);
    expect(due1.due).toBe(true);
    expect(due2.due).toBe(true);
    expect(keys.length).toBeGreaterThanOrEqual(2);
    // Same night = same run key, so the real queue refuses the second one.
    expect(keys.at(-1)).toBe(keys.at(-2));
  });

  it("does not move lastRunAt when nothing actually ran", async () => {
    const dir = await tmpDir();
    const { port } = recordingPort();
    await tick(dir, "2026-12-20T22:00:00.000Z", port);
    const result = await tick(dir, "2026-12-21T22:00:01.000Z", port);
    expect(result.lastRunAt).toBe("2026-12-20T22:00:00.000Z");
  });
});
