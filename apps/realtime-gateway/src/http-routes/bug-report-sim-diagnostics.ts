// The simulation worker's recent lag diagnostics (slow phases, blocked event
// loop, slow AI round trips), as the worker last posted them (≤1 Hz, last ~50
// entries). Gateway events only show that a command timed out waiting on the
// sim; these show what the sim was busy with at the time. Copied into the
// report when it is filed, because the worker's buffer rolls over in about a
// minute and nothing else keeps it.
export const BUG_REPORT_SIM_DIAGNOSTICS_MAX = 50;

export type BugReportSimDiagnostic = Record<string, unknown>;

const isRecord = (value: unknown): value is BugReportSimDiagnostic =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const normalizeBugReportSimDiagnostics = (entries: unknown): BugReportSimDiagnostic[] => {
  if (!Array.isArray(entries)) return [];
  return entries.filter(isRecord).slice(-BUG_REPORT_SIM_DIAGNOSTICS_MAX).map((entry) => ({ ...entry }));
};

const durationOf = (entry: BugReportSimDiagnostic): number =>
  typeof entry.durationMs === "number" && Number.isFinite(entry.durationMs) ? entry.durationMs : 0;

const atOf = (entry: BugReportSimDiagnostic): string =>
  typeof entry.at === "number" && Number.isFinite(entry.at) ? new Date(entry.at).toISOString() : "unknown time";

/** Summary lines for the report email: the slowest sim entries, slowest first. */
export const formatSlowestSimDiagnostics = (entries: readonly BugReportSimDiagnostic[], limit = 5): string[] => {
  if (entries.length === 0) return [];
  const slowest = [...entries].sort((a, b) => durationOf(b) - durationOf(a)).slice(0, limit);
  return [
    `Slowest ${slowest.length} sim diagnostics:`,
    ...slowest.map((entry) => {
      const phase = typeof entry.phase === "string" && entry.phase.length > 0 ? ` ${entry.phase}` : "";
      return `  ${atOf(entry)} ${String(entry.event ?? "unknown")}${phase} ${durationOf(entry)}ms`;
    })
  ];
};
