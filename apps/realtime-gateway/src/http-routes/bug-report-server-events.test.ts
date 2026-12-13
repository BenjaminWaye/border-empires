import { describe, expect, it } from "vitest";
import type { GatewayDebugEvent } from "./http-routes.js";
import { createRecentGatewayEventLog } from "../gateway-app/recent-gateway-events.js";
import {
  BUG_REPORT_GLOBAL_EVENT_BUDGET,
  BUG_REPORT_LEAD_UP_WINDOW_MS,
  BUG_REPORT_PLAYER_EVENT_BUDGET,
  selectBugReportServerEvents
} from "./bug-report-server-events.js";

const ev = (at: number, level: GatewayDebugEvent["level"], event: string, payload: Record<string, unknown> = {}): GatewayDebugEvent => ({
  at,
  level,
  event,
  payload
});

describe("selectBugReportServerEvents", () => {
  it("keeps the reporter's events at every level and drops other players' events", () => {
    const events = [
      ev(1, "info", "command_submit", { playerId: "player-1" }),
      ev(2, "info", "command_submit", { playerId: "player-2" }),
      ev(3, "warn", "command_rejected", { playerId: "player-2" }),
      ev(4, "info", "snapshot_sent", { playerId: "player-1" }),
      ev(5, "error", "sim_unavailable"),
      ev(6, "info", "metrics_tick")
    ];
    expect(selectBugReportServerEvents(events, "player-1").map((e) => e.at)).toEqual([1, 4, 5]);
  });

  it("caps each budget separately so other traffic can't crowd out the reporter", () => {
    const events: GatewayDebugEvent[] = [];
    for (let i = 0; i < 200; i += 1) events.push(ev(i * 2, "info", "command_submit", { playerId: "player-1" }));
    for (let i = 0; i < 200; i += 1) events.push(ev(i * 2 + 1, "warn", "gateway_slow"));
    const selected = selectBugReportServerEvents(events, "player-1");
    expect(selected.filter((e) => e.payload.playerId === "player-1")).toHaveLength(BUG_REPORT_PLAYER_EVENT_BUDGET);
    expect(selected.filter((e) => e.level === "warn")).toHaveLength(BUG_REPORT_GLOBAL_EVENT_BUDGET);
    expect(selected.map((e) => e.at)).toEqual([...selected.map((e) => e.at)].sort((a, b) => a - b));
  });

  it("falls back to warnings/errors only when the reporter is unknown", () => {
    const events = [
      ev(1, "info", "command_submit", { playerId: "player-2" }),
      ev(2, "info", "metrics_tick"),
      ev(3, "warn", "command_rejected", { playerId: "player-2" })
    ];
    expect(selectBugReportServerEvents(events, "unknown").map((e) => e.at)).toEqual([3]);
  });

  it("keeps the reporter's older errors even when later info traffic exceeds the budget", () => {
    const events = [ev(0, "error", "gateway_fog_refresh_failed", { playerId: "player-1" })];
    for (let i = 1; i <= 200; i += 1) events.push(ev(i, "info", "gateway_simulation_event_received", { playerId: "player-1" }));
    const selected = selectBugReportServerEvents(events, "player-1");
    expect(selected[0]?.event).toBe("gateway_fog_refresh_failed");
    expect(selected).toHaveLength(BUG_REPORT_PLAYER_EVENT_BUDGET);
    expect(selected.at(-1)?.at).toBe(200);
  });

  // Report fceb90ac (2026-12-12): a SETTLE timed out at 13:34:23, then the
  // population tick sent ~60 TILE_DELTA_BATCH events to the reporter. The
  // newest-info-first fill kept only those, so the report started at the
  // timeout warning and showed nothing of what led up to it.
  it("keeps the reporter's info events from just before a warning even when later traffic fills the budget", () => {
    const warnAt = 100_000;
    const events = [
      ev(warnAt - BUG_REPORT_LEAD_UP_WINDOW_MS - 1, "info", "too_early", { playerId: "player-1" }),
      ev(warnAt - 2_500, "info", "gateway_command_received", { playerId: "player-1" }),
      ev(warnAt - 2_400, "info", "gateway_command_queued", { playerId: "player-1" }),
      ev(warnAt, "warn", "simulation_submit_failed", { playerId: "player-1" })
    ];
    for (let i = 1; i <= 200; i += 1) events.push(ev(warnAt + 20_000 + i, "info", "gateway_command_payload_sent", { playerId: "player-1" }));
    const names = selectBugReportServerEvents(events, "player-1").map((e) => e.event);
    expect(names).toContain("gateway_command_received");
    expect(names).toContain("gateway_command_queued");
    expect(names).not.toContain("too_early");
    expect(names).toContain("gateway_command_payload_sent");
    expect(names).toHaveLength(BUG_REPORT_PLAYER_EVENT_BUDGET);
  });

  it("includes warnings that only the longer-lived notable buffer still holds, without duplicating shared ones", () => {
    const old = ev(1, "warn", "simulation_submit_failed", { playerId: "player-1" });
    const shared = ev(5, "error", "sim_unavailable");
    const recent = [shared, ev(6, "info", "snapshot_sent", { playerId: "player-1" })];
    const selected = selectBugReportServerEvents(recent, "player-1", [old, shared]);
    expect(selected.map((e) => e.at)).toEqual([1, 5, 6]);
  });

  it("gives the reporter's events lead-up before a gateway-wide warning that carries no playerId", () => {
    const warnAt = 100_000;
    const events = [
      ev(warnAt - 1_000, "info", "gateway_command_received", { playerId: "player-1" }),
      ev(warnAt, "warn", "simulation_command_rejected_unavailable")
    ];
    for (let i = 1; i <= 200; i += 1) events.push(ev(warnAt + 20_000 + i, "info", "gateway_command_payload_sent", { playerId: "player-1" }));
    expect(selectBugReportServerEvents(events, "player-1").map((e) => e.event)).toContain("gateway_command_received");
  });

  // Report fceb90ac was filed 24s after the warning; a report filed a minute
  // later would find the warning's lead-up already rolled out of the 250-event
  // ring. Runs the real event log, so the shared-identity de-duplication is
  // exercised too.
  it("still has the lead-up when the report is filed after the full ring has rolled over", () => {
    const log = createRecentGatewayEventLog({ all: 50 });
    log.record(ev(1_000, "info", "gateway_command_received", { playerId: "player-1" }));
    log.record(ev(1_100, "info", "other_player_command", { playerId: "player-2" }));
    log.record(ev(3_500, "warn", "simulation_submit_failed", { playerId: "player-1" }));
    log.record(ev(3_501, "warn", "gateway_command_submit_slow", { playerId: "player-1" }));
    for (let i = 1; i <= 500; i += 1) log.record(ev(60_000 + i, "info", "gateway_command_payload_sent", { playerId: "player-1" }));
    const selected = selectBugReportServerEvents(log.all, "player-1", [...log.notable, ...log.leadUp]);
    const names = selected.map((e) => e.event);
    expect(names.slice(0, 3)).toEqual(["gateway_command_received", "simulation_submit_failed", "gateway_command_submit_slow"]);
    expect(names).not.toContain("other_player_command");
    expect(new Set(selected).size).toBe(selected.length);
  });
});
