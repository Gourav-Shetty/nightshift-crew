import type { Task } from "./types.js";

export function renderMorningReport(
  tasks: Task[],
  gate: { before: string; after: string },
  startedAt: string,
  endedAt: string
): string {
  const fixed = tasks.filter((t) => t.status === "fixed");
  const parked = tasks.filter((t) => t.status === "needs-you");
  const failed = tasks.filter((t) => t.status === "failed");
  const hours = ((Date.parse(endedAt) - Date.parse(startedAt)) / 3_600_000).toFixed(1);

  const lines: string[] = ["# Morning report", ""];
  lines.push(`Ran ${hours} hours. Quality gate: ${gate.before} → ${gate.after}.`, "");

  lines.push(`## Fixed (${fixed.length})`);
  if (fixed.length === 0) lines.push("- nothing fixed tonight");
  for (const t of fixed) {
    lines.push(`- ${t.issue.key} ${t.issue.rule} in ${t.issue.file} → PR #${t.pr ?? "?"}`);
  }
  lines.push("");

  if (failed.length > 0) {
    lines.push(`## Failed (${failed.length})`);
    for (const t of failed) lines.push(`- ${t.issue.key}: ${t.note ?? "unknown failure"}`);
    lines.push("");
  }

  if (parked.length > 0) {
    lines.push(`## Needs you (${parked.length})`);
    for (const t of parked) lines.push(`- ${t.issue.key}: ${t.note ?? "check its branch"}`);
    lines.push("");
  }

  return lines.join("\n");
}

export async function postToDiscord(
  webhookUrl: string,
  content: string,
  http: typeof fetch = fetch
): Promise<void> {
  const res = await http(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content })
  });
  if (!res.ok) throw new Error(`discord webhook failed with ${res.status}`);
}
