import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import type { BugReportInput } from "../slack-alerts/slack-alerts.js";
import { registerBugReportRoutes, setBugReportAlerter } from "./bug-report-routes.js";

describe("POST /api/bug-reports", () => {
  it("forwards the client diagnostics bundle (which replaced the Download diagnostics button) to the alerters", async () => {
    const alertPlayerBugReport = vi.fn<(report: BugReportInput) => void>();
    setBugReportAlerter({ recentEvents: () => [], alertPlayerBugReport, alertPlayerSuggestion: vi.fn() });
    const app = Fastify();
    registerBugReportRoutes(app);
    const response = await app.inject({
      method: "POST",
      url: "/api/bug-reports",
      payload: {
        description: "stuck on loading",
        clientContext: { me: "player-1", meName: "Waypoint" },
        metadata: { renderer: "2d-canvas" },
        clientEvents: [],
        diagnosticsBundle: { incidentId: "diag-1", state: { connection: "connecting" } }
      }
    });
    expect(response.statusCode).toBe(200);
    expect(alertPlayerBugReport).toHaveBeenCalledTimes(1);
    expect(alertPlayerBugReport.mock.calls[0]![0].diagnostics).toEqual({ incidentId: "diag-1", state: { connection: "connecting" } });
    await app.close();
  });

  it("omits diagnostics when the client sends none", async () => {
    const alertPlayerBugReport = vi.fn<(report: BugReportInput) => void>();
    setBugReportAlerter({ recentEvents: () => [], alertPlayerBugReport, alertPlayerSuggestion: vi.fn() });
    const app = Fastify();
    registerBugReportRoutes(app);
    await app.inject({ method: "POST", url: "/api/bug-reports", payload: { description: "x", diagnosticsBundle: [1] } });
    expect(alertPlayerBugReport.mock.calls[0]![0]).not.toHaveProperty("diagnostics");
    await app.close();
  });

  it("copies the sim worker's lag diagnostics and the longer-lived gateway warnings into the report", async () => {
    const alertPlayerBugReport = vi.fn<(report: BugReportInput) => void>();
    const olderWarning = { at: 1, level: "warn" as const, event: "simulation_submit_failed", payload: { playerId: "player-1" } };
    const simEntries: unknown[] = [{ at: Date.now(), level: "warn", event: "simulation_snapshot_build_slow", phase: "snapshot_materialize", durationMs: 2_400 }, "junk"];
    setBugReportAlerter({
      recentEvents: () => [],
      retainedEvents: () => [olderWarning],
      simDiagnostics: () => simEntries,
      alertPlayerBugReport,
      alertPlayerSuggestion: vi.fn()
    });
    const app = Fastify();
    registerBugReportRoutes(app);
    await app.inject({ method: "POST", url: "/api/bug-reports", payload: { description: "sim unavailable", clientContext: { me: "player-1" } } });
    const report = alertPlayerBugReport.mock.calls[0]![0];
    expect(report.serverEvents).toEqual([olderWarning]);
    expect(report.simDiagnostics).toEqual([simEntries[0]]);
    await app.close();
  });

  it("leaves the sim's lag dump off suggestions", async () => {
    const alertPlayerSuggestion = vi.fn<(report: BugReportInput) => void>();
    setBugReportAlerter({
      recentEvents: () => [],
      simDiagnostics: () => [{ at: Date.now(), event: "event_loop_blocked", durationMs: 3_000 }],
      alertPlayerBugReport: vi.fn(),
      alertPlayerSuggestion
    });
    const app = Fastify();
    registerBugReportRoutes(app);
    await app.inject({ method: "POST", url: "/api/suggestions", payload: { description: "more maps" } });
    expect(alertPlayerSuggestion.mock.calls[0]![0]).not.toHaveProperty("simDiagnostics");
    await app.close();
  });
});
