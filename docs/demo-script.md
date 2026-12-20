# Demo video script (3 minutes max)

The submission needs the demo to show: Tirion building the project with SonarQube checks, the agents at work, and the pull-the-plug test. Keep it under 3:00.

## 0:00 - 0:15 · Hook

"Every dev team has a backlog nobody wants to touch. This is a crew of AI agents that clears it overnight - and survives a crash at 3 AM."

Show the morning report first (the payoff): fixed issues with PR numbers, gate before → after, needs-you list.

## 0:15 - 0:45 · Tirion builds, SonarQube checks

Screen recording of Tirion in the project, with SonarVortex connected (`/config vortex`): a short prompt, a code change, and the SonarQube findings being fixed in the same session. Blur nothing; one rule fixed on camera is enough.

## 0:45 - 1:45 · The crew at work

Show `runs/<date>.jsonl` scrolling live during a night run:

- scout ranks issues
- planner writes a plan
- solver runs Tirion headless on `night/<issue-key>`
- verifier runs the tests, re-queries SonarQube, rejects once, accepts on retry
- publisher opens the PR

Cut to the target repo's PR list: one PR per verified fix, none for the parked one.

## 1:45 - 2:30 · Pull the plug

Kill the process mid-task (close the window), show the log stops mid-step, restart with `--resume`, and show the log continuing from the next step:

- the finished task is NOT repeated (grep the log for its solver entry: exactly one)
- the in-flight task completes
- same checkpoint file, no state loss

Say what the judge would check: "the judges run this themselves for the top finalists - that is why it is the real runner, not a recording."

## 2:30 - 3:00 · Morning report + close

Show `runs/<date>-morning-report.md` (and the Discord message if configured). One line on the architecture: "Tirion makes the code right, Omega makes the work keep going, SonarQube decides what counts as done."

End on the repo URL.
