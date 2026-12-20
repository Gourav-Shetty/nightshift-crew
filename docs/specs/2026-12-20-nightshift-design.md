# Night Shift: Tech-Debt Night Crew - Design

## Intent and why

Submission for the Night Shift hackathon (WeMakeDevs, Dec 17-23 2026, sponsored by
Sonar and Future AGI). The event asks for a small team of AI agents that does a boring
developer chore overnight, unattended, crash-safely, built with Tirion and run on Omega.

We build a **tech-debt night crew**: a durable Omega workflow whose agents read
SonarQube issues on a target repo each night, pick safe ones, have Tirion fix them,
verify the fix (tests + SonarQube), and open a PR only when the quality gate passes.
In the morning the user gets a report of what was fixed, what failed, and what needs
them.

Why this chore: it maps 1:1 onto the judges' "Best" pattern - every code change goes
through Tirion, nothing merges until SonarQube passes it, and Omega guarantees the
work keeps going after a crash.

## Goals

- Qualify: public repo with OSS license + README, SonarQube gate green on main branch
  of the submission repo, agents run unattended >= 6 hours with a timestamped log,
  pull-the-plug test passes, demo video <= 3 min, feedback form filled.
- Score: durable run with no repeated finished work after a restart; readable run
  log; SonarQube results drive the agents' decisions; a real, trustable chore.
- Morning report good enough to compete for the Best Morning Report bonus.

## Non-goals

- No web UI, no Slack/Discord bot (markdown report file is enough; a Discord
  webhook is a stretch goal).
- No multi-chore support: one chore, done well.
- No Kubernetes/Terraform chore variants.
- Not a production service: single machine, single worker.

## Anti-goals (would make this a failure even if it "works")

- Faked or backfilled run logs; staged demos.
- Weakening or excluding rules from the quality gate.
- Using employer code, data or secrets.
- Agents that only look multi-agent but where one prompt does everything.

## Constraints

- Windows 11 dev machine (Note: Omega subagent supervision is documented untested on
  Windows; the Tirion-as-worker path must be proven early, WSL fallback if broken).
- Solo participant, 3 days left (Dec 20-23). The 6-hour unattended run must start by
  Dec 22 night at the latest.
- Tirion must be the main build tool (it is installed locally; SonarVortex connected to
  the SonarQube project for the demo).
- Model API budget: keep prompts small; use one mid-tier model.

## Approaches considered

- **A. Durable workflow with role agents as steps (chosen).** `defineWorkflow` graph:
  scout -> planner -> solver -> verifier -> reporter, checkpoint after every
  superstep, cron tick queues the night, restart resumes. Strongest crash-safe story
  and simultaneously satisfies "clear roles that hand work to each other".
- B. Agent society with handoffs (`defineTeam`/`runSociety`). Flashier narrative but
  durability implemented by hand; high risk of repeated work after restart.
- C. Hybrid (durable shell + inner team). Best of both but two systems to debug in
  three days.

A was chosen because it maximizes both 25-point criteria (Omega usage and crash
safety) with the least custom state machinery, and it is what recipes 39/41/52 show.

## Layout (two repos)

1. **nightshift-crew** (submission repo, this one): the agent system.
   SonarQube project: gate must stay green on `main`.
2. **nightshift-target**: a small Node/TS sample app with a passing test suite and a
   deliberate backlog of SonarQube-fixable issues. Its own SonarQube project. The crew
   opens PRs here; the demo shows the issue count dropping and the gate improving.

Rationale: one repo would put the deliberately-bad sample code under the submission's
main-branch quality gate - a self-inflicted qualification risk.

## The crew (roles)

All roles are Omega agents in one workflow; state passes between steps as workflow data.

- **Scout**: queries the SonarQube API (issues search: type CODE_SMELL, severity <= MAJOR,
  no security hotspots), filters to a safe allowlist of rules, ranks by severity/file
  churn, writes `tasks.json` (issue key, rule, file, line, message).
- **Planner**: takes the top task, reads the referenced file(s), writes a fix plan:
  approach, acceptance criteria (tests pass, issue closed, gate not worse).
- **Solver**: runs Tirion headless in a branch of the target repo:
  `tirion --prompt "<plan>" --access workspace-default --timeout ...`, then commits.
  Branch name `night/<issue-key>`; skipped if the branch/PR already exists (idempotency).
- **Verifier**: runs the target's tests, triggers a Sonar scan, re-queries the issue
  (must be closed) and the gate status. On failure: returns findings to the Solver
  (max 2 retries), then parks the task as `needs-you`.
- **Reporter**: writes `runs/<date>-morning-report.md`: fixed / failed / parked, gate
  before-after, and a "Needs you" list. Optionally posts to a Discord webhook.

## Durability and crash safety

- `AgentWorkflowRunner` + checkpoint saver to disk (tmp file + rename, per Omega's
  crash-safe docs), `FileWorkflowRunStore` for finished runs.
- Night schedule via `DurableRunDueTaskScheduler` + `SqliteDurableRunStore`, ticked
  by a cron-like loop (Windows Task Scheduler or a 15-min loop with a lock file).
- Idempotency: per-issue lock file, deterministic branch names, PR dedupe via
  `gh pr list --head night/<issue-key>`.
- Every step appends a JSONL line to `runs/<date>.jsonl`: timestamp, step, task, outcome.
- Pull-the-plug demo: kill during solver/verifier, restart, log shows resume from last
  checkpoint with no repeated finished issues.

## Submission requirements to produce

- Public repo(s) with OSS license, README (what the agents do, how to run, other AI
  tools used), no secrets.
- SonarQube project link(s), gate green on main of the submission repo.
- `runs/` log covering >= 6 unattended hours.
- Demo video <= 3 min: Tirion building with SonarQube checks, agents at work,
  pull-the-plug test.
- Feedback form on Tirion and Omega.
- Social posts (X + LinkedIn) for the keyboard bonus; star Omega for the draw.

## Testing / verification

- Unit tests: issue filter (allowlist, severity), task ranking, report rendering.
- Crash test: spawn the workflow in a child process, SIGKILL mid-step, resume, assert
  no completed task repeats (pattern from Omega's resume-after-crash docs).
- Dry run with a stand-in Tirion script so the loop is testable without model spend.
- One real end-to-end night (the 6-hour run) on the target repo.

## Builder-check resolutions (Dec 20)

1. **SonarQube platform.** SonarQube Cloud for both projects - the hackathon
   requires a SonarQube Cloud project link, and it is free for public projects with
   branch/PR analysis. A `SONAR_TOKEN` is created by the user in the browser at setup
   and stored in `.env` (never committed). The user creates the SonarQube Cloud
   account at setup time.
2. **How a branch scan is triggered and attributed.** SonarQube Cloud automatic
   analysis through the GitHub app: push `night/<issue-key>` and the scan plus PR
   decoration happen server-side; the Verifier polls the Web API for that branch's
   analysis and gate. Fallback if automatic analysis is unavailable: GitHub Actions
   with `sonar-scanner`.
3. **GitHub access.** `gh` is authenticated on this machine as Gourav-Shetty with
   `repo` + `workflow` scopes; git identity is set. Repos are public under that
   account (confirmed by user). One PR per fixed issue is the expected artifact.
4. **What the 6-hour run must show.** Per the FAQ: unattended with a timestamped log
   is what counts - the crew need not be busy the whole time. Design: heartbeat log
   lines, one task at a time, max 5 PRs per night, 15-20 fixable issues in the target
   backlog so there is real work to pace.
5. **Local vs hosted Omega runtime.** Local is acceptable: the official getting
   started runs the Omega CLI locally, and Omega is an open-source framework, not a
   hosted service.
6. **Rubric.** 25 Tirion+SonarQube, 25 Omega, 20 together, 20 would-a-real-team-
   leave-it-running, 10 demo video; tie-break on the together score.

## Open items (builder decides)

- Exact SonarQube API client (plain fetch vs sonar MCP server).
- Which model per role (one model everywhere is fine to start).
- Sample app domain (a tiny REST API) and its issue set.
