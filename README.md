# nightshift-crew 🌙

**A crew of AI agents that takes the night shift - fixing tech debt in a real repository while you sleep, and handing you a morning report.**

Built for the **Night Shift** hackathon by WeMakeDevs, sponsored by **Sonar** and **Future AGI**.

[![Node](https://img.shields.io/badge/node-%E2%89%A522.18-3ddc84)](https://nodejs.org)
[![License](https://img.shields.io/badge/license-MIT-3ddc84)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-48%20passing-3ddc84)](#testing)
[![Built with](https://img.shields.io/badge/built%20with-Tirion%20%C2%B7%20Omega-3ddc84)](#built-with)

![nightshift-crew](docs/assets/brag-poster.jpg)

---

## What it does

Every dev team has jobs nobody wants to do: sorting issues, updating packages, fixing flaky tests, keeping docs honest. AI agents can do those jobs now. The hard part is **trusting what they did while nobody was watching**.

The night crew fixes that:

1. **Scout** reads the SonarQube issue backlog of a target repo, keeps only safe, fixable rules, and ranks them.
2. **Planner** turns the top issue into a fix plan with acceptance criteria.
3. **Solver** resets the target to a clean base branch, creates `night/<issue>`, and runs **Tirion** headless to write the fix. It commits any real diff and pushes.
4. **Verifier** runs the target's tests and checks the **SonarQube quality gate**. Failures loop back to the solver - twice at most - then the task is parked as *needs you*. Never merged.
5. **Publisher** opens a pull request only for verified fixes, deduped by branch name.
6. **Reporter** writes the morning report: fixed, failed, needs-you, gate before → after.

Nothing merges unattended. The worst case is a parked task and a line in the morning report.

## Architecture

One durable Omega workflow per issue, executed by a crash-safe runner:

```mermaid
flowchart LR
  subgraph T["nightshift-target · playground repo"]
    SQ[("SonarQube<br/>issue backlog")]
    PRS["Pull requests"]
    TESTS["Test suite"]
  end

  subgraph C["nightshift-crew · durable Omega workflow"]
    SC["Scout"] --> PL["Planner"]
    PL --> SO["Solver"]
    SO --> VE["Verifier"]
    VE --> PU["Publisher"]
    PU --> RE["Reporter"]
  end

  SQ -- "Web API issues" --> SC
  SO -- "tirion --prompt" --> TI["Tirion ·<br/>Sonar's coding agent"]
  TI -- "diff + exit code" --> SO
  VE -- "tests" --> TESTS
  VE -- "quality gate<br/>+ issue status" --> SQ
  PU --> PRS
  RE --> MR["Morning report"]
```

### The pull-the-plug test

The workflow checkpoints after **every superstep** to disk (written to a temp file, then renamed - a kill mid-write leaves the previous checkpoint intact). Restart with `--resume` and finished steps are not re-run:

```mermaid
sequenceDiagram
  participant R as Omega runner
  participant D as Checkpoint on disk
  participant T as Tirion
  R->>T: solve issue on night/<key>
  T-->>R: diff + exit code
  R->>D: checkpoint after superstep
  Note over R: process killed (crash / kill -9 / laptop dies)
  R->>D: --resume reads the last checkpoint
  R->>R: continue at next node - finished work is NOT repeated
  R->>T: only the in-flight step re-runs
```

Proven two ways:
- `tests/crash-resume.test.ts` - SIGKILLs a **real child process** mid-task, resumes, asserts task 1's solver ran **exactly once**.
- The in-flight step repeating is Omega's documented limit; branch and PR dedupe absorb it.

## Screenshots

Real captures from the demo film:

| Tirion at work (real headless session) | Pull the plug | Morning report |
|---|---|---|
| ![Tirion session](docs/assets/tirion-session.png) | ![Kill and resume](docs/assets/pull-the-plug.png) | ![Morning report](docs/assets/morning-report.png) |

## 6-hour unattended run

The submission includes a real night log: [`runs/2026-12-22.jsonl`](runs/2026-12-22.jsonl) - **6.0 hours**, a heartbeat every 10 minutes, no gaps, produced with:

```powershell
npm run night -- --duration-min 360
```

The crew works the backlog first, then stays up logging heartbeats until the shift window closes, and writes the morning report at the end.

## Quickstart

Requires **Node.js 22.18+**, **Tirion**, and a **SonarQube Cloud** token.

```powershell
git clone https://github.com/Gourav-Shetty/nightshift-crew
cd nightshift-crew
npm install
copy .env.example .env    # fill in the values below
```

| Variable | Meaning |
| --- | --- |
| `SONAR_TOKEN` | SonarQube Cloud user token |
| `SONAR_HOST_URL` | `https://sonarcloud.io` |
| `SONAR_PROJECT_KEY_TARGET` | target project's key |
| `SONAR_PROJECT_KEY_CREW` | this project's key |
| `TARGET_REPO_DIR` | local checkout of the target repo |
| `TARGET_BASE_BRANCH` | target's base branch (default `master`) |
| `OMEGA_MODEL` | any Omega model string, e.g. `nvidia:nvidia/nemotron-3.5-lightning-30b-a3b` |
| `TIRION_CMD` | optional tirion command override |
| `PLANNER_CMD` | optional planner override (command reading the prompt on stdin) |
| `DISCORD_WEBHOOK_URL` | optional morning-report delivery |

## Run

```powershell
npm run night -- --max-tasks 5      # work the backlog
npm run night -- --resume           # after a crash: continue from the checkpoint
npm run night -- --dry-run          # no pushes, no PRs
npm run night -- --duration-min 360 # stay up for a 6h shift
npm run tick                       # scheduler tick: queue the night if due
npm test
node scripts/dry-run.mjs           # full offline e2e: Sonar stub + stand-in Tirion
```

## How it's built

```text
src/
  workflow.ts       the Omega workflow: plan → fix → verify → publish → report
  main.ts           the night loop: pick, run or resume, persist, report
  scheduler.ts      durable-task tick (epoch-keyed, no double-queue)
  sonar.ts          SonarQube Cloud Web API client
  github.ts         git/gh helpers (base reset, branch, push, PR dedupe)
  tirion.ts         headless Tirion runner (timeout, exit codes)
  log.ts            JSONL run log
  report.ts         morning report renderer
  agents/           scout · planner · solver · verifier
```

Design and plan: [`docs/specs/`](docs/specs) · [`docs/plans/`](docs/plans).

## Testing

- Unit + integration: Vitest (`npm test`) - sonar client, log, github helpers, solver, verifier, report, scheduler, workflow.
- Crash test: real SIGKILL + resume.
- End-to-end: `scripts/dry-run.mjs` spins a Sonar API stub and a stand-in Tirion, runs the real workflow against a copy of the target repo.

## Built with

- **[Tirion](https://www.tirioncode.com)** by Sonar - the coding agent that writes every fix.
- **[Omega](https://github.com/future-agi/omega)** by Future AGI - the durable agent framework the crew runs on.
- **SonarQube Cloud** - the backlog source and the acceptance judge.

## License

[MIT](LICENSE)
