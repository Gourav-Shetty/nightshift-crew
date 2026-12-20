import { expect, test } from "vitest";
import pkg from "../package.json" with { type: "json" };
test("package is ESM and has the night script", () => {
  expect(pkg.type).toBe("module");
  expect(pkg.scripts.night).toBeDefined();
});
