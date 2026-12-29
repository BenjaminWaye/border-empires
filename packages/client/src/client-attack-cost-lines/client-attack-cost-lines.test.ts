import { describe, expect, it } from "vitest";
import { attackManpowerLoss } from "@border-empires/shared";
import { NEARBY_WAR_RADIUS } from "@border-empires/game-domain";
import type { Tile } from "../client-types.js";
import { attackShortfallLine, attackSpendLine, nearbyWarGrowthLine, ownTownsNearFight, sheetNoteLines } from "./client-attack-cost-lines.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const town = (x: number, y: number, extra: Partial<Tile> = {}): Tile =>
  ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET" }, ...extra }) as Tile;
const stateWith = (tiles: Tile[], domainIds: string[] = []) => ({ me: "me", domainIds, tiles: new Map(tiles.map((t) => [keyFor(t.x, t.y), t])) });

describe("what an attack spends", () => {
  it("a garrisoned target costs the whole commitment, win or lose", () => {
    expect(attackSpendLine([{ commit: 120, fixedLoss: true, canFail: true }])).toBe("Spends 120 MP win or lose");
  });

  it("a defended frontier or Insurgent fight costs less when won than when beaten back", () => {
    const win = Math.round(attackManpowerLoss(60, true, 10, 13));
    const loss = Math.round(attackManpowerLoss(60, false, 10, 13));
    expect(attackSpendLine([{ commit: 60, fixedLoss: false, canFail: true, atkEff: 10, defEff: 13 }])).toBe(`Spends ${win} MP if won · ${loss} if beaten back`);
  });

  it("gives the worst case while the strengths load", () => {
    expect(attackSpendLine([{ commit: 60, fixedLoss: false, canFail: true }])).toBe("Spends 10 MP if won · up to 75 if beaten back");
  });

  it("adds up several targets, and a sure capture can't be beaten back", () => {
    expect(attackSpendLine([
      { commit: 120, fixedLoss: true, canFail: true },
      { commit: 60, fixedLoss: false, canFail: false }
    ])).toBe("Spends 130 MP win or lose");
    expect(attackSpendLine([])).toBe("");
  });
});

describe("nearby towns' growth", () => {
  it("counts own garrisoned towns within the sim's radius of the launch or target tile", () => {
    const state = stateWith([
      town(10, 10),
      town(10 + NEARBY_WAR_RADIUS, 10),
      town(10 + NEARBY_WAR_RADIUS + 1, 10), // one tile too far
      town(12, 12, { ownerId: "elin" }), // not yours
      town(9, 9, { ownershipState: "FRONTIER" }) // not garrisoned
    ]);
    expect(ownTownsNearFight(state, [{ x: 10, y: 10 }], keyFor)).toBe(2);
    expect(nearbyWarGrowthLine(state, [{ x: 10, y: 10 }, { x: 10, y: 11 }], keyFor)).toBe("May pause growth 1h in 2 of your towns");
    expect(nearbyWarGrowthLine(stateWith([town(10, 10)]), [{ x: 10, y: 10 }], keyFor)).toBe("May pause growth 1h in 1 of your towns");
  });

  it("says nothing with no town nearby, or with Citadel Reserves", () => {
    expect(nearbyWarGrowthLine(stateWith([town(40, 40)]), [{ x: 10, y: 10 }], keyFor)).toBe("");
    expect(nearbyWarGrowthLine(stateWith([town(10, 10)], ["afc-bastion-1"]), [{ x: 10, y: 10 }], keyFor)).toBe("");
  });

  it("puts each note on its own line, skipping empty ones", () => {
    expect(sheetNoteLines("a", "", "b")).toBe("a\nb");
  });
});

// Fast playtest run 4 (pt-predator): "Attack region" said "Spends 1210 MP" with 101 manpower on hand and no warning.
describe("an attack bigger than what the player holds", () => {
  const flag = { x: 1, y: 1, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 40.6, mode: "HOLD", updatedAt: 0 } } as unknown as Tile;
  const spends = Array.from({ length: 11 }, () => ({ commit: 110, fixedLoss: true, canFail: true }));

  it("says what the pool and flags hold", () => {
    expect(attackShortfallLine({ ...stateWith([flag]), manpower: 61 }, spends)).toBe("Pool and flags hold 101 MP · may stop short");
    expect(attackShortfallLine({ ...stateWith([]), manpower: 1200 }, spends)).toBe("Pool holds 1,200 MP · may stop short");
  });

  it("stays quiet when it fits", () => {
    expect(attackShortfallLine({ ...stateWith([flag]), manpower: 1170 }, spends)).toBe("");
  });
});
