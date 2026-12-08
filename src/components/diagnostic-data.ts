export interface Diagnostic {
  elapsedMs: number;
  steps: number;
  tools: { name: string; status: string; count: number; durationMs?: number }[];
  usage: { totalTokens: number | null } | null;
  timings: Record<string, number>;
}
let latest: Diagnostic | null = null;
export function recordDiagnostic({
  elapsedMs,
  steps,
  tools,
  usage,
  timings,
}: Diagnostic) {
  latest = { elapsedMs, steps, tools, usage, timings };
}
export function lastDiagnostic() {
  return latest;
}
