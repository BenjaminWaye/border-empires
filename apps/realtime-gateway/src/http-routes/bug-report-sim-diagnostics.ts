// The simulation worker's recent lag diagnostics (slow phases, blocked event
// loop, slow AI round trips), as the worker last posted them (≤1 Hz, last ~50
// entries). Gateway events only show that a command timed out waiting on the
// sim; these show what the sim was busy with at the time. Copied into the
// report when it is filed, because nothing else keeps the worker's buffer.
// The worker only appends on a slow phase, so on a quiet sim its entries can
// be hours old: anything older than the age limit is dropped so an old stall
// isn't read as the cause of this report.
export const BUG_REPORT_SIM_DIAGNOSTICS_MAX = 50;
export const BUG_REPORT_SIM_DIAGNOSTICS_MAX_AGE_MS = 10 * 60_000;

export type BugReportSimDiagnostic = Record<string, unknown>;

const isRecord = (value: unknown): value is BugReportSimDiagnostic =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isRecent = (now: number) => (entry: BugReportSimDiagnostic): boolean =>
  typeof entry.at !== "number" || now - entry.at <= BUG_REPORT_SIM_DIAGNOSTICS_MAX_AGE_MS;

export const normalizeBugReportSimDiagnostics = (entries: unknown, now: number): BugReportSimDiagnostic[] => {
  if (!Array.isArray(entries)) return [];
  return entries.filter(isRecord).filter(isRecent(now)).slice(-BUG_REPORT_SIM_DIAGNOSTICS_MAX).map((entry) => ({ ...entry }));
};

const durationOf = (entry: BugReportSimDiagnostic): number =>
  typeof entry.durationMs === "number" && Number.isFinite(entry.durationMs) ? entry.durationMs : -1;

const durationLabel = (entry: BugReportSimDiagnostic): string => {
  const ms = durationOf(entry);
  return ms < 0 ? "no duration" : `${ms}ms`;
};

const atOf = (entry: BugReportSimDiagnostic): string =>
  typeof entry.at === "number" && Number.isFinite(entry.at) ? new Date(entry.at).toISOString() : "unknown time";

const taskMs = (task: Record<string, unknown>): number => {
  const ms = task.active === true ? task.elapsedMs : task.durationMs;
  return typeof ms === "number" && Number.isFinite(ms) ? Math.round(ms) : -1;
};

// What an event_loop_blocked entry says was running: tracked phase names and
// durations only. Their details can name players, and the issue may be public.
const tasksLabel = (entry: BugReportSimDiagnostic, limit = 3): string => {
  if (!Array.isArray(entry.mainThreadTasks)) return "";
  const tasks = entry.mainThreadTasks.filter(isRecord).filter((task) => typeof task.phase === "string" && task.phase.length > 0);
  if (tasks.length === 0) return " (no tracked task)";
  const top = [...tasks].sort((a, b) => taskMs(b) - taskMs(a)).slice(0, limit);
  return ` (tasks: ${top.map((task) => `${String(task.phase)}${taskMs(task) < 0 ? "" : ` ${taskMs(task)}ms`}`).join(", ")})`;
};

/**
 * Summary lines for the report email. `undefined` means this gateway has no
 * in-process sim to read (standalone gateway), which is not the same as a sim
 * that logged nothing slow.
 */
export const formatSlowestSimDiagnostics = (entries: readonly BugReportSimDiagnostic[] | undefined, limit = 5): string[] => {
  const window = `${BUG_REPORT_SIM_DIAGNOSTICS_MAX_AGE_MS / 60_000} min`;
  if (entries === undefined) return ["Sim diagnostics: not available from this gateway"];
  if (entries.length === 0) return [`Sim diagnostics: none in the last ${window}`];
  const slowest = [...entries].sort((a, b) => durationOf(b) - durationOf(a)).slice(0, limit);
  return [
    `Sim diagnostics: ${entries.length} in the last ${window}; slowest ${slowest.length}:`,
    ...slowest.map((entry) => {
      const phase = typeof entry.phase === "string" && entry.phase.length > 0 ? ` ${entry.phase}` : "";
      return `  ${atOf(entry)} ${String(entry.event ?? "unknown")}${phase} ${durationLabel(entry)}${tasksLabel(entry)}`;
    })
  ];
};
