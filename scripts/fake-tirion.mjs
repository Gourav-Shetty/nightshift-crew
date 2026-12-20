import { appendFileSync } from "node:fs";

// Stand-in for Tirion in offline runs: make a real (small) diff on the file
// named in the prompt, so the solver sees a non-empty change and commits.
const prompt = process.argv[process.argv.indexOf("--prompt") + 1] ?? "";
const match = prompt.match(/issue in ([^\s:]+):/);
if (!match) {
  console.error("fake-tirion: no target file found in the prompt");
  process.exit(1);
}
appendFileSync(match[1], "// night-shift: tidy\n");
console.log(`fake-tirion: applied a tidy-up to ${match[1]}`);
