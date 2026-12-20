import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createRunLog } from "../src/log.js";

describe("createRunLog", () => {
  it("appends timestamped JSONL entries and heartbeats", async () => {
    const dir = await mkdtemp(join(tmpdir(), "runlog-"));
    const file = join(dir, "run.jsonl");
    const log = createRunLog(file, () => new Date("2026-12-20T00:00:00.000Z"));
    await log.append({ step: "scan", task: "k1", status: "started" });
    await log.append({ step: "solve", task: "k1", status: "ok", detail: "committed" });
    await log.heartbeat("idle");
    const lines = (await readFile(file, "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({
      ts: "2026-12-20T00:00:00.000Z",
      step: "scan",
      task: "k1",
      status: "started"
    });
    expect(lines[2]).toMatchObject({ step: "idle", status: "heartbeat" });
  });
});
