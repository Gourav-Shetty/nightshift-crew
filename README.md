# nightshift-crew

An AI agent crew that works the night shift: it fixes tech debt in a target repository while you sleep, and hands you a morning report.

Built for the **Night Shift** hackathon (WeMakeDevs, sponsored by Sonar and Future AGI). Built with **Tirion** (Sonar's coding agent); the agents run on **Omega** (Future AGI's open-source agent framework).

## What it does

Each night, a durable Omega workflow runs a team of role agents:

1. **Scout** reads SonarQube issues from the target project and ranks the safe, fixable ones.
2. **Planner** turns the top issue into a fix plan with acceptance criteria.
3. **Solver** hands the plan to Tirion (headless) in a branch of the target repo and commits.
4. **Verifier** runs the tests and re-checks SonarQube: the issue must be closed and the quality gate must not get worse. Failures go back to the solver (max 2 retries) or park as "needs you".
5. **Reporter** writes the morning report: fixed, failed, parked, and gate before/after.

A pull request is opened only for verified fixes. Progress is checkpointed after every step, so a crash at 3 AM resumes where it stopped instead of redoing finished work.

## Setup

```powershell
npm install
copy .env.example .env   # fill in SonarQube token, project keys, target repo path
```

Requires Node.js 22.18+, Tirion, and SonarQube Cloud access.

## Run

```powershell
npm run night            # one night shift
npm run tick             # scheduler tick (queues the night if due)
npm test
```

## Crash safety

Checkpoints are written to disk after every workflow step; restart with `--resume` and finished tasks are not repeated (see `docs/specs/`).

## Other AI tools used

- OpenCode (this development environment)

## License

MIT
