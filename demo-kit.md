# Demo video production kit

Target: 2:40-3:00, screen recording + overlay cards. Judges score: shows Tirith/Tirion building with SonarQube checks, agents at work, pull-the-plug test, clear in <=3 min.
Style reference for overlays: `brag-output/brag.mp4` (same terminal aesthetic: #0a0e0c bg, #3ddc84 accent, monospace).

## Recording setup

- OBS or Xbox Game Bar, 1920x1080, 30fps, record the terminal + browser only.
- Terminal font size >= 16, dark theme. Close everything private (no .env on screen!).
- Two monitors not needed; one clean window per shot.

## Shot list (record in this order, one take per shot)

| # | Time | Shot | What to do on screen | Expected on screen |
|---|------|------|----------------------|--------------------|
| 1 | 0:00-0:20 | Tirion builds | Open Tirion in `C:\Users\unusu\nightshift-crew`, type: `Add a short section to README about the morning report, keep it to 5 lines` | Tirion plans, edits README, shows diff; SonarQube/Vortex checks visible in the session |
| 2 | 0:20-0:35 | SonarQube | Browser: sonarcloud.io project `nightshift-crew`, main branch | Quality gate: **Passed**, issues list |
| 3 | 0:35-1:05 | The crew starts | Terminal: `cd C:\Users\unusu\nightshift-crew` then `npm run night -- --max-tasks 2` | Log lines stream: `plan started`, `fix fixed`, `verify OK`, `publish #1` |
| 4 | 1:05-1:20 | The PR | Browser: github.com/Gourav-Shetty/nightshift-target/pulls | PR #1/#2 with the automated fix, tests green |
| 5 | 1:20-2:10 | Pull the plug | Start `npm run night -- --max-tasks 3`, wait for `fix started`, then **kill the window** (close it, visibly) | Nothing on screen - then reopen terminal, `Get-Content runs\*.jsonl | Select -Last 3`, run `npm run night -- --resume` | 
| 6 | 2:10-2:25 | Resume proves itself | Same terminal | Log continues from checkpoint, no repeated solve lines (`findstr /c:"AY1" runs\2026-12-21.jsonl` shows one entry) |
| 7 | 2:25-2:40 | Morning report | Terminal: `Get-Content runs\2026-12-21-morning-report.md` | `Fixed (n)`, `Needs you (n)`, `Quality gate: OK -> OK` |
| 8 | 2:40-2:55 | Close | Overlay card | `nightshift-crew` + the one-liner |

## Overlay cards (added in the edit, not recorded)

1. Intro (0:00-0:03): `nightshift-crew` - "AI agents that take the night shift"
2. Lower third at shot 3: "durable Omega workflow - crash-safe"
3. Lower third at shot 5: "pull-the-plug test: kill it mid-job"
4. Outro (2:40-end): `Fixed (2) - Needs you (1) - gate OK` + repo URL

## Captions

Add burned-in captions for every spoken line (or skip narration entirely; a text-only demo reads fine and dodges the mic).

## Edit plan

- Cut on action; never linger >4s on one static screen.
- Speed up log scrolling 2-4x between beats.
- Keep the kill/resume beat in real time - it is the proof.
- Music: reuse `brag-output/composition/assets/music/` bed at 25% under the whole cut.

## Assets already on disk

- `brag-output/brag.mp4` - style reference + reusable outro look
- `runs/2026-12-21.jsonl` - real log for the resume shot
- `runs/2026-12-21-morning-report.md` - real report for shot 7
- `docs/demo-script.md` - earlier narrative version of this same plan
