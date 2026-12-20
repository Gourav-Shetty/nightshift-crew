import type { SonarIssue } from "./types.js";

export interface SonarConfig {
  hostUrl: string;
  token: string;
  projectKey: string;
}

export type HttpGet = (
  url: string,
  headers: Record<string, string>
) => Promise<{ status: number; body: string }>;

export class SonarError extends Error {}

export async function defaultHttpGet(
  url: string,
  headers: Record<string, string>
): Promise<{ status: number; body: string }> {
  const res = await fetch(url, { headers });
  return { status: res.status, body: await res.text() };
}

function authHeaders(cfg: SonarConfig): Record<string, string> {
  return { Authorization: `Bearer ${cfg.token}` };
}

function fileOf(component: string): string {
  const idx = component.indexOf(":");
  return idx >= 0 ? component.slice(idx + 1) : component;
}

export async function fetchIssues(cfg: SonarConfig, http: HttpGet = defaultHttpGet): Promise<SonarIssue[]> {
  const url =
    `${cfg.hostUrl}/api/issues/search?componentKeys=${encodeURIComponent(cfg.projectKey)}` +
    `&types=CODE_SMELL&ps=100`;
  const res = await http(url, authHeaders(cfg));
  if (res.status !== 200) throw new SonarError(`issues search failed with status ${res.status}`);
  const data = JSON.parse(res.body) as {
    issues?: Array<{
      key: string;
      rule: string;
      severity: SonarIssue["severity"];
      component: string;
      line?: number;
      message: string;
    }>;
  };
  return (data.issues ?? []).map((i) => ({
    key: i.key,
    rule: i.rule,
    severity: i.severity,
    file: fileOf(i.component),
    line: i.line,
    message: i.message
  }));
}

export async function fetchQualityGate(
  cfg: SonarConfig,
  branch: string,
  http: HttpGet = defaultHttpGet
): Promise<"OK" | "ERROR" | "NONE"> {
  const url =
    `${cfg.hostUrl}/api/qualitygates/project_status?projectKey=${encodeURIComponent(cfg.projectKey)}` +
    `&branch=${encodeURIComponent(branch)}`;
  const res = await http(url, authHeaders(cfg));
  if (res.status !== 200) return "NONE";
  const data = JSON.parse(res.body) as { projectStatus?: { status?: string } };
  const status = data.projectStatus?.status;
  return status === "OK" || status === "ERROR" ? status : "NONE";
}

export async function fetchIssueStatus(
  cfg: SonarConfig,
  issueKey: string,
  http: HttpGet = defaultHttpGet
): Promise<"OPEN" | "CLOSED"> {
  const url = `${cfg.hostUrl}/api/issues/search?issues=${encodeURIComponent(issueKey)}`;
  const res = await http(url, authHeaders(cfg));
  if (res.status !== 200) return "OPEN";
  const data = JSON.parse(res.body) as { issues?: Array<{ status?: string }> };
  const first = data.issues?.[0];
  if (!first) return "CLOSED";
  return first.status === "CLOSED" ? "CLOSED" : "OPEN";
}
