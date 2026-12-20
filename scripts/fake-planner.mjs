// Stand-in for the planner model in offline runs: read the prompt, answer with
// a fixed approach. Used through PLANNER_CMD.
let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  console.log("Remove the dead code and simplify the function, then run the tests.");
});
