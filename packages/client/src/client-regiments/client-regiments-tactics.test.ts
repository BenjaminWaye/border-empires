// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dismissBattleBanner, battleBannerText, noteBattleEnd, syncBattleBanner } from "../client-battle-banner/client-battle-banner.js";
import type { Tile } from "../client-types.js";
import { rememberRegimentBattleOdds, resetRegimentBattleOdds } from "./client-regiments-battle-odds.js";
import { guardFacts } from "./client-regiments-guard.js";
import { resetRegimentPromotions, watchRegimentPromotions } from "./client-regiments-promotions.js";
import { REGIMENT_RANKS_NOTE, regimentRecordText, regimentRecordsHtml } from "./client-regiments-roster.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { flankLine, goalSupplyLine } from "./client-regiments-tactics.js";

const flag = (x: number, y: number, count = 1, ownerId = "me", wins = 0): Tile =>
  ({ x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", muster: { ownerId, amount: count * 100, mode: "HOLD", updatedAt: 0, regiments: Array.from({ length: count }, (_, i) => ({ id: `${x}-${i}`, homeX: 1, homeY: 1, size: 100, no: i + 1, wins })) } }) as unknown as Tile;
const enemy = { x: 10, y: 10, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED" } as Tile;
const world = (...tiles: Tile[]): Map<string, Tile> => new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile]));

beforeEach(() => {
  resetRegimentPromotions();
  dismissBattleBanner();
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
});
afterEach(() => {
  resetClientRegiments();
  resetRegimentBattleOdds();
});

describe("what the attack sheets say about placing flags", () => {
  it("names the flag that flanks, and says how to get one without it", () => {
    const state = { me: "me", tiles: world(enemy, flag(9, 10), flag(12, 10)) };
    expect(flankLine(state, { x: 9, y: 10 }, enemy)).toBe("Flanked from (12, 10) · +25% attack");
    expect(flankLine({ me: "me", tiles: world(enemy, flag(9, 10), flag(9, 11)) }, { x: 9, y: 10 }, enemy)).toBe("No flank · a second flag on another side: +25%");
    // Open frontier takes no battle.
    expect(flankLine(state, { x: 9, y: 10 }, { ...enemy, ownershipState: "FRONTIER" })).toBe("");
  });

  it("counts a marching flag where it will attack from, not where it stands", () => {
    // Two flags east of the target; one marches round to its west side.
    const state = { me: "me", tiles: world(enemy, flag(12, 10), flag(12, 11)) };
    expect(flankLine(state, { x: 11, y: 10 }, enemy)).toContain("No flank");
    expect(flankLine(state, { x: 9, y: 10 }, enemy, { x: 12, y: 10 })).toContain("Flanked from (12, 11)");
  });

  it("never claims a flank the server's odds leave out", () => {
    rememberRegimentBattleOdds("10,10", { units: 1, regiments: 0, strength: 0, flanked: false, odds: [] });
    expect(flankLine({ me: "me", tiles: world(enemy, flag(9, 10), flag(12, 10)) }, { x: 9, y: 10 }, enemy)).toContain("No flank");
  });

  it("warns about a goal out of supply, but not at a town or before the server sent it", () => {
    const state = { me: "me", tiles: world(), serverReach: new Set(["1,1"]) };
    expect(goalSupplyLine(state, enemy)).toBe("Out of supply there: no healing");
    expect(goalSupplyLine({ ...state, serverReach: new Set(["10,10"]) }, enemy)).toBe("");
    expect(goalSupplyLine({ me: "me", tiles: world() }, enemy)).toBe("");
  });
});

describe("a rival's army in the tile panel", () => {
  it("counts the regiments on its flag and the ones an attack would meet", () => {
    const rival = flag(10, 10, 2, "ai-1");
    rememberRegimentBattleOdds("10,10", { units: 3, regiments: 2, strength: 170, flanked: false, odds: [] });
    expect(guardFacts(rival, { me: "me" })).toEqual([
      { label: "Flag", value: "2 regiments, 200 strong" },
      { label: "Defended by", value: "Garrison + 2 regiments, 170 strong" }
    ]);
    rememberRegimentBattleOdds("10,10", { units: 1, regiments: 0, strength: 0, odds: [] });
    expect(guardFacts(enemy, { me: "me" })).toEqual([{ label: "Defended by", value: "Garrison" }]);
  });
});

describe("a regiment's record", () => {
  it("has its number, rank and wins", () => {
    expect(regimentRecordText({ size: 100, no: 3, wins: 4 })).toBe("3rd Regiment · Veteran · 4 battles won, 4 more for Elite · Full strength");
    expect(regimentRecordsHtml([{ size: 100, no: 3, wins: 4 }])).toContain("★");
    expect(regimentRecordsHtml([{ size: 100, no: 1 }])).not.toContain("★");
    expect(REGIMENT_RANKS_NOTE).toBe("3 battles won: Veteran ★, 10% stronger · 8: Elite ★★, 20%");
  });

  it("puts a new rank on the battle's banner, and none on the first look", () => {
    document.body.innerHTML = '<div><div id="hud-v2-bar"></div></div>';
    const at = (wins: number) => ({ me: "me", tiles: world(flag(9, 10, 1, "me", wins)) });
    noteBattleEnd({ x: 1, y: 1, end: "won", place: "", loss: 0, theirs: 50, coin: 0 }, 0);
    watchRegimentPromotions(at(2), 0);
    watchRegimentPromotions(at(3), 3_000);
    syncBattleBanner(document, true, 3_000);
    expect(document.getElementById("battle-banner")?.textContent).toContain("theirs 50 · 1st Regiment is now Veteran");
    expect(battleBannerText([{ x: 1, y: 1, end: "won", place: "", loss: 5, coin: 0 }])?.detail).toBe("Your regiments lost 5");
  });
});
