# nightshift-crew

An AI agent crew that works the night shift: it fixes tech debt in a target repository while you sleep, and hands you a morning report.

Built for the **Night Shift** hackathon (WeMakeDevs, Dec 2026, sponsored by Sonar and Future AGI). Built with **Tirion** (Sonar's coding agent); the agents run on **Omega** (Future AGI's open-source agent framework).

## What it does

Each night, a durable Omega workflow runs a team of role agents against a target repo:

1. **Scout** reads SonarQube issues from the target project and ranks the safe, fixable ones (rule allowlist, severity order, one issue per file).
2. **Planner** turns the top issue into a fix plan with acceptance criteria (tests pass, issue closed, gate not worse).
3. **Solver** hands the plan to Tirion headless (`tirion --prompt ... --prompt-permission-mode fail-on-ask`) on a `night/<issue-key>` branch and commits only when Tirion succeeded and the diff is non-empty.
4. **Verifier** runs the target's tests and re-checks SonarQube (issue must be closed, quality gate must be OK). Failures go back to the solver, max 2 attempts, then the task is parked as *needs you*.
5. **Publisher** opens a PR only for verified fixes (deduped by branch name), and **Reporter** writes `runs/<date>-morning-report.md`: fixed, failed, parked - plus the gate before and after.

Nothing merges unattended. The worst case is a parked task and a line in the morning report.

## Crash safety (the pull-the-plug test)

- `AgentWorkflowRunner` checkpoints after every superstep; each checkpoint is written tmp-file-then-rename, so a kill mid-write leaves the previous one intact.
- Restart with `--resume`: finished supersteps are not re-run, so an already-fixed issue is never fixed twice and no duplicate PR is opened.
- `tests/crash-resume.test.ts` proves it: it kills a real child process mid-task, resumes, and asserts task 1's solver ran exactly once while task 2 finished exactly once.

## Setup

Requires Node.js 22.18+, Tirion, and a SonarQube Cloud token.

```powershell
npm install
copy .env.example .env
```

| Variable | Meaning |
| --- | --- |
| `SONAR_TOKEN` | SonarQube Cloud user token |
| `SONAR_HOST_URL` | `https://sonarcloud.io` |
| `SONAR_PROJECT_KEY_TARGET` | the target project's key |
| `TARGET_REPO_DIR` | local checkout of the target repo |
| `OMEGA_MODEL` | model string, e.g. `openai:gpt-4o-mini` (any Omega provider) |
| `DISCORD_WEBHOOK_URL` | optional, posts the morning report |
| `TIRION_CMD` | optional override of the tirion command |
| `PLANNER_CMD` | optional override of the planner brain (a command that reads the prompt on stdin) |

## Run

```powershell
npm run night -- --max-tasks 5          # one night of work
npm run night -- --resume               # after a crash: continue from the checkpoint
npm run night -- --dry-run              # no pushes, no PRs
npm run tick                           # scheduler tick: queues the night if due
npm test
node scripts/dry-run.mjs               # full e2e offline: sonar stub + stand-in tirion
```

## How it is built

- `src/workflow.ts` - the Omega workflow (`plan -> fix -> verify -> publish -> report`), tools registered on the runtime, checkpoint saver.
- `src/agents/` - scout, planner, solver, verifier.
- `src/sonar.ts`, `src/github.ts`, `src/tirion.ts`, `src/log.ts`, `src/report.ts` - the edges: SonarQube API, gh/git, Tirion, JSONL run log, morning report.
- `src/scheduler.ts` - durable-task tick (epoch-keyed, so ticks in one night never double-queue).
- `src/main.ts` - the night loop: pick, run or resume, persist `runs/tasks.json`, report.

The design is in `docs/specs/`, the plan in `docs/plans/`.

## Other AI tools used

- OpenCode (development environment)

## License

MIT
