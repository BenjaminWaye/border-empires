import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { liveBattleOdds } from "../client-battle-progress/client-battle-odds.js";
import { musterStatusText } from "../client-side-panel-html/client-side-panel-html.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { withFlagFacts } from "./client-regiments-flag-facts.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const on = (): void => void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
const regiment = (id: string, size: number) => ({ id, homeX: 0, homeY: 0, size });

// Six-player playtest 2026-12-30.
describe("what a flag's row says about its regiments", () => {
  afterEach(() => resetClientRegiments());

  // Mark's pool fell from 50 to 7 and Jay's by 75, and no screen said their hurt regiments were healing.
  it("says what its hurt regiments draw from the pool", () => {
    on();
    const state = createInitialState();
    state.me = "me";
    state.manpower = 300;
    state.serverReach = new Set(["5,5"]);
    const flag = { x: 5, y: 5, mode: "HOLD" as const, amount: 164, regiments: [regiment("a", 88), regiment("b", 76)] };
    expect(musterStatusText(withFlagFacts(state, [flag])[0]!, 0)).toContain("2 regiments healing: 36 MP from your pool.");
    expect(withFlagFacts(state, [{ ...flag, x: 9 }])[0]!.healing).toBe("Out of supply: 2 regiments can't heal here.");
  });

  // Jay: 89% on the attack sheet, 70% on the tile during the same fight.
  it("shows no odds in a fight unless the server sent them", () => {
    const tile = { x: 1, y: 1, terrain: "LAND", ownerId: "barbarian-1" } as Tile;
    expect(liveBattleOdds(createInitialState(), tile, () => 0.7)?.attackerShare).toBe(0.7);
    on();
    expect(liveBattleOdds(createInitialState(), tile, () => 0.7)).toBeUndefined();
  });
});
