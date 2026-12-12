import { describe, expect, it } from "vitest";
import { capturedTileWillAutoSettle } from "./runtime-out-of-reach-auto-settle.js";

const base = {
  playerId: "player-1",
  isAnchorStructureTile: true,
  hasCapturedBuilding: false,
  targetBeyondReach: true,
  targetInOwnReach: false,
  canAutoSettleCapturedAnchor: () => true
};

describe("capturedTileWillAutoSettle and the towns auto-settle opt-in", () => {
  it("auto-settles a captured out-of-reach anchor when the player allows towns (or has no prefs)", () => {
    expect(capturedTileWillAutoSettle(base)).toBe(true);
    expect(capturedTileWillAutoSettle({ ...base, isAnchorAutoSettleAllowed: () => true })).toBe(true);
  });

  it("leaves a captured anchor FRONTIER when the player opted out of towns", () => {
    expect(capturedTileWillAutoSettle({ ...base, isAnchorAutoSettleAllowed: () => false })).toBe(false);
  });

  it("does not auto-settle a captured anchor inside reach (the player can SETTLE it by hand)", () => {
    expect(capturedTileWillAutoSettle({ ...base, targetBeyondReach: false })).toBe(false);
  });

  it("auto-settles a captured building inside reach", () => {
    expect(capturedTileWillAutoSettle({ ...base, isAnchorStructureTile: false, hasCapturedBuilding: true, targetBeyondReach: false, targetInOwnReach: true })).toBe(true);
  });

  // Review of PR #3281: a contested zone (2+ players' anchors overlap) is not "beyond reach", but it is not the
  // capturer's own reach either, so a manual SETTLE there is refused and the capture must not auto-settle it.
  it("leaves a captured building in a contested zone outside your own reach FRONTIER", () => {
    expect(capturedTileWillAutoSettle({ ...base, isAnchorStructureTile: false, hasCapturedBuilding: true, targetBeyondReach: false, targetInOwnReach: false })).toBe(false);
  });

  it("leaves a captured building beyond reach FRONTIER unless it makes its own reach (owner rule 2026-12-12)", () => {
    const building = { ...base, isAnchorStructureTile: false, hasCapturedBuilding: true };
    expect(capturedTileWillAutoSettle(building)).toBe(false);
    expect(capturedTileWillAutoSettle({ ...building, capturedBuildingMakesReach: true })).toBe(true);
  });

  it("still auto-settles captured buildings in reach: the towns toggle governs anchors only", () => {
    expect(
      capturedTileWillAutoSettle({ ...base, isAnchorStructureTile: false, hasCapturedBuilding: true, targetBeyondReach: false, targetInOwnReach: true, isAnchorAutoSettleAllowed: () => false })
    ).toBe(true);
  });
});
