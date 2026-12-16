import { describe, expect, it } from "vitest";
import {
  BUG_REPORT_SIM_DIAGNOSTICS_MAX,
  BUG_REPORT_SIM_DIAGNOSTICS_MAX_AGE_MS,
  formatSlowestSimDiagnostics,
  normalizeBugReportSimDiagnostics
} from "./bug-report-sim-diagnostics.js";

describe("normalizeBugReportSimDiagnostics", () => {
  it("keeps only object entries, newest last, up to the cap", () => {
    const entries: unknown[] = [null, 3, ["x"]];
    for (let i = 0; i < BUG_REPORT_SIM_DIAGNOSTICS_MAX + 5; i += 1) entries.push({ at: i });
    const normalized = normalizeBugReportSimDiagnostics(entries, 1_000);
    expect(normalized).toHaveLength(BUG_REPORT_SIM_DIAGNOSTICS_MAX);
    expect(normalized.at(-1)).toEqual({ at: BUG_REPORT_SIM_DIAGNOSTICS_MAX + 4 });
  });

  // The worker only appends on a slow phase, so a quiet sim can hand over a
  // stall from hours ago; the report must not present it as the cause.
  it("drops entries older than the age limit", () => {
    const now = 10 * BUG_REPORT_SIM_DIAGNOSTICS_MAX_AGE_MS;
    const stale = { at: now - BUG_REPORT_SIM_DIAGNOSTICS_MAX_AGE_MS - 1, event: "event_loop_blocked", durationMs: 9_000 };
    const fresh = { at: now - 1_000, event: "simulation_snapshot_build_slow", durationMs: 400 };
    expect(normalizeBugReportSimDiagnostics([stale, fresh], now)).toEqual([fresh]);
  });

  it("returns nothing when the sim posted nothing usable", () => {
    expect(normalizeBugReportSimDiagnostics(undefined, 0)).toEqual([]);
    expect(normalizeBugReportSimDiagnostics({ entries: [] }, 0)).toEqual([]);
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
      "Sim diagnostics: 3 in the last 10 min; slowest 2:",
      "  1970-01-01T00:00:01.000Z event_loop_blocked 2600ms",
      "  1970-01-01T00:00:00.000Z simulation_ai_worker_slow request_plan_round_trip 70ms"
    ]);
  });

  it("names what a blocked event loop was running, without task details", () => {
    const lines = formatSlowestSimDiagnostics([
      {
        at: 0, event: "event_loop_blocked", phase: "event_loop_blocked", durationMs: 3165,
        mainThreadTasks: [
          { phase: "snapshot_build", active: false, durationMs: 700, details: { playerId: "player-7" } },
          { phase: "ai_tick", active: true, elapsedMs: 2400.4 }
        ]
      },
      { at: 0, event: "event_loop_blocked", phase: "event_loop_blocked", durationMs: 1200, mainThreadTasks: [] }
    ]);
    expect(lines[1]).toContain("event_loop_blocked event_loop_blocked 3165ms (tasks: ai_tick 2400ms, snapshot_build 700ms)");
    expect(lines[2]).toContain("1200ms (no tracked task)");
    expect(lines.join("\n")).not.toContain("player-7");
  });

  it("tells an empty sim log apart from a gateway with no sim to read", () => {
    expect(formatSlowestSimDiagnostics([])).toEqual(["Sim diagnostics: none in the last 10 min"]);
    expect(formatSlowestSimDiagnostics(undefined)).toEqual(["Sim diagnostics: not available from this gateway"]);
    expect(formatSlowestSimDiagnostics([{ event: "x" }])[1]).toBe("  unknown time x no duration");
  });
});
