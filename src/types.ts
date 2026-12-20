export type Severity = "BLOCKER" | "CRITICAL" | "MAJOR" | "MINOR" | "INFO";

export interface SonarIssue {
  key: string;
  rule: string;
  severity: Severity;
  file: string;
  line?: number;
  message: string;
}

export type TaskStatus =
  | "pending"
  | "planned"
  | "solving"
  | "verifying"
  | "fixed"
  | "failed"
  | "needs-you"
  | "skipped";

export interface Task {
  issue: SonarIssue;
  status: TaskStatus;
  attempts: number;
  branch?: string;
  pr?: number;
  note?: string;
}

export interface LogEntry {
  ts: string;
  step: string;
  task?: string;
  status: string;
  detail?: string;
}
