// End-to-end dry run, fully offline:
// - a local stub of the SonarQube Web API
// - a stand-in Tirion (makes a real small diff) through TIRION_CMD
// - a stand-in planner through PLANNER_CMD
// Runs the real workflow, solver, verifier and report against a copy of the target repo.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const crewDir = process.cwd();
const targetSrc = join(crewDir, "..", "nightshift-target");
if (!existsSync(targetSrc)) {
  console.error(`dry-run: expected the target repo at ${targetSrc}`);
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "night-e2e-"));
const target = join(work, "target");
cpSync(targetSrc, target, { recursive: true });

const issues = [
  { key: "E1", rule: "typescript:S1481", severity: "MAJOR", component: "t:src/fines.ts", line: 3, message: "unused variable" },
  { key: "E2", rule: "typescript:S1481", severity: "MAJOR", component: "t:src/server.ts", line: 4, message: "unused variable" }
];

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/api/issues/search" && url.searchParams.get("issues")) {
    res.end(JSON.stringify({ issues: [{ status: "CLOSED" }] }));
  } else if (url.pathname === "/api/issues/search") {
    res.end(JSON.stringify({ issues }));
  } else if (url.pathname === "/api/qualitygates/project_status") {
    res.end(JSON.stringify({ projectStatus: { status: "OK" } }));
  } else {
    res.statusCode = 404;
    res.end("{}");
  }
});
await new Promise((resolve) => server.listen(0, resolve));
const port = server.address().port;

rmSync(join(crewDir, "runs"), { recursive: true, force: true });

const child = spawn(process.execPath, ["--import", "tsx", "src/main.ts", "--dry-run", "--max-tasks", "2"], {
  cwd: crewDir,
  env: {
    ...process.env,
    SONAR_HOST_URL: `http://localhost:${port}`,
    SONAR_TOKEN: "stub",
    SONAR_PROJECT_KEY_TARGET: "stub",
    TARGET_REPO_DIR: target,
    TIRION_CMD: `node ${join(crewDir, "scripts", "fake-tirion.mjs")}`,
    PLANNER_CMD: `node ${join(crewDir, "scripts", "fake-planner.mjs")}`
  },
  stdio: "inherit"
});
const code = await new Promise((resolve) => child.on("exit", resolve));
server.close();

if (code !== 0) {
  console.error(`dry-run: main exited with ${code}`);
  process.exit(code ?? 1);
}

const day = new Date().toISOString().slice(0, 10);
const tasks = JSON.parse(readFileSync(join(crewDir, "runs", `tasks-${day}.json`), "utf8"));
const fixed = tasks.filter((t) => t.status === "fixed").length;
if (fixed !== 2) {
  console.error(`dry-run: expected 2 fixed tasks, got ${fixed} (${JSON.stringify(tasks.map((t) => t.status))})`);
  process.exit(1);
}
if (!existsSync(join(crewDir, "runs", `${day}-morning-report.md`))) {
  console.error("dry-run: no morning report");
  process.exit(1);
}

rmSync(work, { recursive: true, force: true });
console.log(`dry-run ok: ${fixed} tasks fixed, morning report written`);
