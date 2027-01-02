import { afterEach, describe, expect, it } from "vitest";
import {
  actionMarkerLifeMs, ACTION_MARKER_CAP, ACTION_MARKER_MS, ACTION_MARKER_WAIT_MS, LONG_ACTION_MARKER_MS,
  actionMarkerOpacity, FIGHT_RESULT_READ_MS, fightResultShowing, liveActionMarkers, pendingActionMarkers, resetActionMarkers, showActionMarker, showQueuePlaceMarker, showWinMarker
} from "./client-action-markers.js";

afterEach(() => resetActionMarkers());

describe("action markers", () => {
  it("keeps a long line up long enough to read", () => {
    showActionMarker(1, 1, "March: +17 tiles, −690 MP · +17 score once garrisoned", 100);
    liveActionMarkers(100, false);
    expect(liveActionMarkers(100 + LONG_ACTION_MARKER_MS - 1, false)).toHaveLength(1);
    expect(liveActionMarkers(100 + LONG_ACTION_MARKER_MS, false)).toHaveLength(0);
  });

  // Regression (fast playtest run 13, pt-oldphone): the only word of a lost battle was gone in 4 s.
  it("keep a lost fight up as long as a win", () => {
    expect(actionMarkerLifeMs("Beaten back · −335 MP")).toBe(LONG_ACTION_MARKER_MS);
    expect(actionMarkerLifeMs("+1 tile")).toBe(ACTION_MARKER_MS);
  });

  it("start their clock when shown and are gone once they have faded", () => {
    showActionMarker(3, 4, "+1 tile", 0);
    const [marker] = liveActionMarkers(100, false);
    expect(marker).toMatchObject({ x: 3, y: 4, label: "+1 tile", startedAt: 100 });
    expect(liveActionMarkers(100 + ACTION_MARKER_MS - 1, false)).toHaveLength(1);
    expect(liveActionMarkers(100 + ACTION_MARKER_MS, false)).toHaveLength(0);
    expect(pendingActionMarkers()).toHaveLength(0);
  });

  // Notice gate (#3070): a deal agreed while Diplomacy is open must not fade out unseen behind it.
  it("wait while the notice gate holds, then start from when it opens", () => {
    showActionMarker(3, 4, "Trade agreed", 0);
    expect(liveActionMarkers(5_000, true)).toHaveLength(0);
    const [marker] = liveActionMarkers(9_000, false);
    expect(marker?.startedAt).toBe(9_000);
  });

  it("drop a marker the gate held back too long", () => {
    showActionMarker(3, 4, "Trade agreed", 0);
    expect(liveActionMarkers(ACTION_MARKER_WAIT_MS + 1, true)).toHaveLength(0);
    expect(liveActionMarkers(ACTION_MARKER_WAIT_MS + 2, false)).toHaveLength(0);
  });

  it("keep one marker per tile and at most the cap", () => {
    showActionMarker(3, 4, "+1 tile", 0);
    showActionMarker(3, 4, "Hydrogarden started", 1);
    expect(pendingActionMarkers().map((m) => m.label)).toEqual(["Hydrogarden started"]);
    for (let i = 0; i < ACTION_MARKER_CAP + 2; i += 1) showActionMarker(10 + i, 0, "+1 tile", 2);
    expect(pendingActionMarkers()).toHaveLength(ACTION_MARKER_CAP);
    expect(pendingActionMarkers()[0]?.x).toBe(12);
  });

  it("ignore an empty label or a bad tile", () => {
    showActionMarker(3, 4, "  ");
    showActionMarker(Number.NaN, 4, "+1 tile");
    expect(pendingActionMarkers()).toHaveLength(0);
  });

  it("fade in, hold, then fade out to nothing", () => {
    showActionMarker(3, 4, "+1 tile", 0);
    const [marker] = liveActionMarkers(0, false);
    if (!marker) throw new Error("no marker");
    expect(actionMarkerOpacity(marker, 0)).toBe(0);
    expect(actionMarkerOpacity(marker, ACTION_MARKER_MS / 2)).toBe(1);
    const late = actionMarkerOpacity(marker, ACTION_MARKER_MS * 0.9);
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThan(0.5);
    expect(actionMarkerOpacity(marker, ACTION_MARKER_MS)).toBe(0);
  });

  // PR #3304 review: rapid queue taps must not evict server confirmations from the ACTION_MARKER_CAP pool.
  it("keeps only the newest queue-place marker and leaves server markers alone", () => {
    showActionMarker(1, 1, "Trade agreed", 0);
    for (let i = 0; i < 10; i += 1) showQueuePlaceMarker(10 + i, 0, i + 2, 1);
    expect(pendingActionMarkers().map((m) => m.label)).toEqual(["Trade agreed", "Queued #11"]);
  });

  // An AFC module's "docked" marker is raised when it sets off and must not beat it to the ground.
  it("hold back a marker raised for a later moment", () => {
    showActionMarker(3, 4, "Masonry docked", 0, 1_000);
    expect(liveActionMarkers(999, false)).toHaveLength(0);
    expect(liveActionMarkers(1_000, false)[0]?.startedAt).toBe(1_000);
  });

  it("a second landing on the tile replaces the first only once it is down itself", () => {
    showActionMarker(3, 4, "Masonry docked", 0, 1_000);
    showActionMarker(3, 4, "Trade docked", 500, 1_000);
    expect(liveActionMarkers(1_000, false).map((m) => m.label)).toEqual(["Masonry docked"]);
    expect(liveActionMarkers(1_500, false).map((m) => m.label)).toEqual(["Trade docked"]);
    expect(pendingActionMarkers()).toHaveLength(1);
  });

  // Six-player playtest 2026-12-31 (pt-warlord): "The 'Victory' labels pile on top of each other and hide the tower being fought over."
  it("counts nearby plain wins on one marker, and leaves prizes, battles and far wins their own", () => {
    showWinMarker(10, 10, "Victory", 100);
    showWinMarker(11, 10, "Victory", 200);
    showWinMarker(12, 11, "Victory", 300);
    showWinMarker(40, 40, "Victory", 300);
    showWinMarker(12, 12, "Victory · lost 78 of 400", 300);
    showWinMarker(13, 12, "Camp taken", 300, true);
    expect(liveActionMarkers(300, false).map((m) => `${m.label} @${m.x},${m.y}`)).toEqual([
      "3 tiles taken @12,11", "Victory @40,40", "Victory · lost 78 of 400 @12,12", "Camp taken @13,12"
    ]);
    expect(fightResultShowing(400)).toBe(true);
  });

  // Fast playtest run 16 (pt-predator): a House's first envoy opened over "Camp taken" the moment it came up.
  it("says a fight's result is being read, for its first seconds only, and not for other markers", () => {
    showActionMarker(1, 1, "Garrisoned", 100);
    expect(fightResultShowing(200)).toBe(false);
    showActionMarker(2, 2, "Camp taken · +35 coin", 1_000, 0, true);
    liveActionMarkers(1_000, false);
    expect(fightResultShowing(1_000 + FIGHT_RESULT_READ_MS - 1)).toBe(true);
    expect(fightResultShowing(1_000 + FIGHT_RESULT_READ_MS)).toBe(false);
  });
});
