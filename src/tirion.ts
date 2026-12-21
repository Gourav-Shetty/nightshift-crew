import { spawn } from "node:child_process";

export interface TirionRunOptions {
  cwd: string;
  prompt: string;
  timeoutSec: number;
  command?: string[];
  /** Non-interactive permission policy. Default "fail-on-ask" (CI); the night crew uses "allow-and-record". */
  permissionMode?: string;
}

export interface TirionRunResult {
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
}

export function runTirion(o: TirionRunOptions): Promise<TirionRunResult> {
  const [cmd, ...baseArgs] = o.command ?? ["tirion"];
  const args = [...baseArgs, "--prompt", o.prompt, "--prompt-permission-mode", o.permissionMode ?? "fail-on-ask"];
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const child = spawn(cmd!, args, { cwd: o.cwd, shell: false });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, o.timeoutSec * 1000);
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ ok: false, exitCode: -1, stdout, stderr: stderr + String(err) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        ok: !timedOut && code === 0,
        exitCode: timedOut ? -1 : (code ?? -1),
        stdout,
        stderr
      });
    });
  });
}
