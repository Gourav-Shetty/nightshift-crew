# Night Shift submission - filled answers

## Part 1 - Project details

**Project title:** nightshift-crew

**Demo video:** ⚠ upload `demo-video\demo-video-final.mp4` to YouTube (unlisted) or Loom first, then paste the URL.
Suggested YouTube title: `nightshift-crew - AI agents that take the night shift (Night Shift hackathon)`
Suggested description: `A durable agent crew that fixes SonarQube tech debt overnight: Omega keeps the workflow alive, Tirion writes every fix, SonarQube decides what ships. Includes the pull-the-plug test.`

**GitHub repository:** https://github.com/Gourav-Shetty/nightshift-crew

**SonarQube Cloud project:** https://sonarcloud.io/project/overview?id=Gourav-Shetty_nightshift-crew
(confirm the exact key from `.env` → `SONAR_PROJECT_KEY_CREW`; gate: Passed on main)

**Run log:** https://github.com/Gourav-Shetty/nightshift-crew/blob/main/runs/2026-12-22.jsonl
(6.0 hours span, a heartbeat every 10 minutes, no gaps)

### What chore do your agents take care of, and how do they work?

Tech-debt cleanup. Each night the crew works through the SonarQube issue backlog of a target repository (here: nightshift-target, a small library-fines service seeded with real code smells) and turns safe issues into verified pull requests.

The team, on one durable Omega workflow:

- **Scout** - pulls CODE_SMELL issues from the SonarQube Web API, keeps only an allowlist of safe fixable rules, ranks by severity and picks one issue per file.
- **Planner** - reads the offending file and writes a fix plan with acceptance criteria (tests pass, issue closed, gate not worse).
- **Solver** - resets the target to a clean base branch, creates `night/<issue>`, runs Tirion headless, commits any real diff and pushes.
- **Verifier** - runs the target's test suite and checks the SonarQube quality gate; failures go back to the solver (max 2 attempts), then the task is parked as "needs you" - never merged.
- **Publisher** - opens a PR only for verified fixes, deduped by branch name.
- **Reporter** - writes the morning report: fixed / failed / needs-you, gate before → after.

**Tirion** is the only thing that writes code: the solver calls `tirion --prompt ... --prompt-permission-mode allow-and-record --access workspace` and treats its exit code and diff as the input to verification. **SonarQube** is both the work source (scout) and the judge (verifier gate + issue status).

**Pull the plug:** the workflow checkpoints after every superstep to disk (tmp file + rename). Restart with `--resume`: finished steps are not re-run, so an already-fixed issue is never fixed twice and no duplicate PR is opened. `tests/crash-resume.test.ts` proves it by SIGKILLing a real child process mid-task and asserting task 1's solver ran exactly once after resume.

### How far did you take Tirion, Omega and SonarQube?

**Tirion:** the center of the pipeline - every code change in the target repo is Tirion headless output, wired into an unattended loop (permission modes, custom OpenAI-compatible provider on NVIDIA Nemotron, commit/push discipline, SonarVortex connected for in-session quality checks).

**Omega:** one durable `defineWorkflow` graph (plan → fix → verify → publish → report) with file checkpointing, a durable-task scheduler tick, JSONL logging and crash-resume; role separation lives in the workflow steps and tools.

**SonarQube:** reads issues via the Web API for the backlog, enforces the quality gate as an acceptance criterion, and the target project's issue count is what the night moves. The crew's own repo passes the gate on main.

## Part 2 - Best Morning Report (optional)

The report the crew left after the 6-hour run (also at `runs/2026-12-22-morning-report.md`):

> # Morning report
> Ran 6.0 hours. Quality gate: OK → OK.
> ## Fixed (2)
> - AaKUY3tpyNBwEFzwlihn typescript:S4144 in src/fines.ts
> - AaKUY3sRyNBwEFzwlihk typescript:S1854 in src/server.ts
>
> Honest note from the operator: the two fixes are open as PRs #1 and #2 and one night was cut short when my laptop crashed - the crew resumed from the checkpoint and lost nothing that was finished.

## Part 3 - Feedback

### What did you like about Tirion, and what would you improve?

Liked: headless `--prompt` mode is exactly what an agent crew needs (clean stdout, usable exit codes, JSON output); provider flexibility let me run it on a custom OpenAI-compatible endpoint; SonarVortex made the quality loop visible.

Improve: configuring a custom provider's base URL is interactive-only - no settable config key, which blocks unattended setup. On Windows 11 the sandbox spawner failed (`DuplicateHandle: Access is denied`), and `fail-on-ask` then refuses the shell commands a real fix needs. The agent also stops itself on its own failing self-check (e.g. an invalid `tsc` invocation) and exits non-zero even when the edit it made was fine - a "keep the diff even if my check failed" mode would help.

### What did you like about Omega, and what would you improve?

Liked: durable workflows with per-superstep checkpoints are the real deal - killing the process mid-step and resuming without repeating finished work worked exactly as documented. Typed tool schemas and `{{nodes.x.content}}` templating made the crew clean to compose.

Improve: tool nodes re-run on resume without a tool journal (warned only at runtime); subagent supervision is documented untested on Windows; `AgentWorkflowRunner` has no run-store option, so saving run records is left to the caller.

## Part 4 - Keychron giveaway

Post on X AND LinkedIn, say it's for the Night Shift hackathon, tag @SonarSource @FutureAGI_ @WeMakeDevs, then paste both links here (up to 10).

X draft (252 chars):

> Built a night crew of AI agents that fixes tech debt while you sleep: Omega keeps the workflow alive (killed it mid-job - it resumed), Tirion writes each fix, SonarQube decides what ships. Night Shift hackathon @WeMakeDevs @SonarSource @FutureAGI_

LinkedIn draft:

> While I slept, a crew of AI agents fixed tech debt in one of my repos:
> - Omega's durable workflow planned, fixed and verified two SonarQube issues overnight
> - Tirion (Sonar's coding agent) wrote every fix on its own branch
> - SonarQube decided what shipped: nothing becomes a PR until tests pass and the quality gate stays green
> - I killed the process mid-job and restarted it - it resumed from the last checkpoint with zero repeated work
> - Morning report: Fixed (2), quality gate OK -> OK
>
> Built for the Night Shift hackathon by WeMakeDevs, with Sonar and Future AGI.
> Repo: https://github.com/Gourav-Shetty/nightshift-crew
>
> @WeMakeDevs @SonarSource @FutureAGI
