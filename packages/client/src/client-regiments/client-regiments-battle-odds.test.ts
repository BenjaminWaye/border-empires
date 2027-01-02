import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { attackOddsAtCommit } from "../client-attack-odds/client-attack-odds.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { regimentBattleOddsFor, regimentWinCostLine, rememberRegimentBattleOdds, resetRegimentBattleOdds } from "./client-regiments-battle-odds.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const battle = { units: 2, odds: [{ ratio: 1, regiments: 2, winChance: 0.18 }, { ratio: 2, regiments: 4, winChance: 0.85 }, { ratio: 3, regiments: 6, winChance: 0.86 }, { ratio: 4, regiments: 8, winChance: 0.85 }] };
const keyFor = (x: number, y: number): string => `${x},${y}`;

describe("battle odds on the regiment Attack sheet", () => {
  afterEach(() => {
    resetRegimentBattleOdds();
    resetClientRegiments();
  });

  // Playtest 2026-12-26: the sheet showed the single roll (scaled to the commitment) for what the sim fights as a battle.
  it("reads the battle's odds at the effort's ratio instead of the single roll", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] }, 1_000);
    const state = createInitialState();
    state.me = "me";
    const target = { x: 5, y: 5, terrain: "LAND", ownerId: "them", ownershipState: "SETTLED" } as Tile;
    rememberRegimentBattleOdds("5,5", battle);
    const deps = { keyFor, pickOriginForTarget: () => undefined };
    expect(attackOddsAtCommit(state, target, undefined, deps)).toBe(0.85); // Normal: 2:1
    expect(attackOddsAtCommit(state, target, 30, deps)).toBe(0.18); // Light: 1:1
  });

  // Six-player playtest 2027-01-07 (pt-warlord): "Win chance 100%", then all 181 lost.
  it("never promises a battle", () => {
    rememberRegimentBattleOdds("5,5", { units: 1, odds: [{ ratio: 3, regiments: 3, winChance: 1 }], between: [{ regiments: 4, winChance: 0.998 }] });
    expect(regimentBattleOddsFor("5,5")).toMatchObject({ odds: [{ winChance: 0.99 }], between: [{ winChance: 0.99 }] });
  });

  // Six-player playtest 2027-01-05 (pt-predator): 91% on the card, then 270 of 518 lost, and nothing had said so.
  it("says what a win costs at the chosen ratio, and nothing when the server sent none", () => {
    rememberRegimentBattleOdds("5,5", { units: 1, odds: [{ ratio: 1, regiments: 1, winChance: 0.4, winCost: { low: 43, high: 81 } }, { ratio: 2, regiments: 2, winChance: 0.9, winCost: { low: 4, high: 62 } }, { ratio: 3, regiments: 3, winChance: 1 }] });
    expect(regimentWinCostLine("5,5", 1)).toBe("A win usually costs 40–90 strength, a loss up to 100");
    expect(regimentWinCostLine("5,5", 2)).toBe("A win usually costs up to 70 strength, a loss up to 200");
    expect(regimentWinCostLine("5,5", 3)).toBe("");
    expect(regimentWinCostLine("6,6", 1)).toBe("");
  });

  it("forgets a target's battle when a newer preview has none", () => {
    rememberRegimentBattleOdds("5,5", battle);
    rememberRegimentBattleOdds("5,5", undefined);
    expect(regimentBattleOddsFor("5,5")).toBeUndefined();
  });
});
