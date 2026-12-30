// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { WORLD_MAP_HINT_COOLDOWN_MS, WORLD_MAP_HINT_ID, WORLD_MAP_HINT_MS, noteZoomOutAttempt, resetWorldMapHintForTests, worldMapHintDiagnostics } from "./client-world-map-hint.js";

const hint = (): HTMLElement | null => document.getElementById(WORLD_MAP_HINT_ID);

afterEach(() => {
  resetWorldMapHintForTests();
  vi.useRealTimers();
});

describe("the world map nudge", () => {
  // Regression (first-15 r4, pt-explorer): zooming out as far as it goes, looking for the whole world, said
  // nothing about the world map, which he never found.
  it("offers the world map when a zoom-out pushes against the limit", () => {
    noteZoomOutAttempt(10, true, 10, 1_000);
    expect(hint()?.textContent).toContain("See the whole world");
  });

  it("stays away while zooming in, or out with room to spare", () => {
    noteZoomOutAttempt(10, false, 10, 1_000);
    noteZoomOutAttempt(24, true, 10, 1_000);
    expect(hint()).toBeNull();
    expect(worldMapHintDiagnostics.shown).toBe(0);
  });

  // Regression (fast playtest run 7, pt-explorer): it was gone before a slow tap landed.
  it("waits for a slow tap, anywhere on the pill", () => {
    vi.useFakeTimers();
    noteZoomOutAttempt(10, true, 10, 1_000);
    vi.advanceTimersByTime(12_000);
    expect(hint()).not.toBeNull();
    hint()?.querySelector("span")?.click();
    expect(hint()).toBeNull();
  });

  // Regression (fast playtest run 13, pt-warlord and pt-oldphone): it lay over the flight report and the placement banner.
  it("does not lie over another card, and goes when you zoom back in", () => {
    const report = document.createElement("div");
    report.id = "scout-report-card";
    document.body.appendChild(report);
    noteZoomOutAttempt(10, true, 10, 1_000);
    expect(hint()).toBeNull();
    expect(worldMapHintDiagnostics.coveredCard).toBe(1);
    report.style.display = "none";
    noteZoomOutAttempt(10, true, 10, 2_000);
    expect(hint()).not.toBeNull();
    noteZoomOutAttempt(10, false, 10, 3_000); // a pinch wavering at the limit
    expect(hint()).not.toBeNull();
    noteZoomOutAttempt(12, false, 10, 3_100);
    expect(hint()).toBeNull();
    report.remove();
  });

  it("goes after a few seconds and does not come back straight away", () => {
    vi.useFakeTimers();
    noteZoomOutAttempt(10, true, 10, 1_000);
    vi.advanceTimersByTime(WORLD_MAP_HINT_MS);
    expect(hint()).toBeNull();
    noteZoomOutAttempt(10, true, 10, 1_000 + WORLD_MAP_HINT_MS);
    expect(hint()).toBeNull();
    expect(worldMapHintDiagnostics.cooledDown).toBe(1);
    noteZoomOutAttempt(10, true, 10, 1_000 + WORLD_MAP_HINT_COOLDOWN_MS);
    expect(hint()).not.toBeNull();
  });
});
