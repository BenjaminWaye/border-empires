// Regression (merge of Attack Region's follow-ups into standing regiments, 2026-12-29): the follow-ups let the manpower
// pool pay, priced a battle in raw manpower, and turned a Light (1:1) attack into a Normal one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE, REGIMENT_SIZE } from "@border-empires/shared";
import { attackCommitForTarget, attackEffortFloorForTarget } from "../client-attack-commit/client-attack-commit.js";
import { regimentAttackRatio } from "../client-regiments/client-regiments-attack-sheet.js";
import { rememberRegimentBattleOdds, resetRegimentBattleOdds } from "../client-regiments/client-regiments-battle-odds.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { followRegionAttack, stopRegionAttacks, type RegionAttackDeps } from "./client-region-attack.js";

/** Garrisoned enemy tiles at (1,0) and (1,1) beside your flag of `regiments`, with a full manpower pool. */
const world = (regiments: number, effort: number) => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 5_000;
  state.manpowerCap = 5_000;
  const held = Array.from({ length: regiments }, (_, i) => ({ id: `r${i}`, strength: REGIMENT_SIZE }));
  state.tiles.set("0,0", { x: 0, y: 0, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: regiments * REGIMENT_SIZE, mode: "HOLD", updatedAt: 0, regiments: held } } as unknown as Tile);
  for (const y of [0, 1]) state.tiles.set(`1,${y}`, { x: 1, y, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED" } as Tile);
  const sent: string[] = [];
  const deps: RegionAttackDeps = {
    pickOriginForTarget: () => state.tiles.get("0,0"),
    isTileOwnedByAlly: () => false,
    queueSpecificTargets: (keys) => {
      sent.push(...keys);
      for (const key of keys) {
        const [x = 0, y = 0] = key.split(",").map(Number);
        state.actionQueue.push({ x, y } as (typeof state.actionQueue)[number]);
      }
      return { queuedKeys: keys };
    },
    processActionQueue: () => true
  };
  followRegionAttack(state, { targetKeys: ["1,0", "1,1"], queuedKeys: [], effort }, deps);
  return { state, sent };
};

describe("region attack with regiments on", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] });
  });
  afterEach(() => {
    resetClientRegiments();
    resetRegimentBattleOdds();
    vi.useRealTimers();
  });

  it("does not let the manpower pool pay, and says it ran out of regiments", () => {
    const { state, sent } = world(0, 1);
    vi.advanceTimersByTime(6_000);
    expect(sent).toEqual([]);
    expect(state.captureAlert?.detail).toContain("out of regiments");
  });

  it("sends only the attacks the flag has regiments for", () => {
    rememberRegimentBattleOdds("1,0", { units: 2, odds: [{ ratio: 2, regiments: 4, winChance: 0.9 }] });
    const { state, sent } = world(5, 1);
    vi.advanceTimersByTime(1_000);
    expect(sent).toEqual(["1,0"]);
    stopRegionAttacks(state);
  });

  it("keeps a Light attack at 1:1", () => {
    const { state, sent } = world(2, 0.5);
    vi.advanceTimersByTime(1_000);
    expect(sent).toEqual(["1,0", "1,1"]);
    const tile = state.tiles.get("1,0")!;
    expect(regimentAttackRatio(attackCommitForTarget(state, 1, 0) ?? 0, attackEffortFloorForTarget(tile, state))).toBe(1);
    stopRegionAttacks(state);
  });
});
