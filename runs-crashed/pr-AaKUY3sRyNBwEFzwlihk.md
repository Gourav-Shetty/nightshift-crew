Automated fix for typescript:S1854 in src/server.ts.

The `unusedPort` constant on line 5 is assigned `port + 1` but is never read or referenced elsewhere in the function. Removing this assignment eliminates the dead code and resolves the S1854 violation in one step.

Acceptance: tests pass; issue closed; quality gate not worse.
