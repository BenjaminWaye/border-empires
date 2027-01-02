import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { liveBattleOdds } from "../client-battle-progress/client-battle-odds.js";
import { musterStatusText } from "../client-side-panel-html/client-side-panel-html.js";
import { resetMarchTargetsForTest } from "../client-march-targets/client-march-targets.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { withFlagFacts } from "./client-regiments-flag-facts.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const on = (): void => void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
const regiment = (id: string, size: number) => ({ id, homeX: 0, homeY: 0, size });

// Six-player playtest 2026-12-30.
describe("what a flag's row says about its regiments", () => {
  afterEach(() => { resetClientRegiments(); resetMarchTargetsForTest(); });

  // Mark's pool fell from 50 to 7 and Jay's by 75, and no screen said their hurt regiments were healing.
  it("says what its hurt regiments draw from the pool", () => {
    on();
    const state = createInitialState();
    state.me = "me";
    state.manpower = 300;
    state.serverReach = new Set(["5,5"]);
    const flag = { x: 5, y: 5, mode: "HOLD" as const, amount: 164, regiments: [regiment("a", 88), regiment("b", 76)] };
    expect(musterStatusText(withFlagFacts(state, [flag])[0]!, 0)).toContain("2 regiments healing: 36 MP from your pool.");
    expect(withFlagFacts(state, [{ ...flag, x: 9 }])[0]!.healing).toBe("Out of supply: 2 regiments can't heal here. Send them home to heal.");
  });

  // Six-player playtest 2027-01-04 (pt-oldphone): "Pick the next target" stood there all day with none in reach.
  it("marks a lone idle army that has no target", () => {
    on();
    const state = createInitialState();
    state.me = "me";
    const army = { x: 5, y: 5, mode: "HOLD" as const, amount: 100, regiments: [regiment("a", 100)], awaitingOrders: { at: 0 } };
    expect(withFlagFacts(state, [army])[0]!.noTargets).toBe(true);
    expect(withFlagFacts(state, [{ ...army, inFlight: true }])[0]!.noTargets).toBeUndefined();
    for (let x = 4; x < 9; x += 1) state.tiles.set(`${x},5`, { x, y: 5, terrain: "LAND", ...(x === 8 ? { ownerId: "ai-1", ownershipState: "SETTLED" } : {}) } as Tile);
    resetMarchTargetsForTest();
    expect(withFlagFacts(state, [army])[0]!.noTargets).toBeUndefined();
  });

  // Jay: 89% on the attack sheet, 70% on the tile during the same fight.
  it("shows no odds in a fight unless the server sent them", () => {
    const tile = { x: 1, y: 1, terrain: "LAND", ownerId: "barbarian-1" } as Tile;
    expect(liveBattleOdds(createInitialState(), tile, () => 0.7)?.attackerShare).toBe(0.7);
    on();
    expect(liveBattleOdds(createInitialState(), tile, () => 0.7)).toBeUndefined();
  });
});
