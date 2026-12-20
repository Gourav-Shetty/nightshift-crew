import type { Severity, SonarIssue } from "../types.js";

export const SAFE_RULES: ReadonlySet<string> = new Set([
  "typescript:S1481",
  "typescript:S1854",
  "typescript:S3776",
  "typescript:S109",
  "typescript:S1192",
  "typescript:S107",
  "typescript:S1125",
  "typescript:S2589",
  "typescript:S1142",
  "typescript:S4144",
  "typescript:S3358",
  "typescript:S2486",
  "typescript:S2228",
  "typescript:S125",
  "typescript:S1440",
  "typescript:S1128"
]);

const SEVERITY_ORDER: Record<Severity, number> = {
  BLOCKER: 0,
  CRITICAL: 1,
  MAJOR: 2,
  MINOR: 3,
  INFO: 4
};

/**
 * Keep only allowlisted rules, sort by severity, and keep one issue per file
 * so two branches of the same night never edit the same file.
 */
export function rankIssues(issues: SonarIssue[]): SonarIssue[] {
  const seenFiles = new Set<string>();
  return [...issues]
    .filter((i) => SAFE_RULES.has(i.rule))
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .filter((i) => {
      if (seenFiles.has(i.file)) return false;
      seenFiles.add(i.file);
      return true;
    });
}

export function pickNext(ranked: SonarIssue[], taken: Set<string>): SonarIssue | null {
  return ranked.find((i) => !taken.has(i.key)) ?? null;
}
