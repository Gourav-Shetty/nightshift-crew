import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRunLog } from "./log.js";
import {
  createOmega,
  DurableRunController,
  DurableRunDueTaskScheduler,
  DurableRunWorker,
  runDueOmegaDurableTaskSchedules,
  SqliteDurableRunStore,
  type DurableRunRecord,
  type OmegaDurableTaskDueRunQueuePort,
  type OmegaDurableTaskSchedule
} from "@future-agi/omega-core";

export interface TickResult {
  due: boolean;
  ran: boolean;
  lastRunAt: string;
}

const SCHEDULE_FILE = "nightly.schedule.json";

function defaultSchedule(now: string): OmegaDurableTaskSchedule {
  return { scheduleId: "night-crew", taskId: "night-shift", cadence: "daily", lastRunAt: now };
}

/**
 * Move lastRunAt to the due time of the newest night that ran (Omega's own
 * recipe 41 pattern: nothing updates the schedule for you).
 */
function advanceSchedule(file: string, current: OmegaDurableTaskSchedule, runs: readonly DurableRunRecord[]): string {
  const dueTimes = runs
    .filter((run) => run.metadata?.durableTaskScheduleId === current.scheduleId)
    .map((run) => run.metadata?.durableTaskScheduleDueState as { nextRunAt?: string })
    .flatMap((state) => (state?.nextRunAt !== undefined ? [state.nextRunAt] : []))
    .sort();
  const newest = dueTimes.at(-1);
  if (newest === undefined || newest <= (current.lastRunAt ?? "")) return current.lastRunAt ?? "";
  writeFileSync(file, `${JSON.stringify({ ...current, lastRunAt: newest }, null, 2)}\n`);
  return newest;
}

/**
 * One scheduler tick: queue tonight's run if due (epoch-keyed, so ticks in the
 * same night never double-queue), drain what is queued, advance lastRunAt.
 */
export async function tick(
  dir: string,
  now: string,
  queuePort?: OmegaDurableTaskDueRunQueuePort
): Promise<TickResult> {
  const scheduleFile = join(dir, SCHEDULE_FILE);
  if (!existsSync(scheduleFile)) {
    writeFileSync(scheduleFile, `${JSON.stringify(defaultSchedule(now), null, 2)}\n`);
  }
  const current = JSON.parse(readFileSync(scheduleFile, "utf8")) as OmegaDurableTaskSchedule;
  const store = await SqliteDurableRunStore.open(join(dir, "runs.sqlite"));
  try {
    const app = createOmega({});
    const controller = new DurableRunController({ runtime: app.runtime, store });
    const queue =
      queuePort ??
      new DurableRunDueTaskScheduler({
        controller,
        resolveRun: (plan) => ({
          agent: {
            id: "night-shift",
            name: "Night shift",
            instructions: `Run the night shift due at ${plan.dueState.nextRunAt ?? now}.`,
            model: process.env.OMEGA_MODEL ?? "openai:gpt-4o-mini",
            tools: []
          },
          input: { input: `night-shift ${now}` }
        })
      });
    const receipt = await runDueOmegaDurableTaskSchedules({ schedules: [current], queue, now });
    const drained = await new DurableRunWorker({ controller, workerId: "night-crew" }).run();
    await createRunLog(join(dir, "runs", `${now.slice(0, 10)}.jsonl`)).heartbeat("tick");
    const lastRunAt = advanceSchedule(scheduleFile, current, drained.runs);
    const record = receipt.records[0];
    return {
      due: record !== undefined && record.dueReason !== "not_due",
      ran: drained.runs.length > 0,
      lastRunAt
    };
  } finally {
    store.close();
  }
}
