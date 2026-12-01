// @vitest-environment happy-dom
// Regression (first-15 round 2, Priya): "Attack Connected Region (3)" read as 100% (the tapped frontier tile's
// odds) while the region's dock was 37%; the region attack lost on the dock and cost its launch tile. Every
// figure for one attack now comes from one calculation, and a multi-tile attack shows its weakest fight.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { hideEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "../client-launch-attack-effort/client-launch-attack-effort.js";
import { regionAttackAction } from "../client-tile-action-logic/client-tile-action-region-attack.js";
import { attackPreviewBreakdownForTarget } from "../client-queue-logic/client-attack-preview-logic.js";
import { attackOddsWatchKeys, resetAttackOddsWatchForTests, weakestAttackOdds, weakestOddsText } from "./client-attack-odds.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

/** A frontier Insurgent tile (a free capture, 100%) beside their garrisoned dock (37%), both bordering our tile. */
const setup = () => {
  const state = createInitialState();
  state.me = "me";
  state.manpowerCap = 1_000;
  const origin = { x: 556, y: 302, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" } as Tile;
  state.tiles.set(keyFor(556, 302), origin);
  state.tiles.set(keyFor(557, 302), { x: 557, y: 302, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "FRONTIER" } as Tile);
  state.tiles.set(keyFor(557, 303), { x: 557, y: 303, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED", dockId: "d1" } as Tile);
  const now = Date.now();
  state.attackPreviewCacheByKey.set("556,302->557,302", { fromKey: "556,302", toKey: "557,302", valid: true, winChance: 1, receivedAt: now });
  state.attackPreviewCacheByKey.set("556,302->557,303", { fromKey: "556,302", toKey: "557,303", valid: true, winChance: 0.37, receivedAt: now });
  return { state, origin, deps: { keyFor, pickOriginForTarget: () => origin } };
};

afterEach(() => {
  hideEffortConfirmSheet();
  resetAttackOddsWatchForTests();
});

describe("one odds figure per attack", () => {
  it("rates a region by its weakest tile, from the same previews the tiles show", () => {
    const { state, deps } = setup();
    const targets = [state.tiles.get("557,302")!, state.tiles.get("557,303")!];
    const odds = weakestAttackOdds(state, targets, () => undefined, deps);
    expect(odds.weakest?.winChance).toBe(0.37);
    expect(weakestOddsText(odds)).toBe("Lowest win 37% at (557, 303)");
    // The dock's own tile odds read the same preview.
    expect(attackPreviewBreakdownForTarget(state, targets[1]!, deps)).toBeUndefined(); // no breakdown sides cached
  });

  it("puts the region's lowest odds on the Attack Connected Region row and watches every region tile", () => {
    const { state, deps } = setup();
    const tapped = state.tiles.get("557,302")!;
    const row = regionAttackAction(state, tapped, ["557,302", "557,303"], { enabled: true, reason: "", cost: undefined }, deps);
    expect(row.label).toBe("Attack Connected Region (2)");
    expect(row.detail).toMatch(/^Lowest win 37% at \(557, 303\)\. /);
    expect(attackOddsWatchKeys("557,302")).toEqual(["557,302", "557,303"]);
  });

  it("shows the weakest target's odds and the launch-tile risk on the region sheet, not the tapped tile's 100%", () => {
    const { state, origin } = setup();
    const deps: AttackLaunchDeps = {
      keyFor, pickOriginForTarget: () => origin, isTileOwnedByAlly: () => false,
      queueSpecificTargets: vi.fn((keys: string[]) => ({ queued: keys.length, skipped: 0, queuedKeys: keys })),
      processActionQueue: vi.fn(() => true), attackQueueFailureReason: () => "nope", pushFeed: vi.fn(), showCaptureAlert: vi.fn(), hideTileActionMenu: vi.fn()
    };
    launchAttacksWithEffort(state, { targetKeys: ["557,302", "557,303"], scope: "region", selected: state.tiles.get("557,302") }, deps);
    const text = document.querySelector(".effort-confirm-overlay")?.textContent ?? "";
    expect(text).toContain("Lowest win 37% at (557, 303)");
    expect(text).not.toContain("100%");
    expect(text).toContain("If beaten back, you lose (556, 302)");
  });
});
