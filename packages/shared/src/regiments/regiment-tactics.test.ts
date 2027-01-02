import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "../config.js";
import { flagRegimentsSent } from "./flag-regiments.js";
import { flankingFlag, nextRegimentNumber, ordinal, regimentRank, regimentRanksMult, winsToNextRank, withBattleWon } from "./regiment-tactics.js";

const target = { x: 10, y: 10 };
const launch = { x: 9, y: 10 };

describe("flank", () => {
  it("takes a second flag on another side of the target", () => {
    const own = { x: 8, y: 10 };
    expect(flankingFlag(launch, target, [own])).toBeUndefined();
    expect(flankingFlag(launch, target, [own, { x: 12, y: 10 }])).toEqual({ x: 12, y: 10 });
    expect(flankingFlag(launch, target, [own, { x: 10, y: 8 }])).toEqual({ x: 10, y: 8 });
  });

  it("gives nothing for two flags on the same side, or one too far off", () => {
    const own = { x: 8, y: 10 };
    expect(flankingFlag(launch, target, [own, { x: 8, y: 11 }])).toBeUndefined();
    expect(flankingFlag(launch, target, [own, { x: 14, y: 10 }])).toBeUndefined();
  });

  it("counts a helper at the target for a march still on its way", () => {
    expect(flankingFlag({ x: 0, y: 10 }, target, [{ x: 0, y: 10 }, { x: 11, y: 10 }])).toEqual({ x: 11, y: 10 });
  });

  it("works over the map's seam", () => {
    expect(flankingFlag({ x: WORLD_WIDTH - 1, y: 5 }, { x: 0, y: 5 }, [{ x: WORLD_WIDTH - 1, y: 5 }, { x: 1, y: 5 }])).toEqual({ x: 1, y: 5 });
  });
});

describe("ranks", () => {
  it("come from battles won", () => {
    expect([0, 2, 3, 7, 8, 30].map((wins) => regimentRank(wins).name)).toEqual(["Recruit", "Recruit", "Veteran", "Veteran", "Elite", "Elite"]);
    expect(winsToNextRank(2)).toMatchObject({ wins: 1, rank: { name: "Veteran" } });
    expect(winsToNextRank(8)).toBeUndefined();
  });

  it("are worth their share of what was sent", () => {
    expect(regimentRanksMult([{ size: 100, wins: 8 }], 100)).toBe(1.2);
    expect(regimentRanksMult([{ size: 100, wins: 3 }, { size: 100 }], 200)).toBe(1.05);
    expect(regimentRanksMult([{ size: 100, wins: 3 }], 200)).toBe(1.05);
    expect(regimentRanksMult([], 200)).toBe(1);
  });

  it("send the most experienced of equally strong regiments", () => {
    const flag = [{ id: "a", homeX: 0, homeY: 0, size: 100 }, { id: "b", homeX: 0, homeY: 0, size: 100, wins: 4 }];
    expect(flagRegimentsSent(flag, 200, 100).map((r) => r.id)).toEqual(["b"]);
    expect(flagRegimentsSent(flag, 200, 200)).toHaveLength(2);
    expect(flagRegimentsSent(flag, 200, 15)).toEqual([]);
    // An AI House's loose manpower goes first.
    expect(flagRegimentsSent(flag, 400, 200)).toEqual([]);
  });

  it("count a won battle for the ones that fought", () => {
    expect(withBattleWon([{ id: "a" }, { id: "b", wins: 2 }], new Set(["b"]))).toEqual([{ id: "a" }, { id: "b", wins: 3 }]);
  });
});

it("numbers a House's regiments", () => {
  expect(nextRegimentNumber([])).toBe(1);
  expect(nextRegimentNumber([{ no: 4 }, {}])).toBe(5);
  expect([1, 2, 3, 4, 11, 12, 13, 21, 102].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "102nd"]);
});
