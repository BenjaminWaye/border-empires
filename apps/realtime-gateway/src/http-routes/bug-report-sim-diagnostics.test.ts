import { describe, expect, it } from "vitest";
import {
  BUG_REPORT_SIM_DIAGNOSTICS_MAX,
  formatSlowestSimDiagnostics,
  normalizeBugReportSimDiagnostics
} from "./bug-report-sim-diagnostics.js";

describe("normalizeBugReportSimDiagnostics", () => {
  it("keeps only object entries, newest last, up to the cap", () => {
    const entries: unknown[] = [null, 3, ["x"]];
    for (let i = 0; i < BUG_REPORT_SIM_DIAGNOSTICS_MAX + 5; i += 1) entries.push({ at: i });
    const normalized = normalizeBugReportSimDiagnostics(entries);
    expect(normalized).toHaveLength(BUG_REPORT_SIM_DIAGNOSTICS_MAX);
    expect(normalized.at(-1)).toEqual({ at: BUG_REPORT_SIM_DIAGNOSTICS_MAX + 4 });
  });

  it("returns nothing when the sim posted nothing usable", () => {
    expect(normalizeBugReportSimDiagnostics(undefined)).toEqual([]);
    expect(normalizeBugReportSimDiagnostics({ entries: [] })).toEqual([]);
  });
});

describe("formatSlowestSimDiagnostics", () => {
  it("lists the slowest entries first with their phase", () => {
    const lines = formatSlowestSimDiagnostics([
      { at: 0, event: "simulation_ai_worker_slow", phase: "request_plan_round_trip", durationMs: 70 },
      { at: 1_000, event: "event_loop_blocked", durationMs: 2_600 },
      { event: "no_duration" }
    ], 2);
    expect(lines).toEqual([
      "Slowest 2 sim diagnostics:",
      "  1970-01-01T00:00:01.000Z event_loop_blocked 2600ms",
      "  1970-01-01T00:00:00.000Z simulation_ai_worker_slow request_plan_round_trip 70ms"
    ]);
  });

  it("adds nothing when there are no entries", () => {
    expect(formatSlowestSimDiagnostics([])).toEqual([]);
  });
});
