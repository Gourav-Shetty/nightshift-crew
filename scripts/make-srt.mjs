// Builds demo-video-final.srt from the narration script.
// Kokoro speaks at a steady rate, so each cue gets time proportional to its
// word count across the measured 67.2s of audio, offset by the voiceover's
// 1.0s start in the film.
const cues = [
  "It's 2 AM. While you sleep, a crew of AI agents is fixing your tech debt.",
  "This is nightshift-crew. It runs on Omega, a durable workflow where every step is checkpointed to disk, so a crash never loses the night's work.",
  "The crew has roles. The scout reads SonarQube and ranks the safe issues.",
  "The planner turns one into a fix plan.",
  "Then Tirion, Sonar's coding agent, writes the actual fix, on its own branch.",
  "The verifier runs the tests, and asks SonarQube: is the issue gone? Is the gate still green?",
  "If not, the fix goes back, twice at most, then it's parked for you. Never merged.",
  "Only verified fixes become pull requests. Two issues fixed tonight. Two pull requests waiting for review in the morning.",
  "And the part that matters: kill it. Mid-job. The log freezes. The process dies.",
  "Start it again with resume, and it continues from the last checkpoint.",
  "The crash test proves it: task one ran exactly once, and nothing finished is ever redone.",
  "In the morning, a report: what was fixed, what needs you, and the quality gate before and after.",
  "nightshift-crew. It works while you sleep."
];

const VO_DURATION = 67.2;
const VO_OFFSET = 1.0;
const words = (s) => s.split(/\s+/).filter(Boolean).length;
const total = cues.reduce((n, c) => n + words(c), 0);

const fmt = (t) => {
  const ms = Math.round(t * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  const rest = String(ms % 1000).padStart(3, "0");
  return `${h}:${m}:${s},${rest}`;
};

let t = VO_OFFSET;
const out = cues.map((cue, i) => {
  const dur = (words(cue) / total) * VO_DURATION;
  const start = t;
  const end = start + dur - 0.15; // small gap between cues
  t = start + dur;
  return `${i + 1}\n${fmt(start)} --> ${fmt(end)}\n${cue}\n`;
});

process.stdout.write(out.join("\n"));
