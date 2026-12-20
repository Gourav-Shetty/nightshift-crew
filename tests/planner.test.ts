import { describe, expect, it } from "vitest";
import { planFix } from "../src/agents/planner.js";
import type { SonarIssue } from "../src/types.js";

const issue: SonarIssue = {
  key: "AY1",
  rule: "typescript:S3776",
  severity: "MAJOR",
  file: "src/fines.ts",
  line: 10,
  message: "complex"
};

describe("planFix", () => {
  it("wraps the model's approach with fixed acceptance criteria", async () => {
    const plan = await planFix(
      issue,
      "const x = 1;",
      "fake:model",
      async () => "Extract the nested checks into a helper."
    );
    expect(plan.issueKey).toBe("AY1");
    expect(plan.rule).toBe("typescript:S3776");
    expect(plan.file).toBe("src/fines.ts");
    expect(plan.approach).toContain("helper");
    expect(plan.acceptance).toContain("tests pass");
    expect(plan.acceptance).toContain("issue closed");
  });
});
