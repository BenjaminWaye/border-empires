import { describe, expect, it } from "vitest";
import { REGIMENT_COIN_PER_DAY, regimentsCoinPerMinute, regimentsPaidFor, regimentsUnpaid } from "./regiment-coin-upkeep.js";
import type { RegimentState } from "./regiments.js";

const regiment = (id: string, homeX: number, status: RegimentState["status"] = "STATIONED"): RegimentState => ({ id, homeX, homeY: 0, size: 100, status });
const fortRoom = (rooms: Record<number, number>) => (x: number): number => rooms[x] ?? 0;

describe("regiment Coin upkeep (owner 2026-12-27: forts pay)", () => {
  it("bills a regiment in a town, on the march or on a flag, 1 Coin a day each", () => {
    expect(REGIMENT_COIN_PER_DAY).toBe(1);
    const billed = regimentsPaidFor([regiment("a", 1), regiment("b", 1, "MARCHING")], 2, fortRoom({}));
    expect(billed).toBe(4);
    expect(regimentsCoinPerMinute(billed) * 1440).toBeCloseTo(4);
  });

  it("bills none standing in a fort, and nothing still training", () => {
    expect(regimentsPaidFor([regiment("a", 1), regiment("b", 1), regiment("c", 1), regiment("d", 2, "TRAINING")], 0, fortRoom({ 1: 3 }))).toBe(0);
  });

  it("bills a fort's regiment once it leaves for a flag", () => {
    expect(regimentsPaidFor([regiment("a", 1), regiment("b", 1, "MARCHING")], 1, fortRoom({ 1: 3 }))).toBe(2);
  });

  it("covers only as many as the fort has room for, at a town with a fort", () => {
    expect(regimentsPaidFor(["a", "b", "c", "d", "e"].map((id) => regiment(id, 1)), 0, fortRoom({ 1: 3 }))).toBe(2);
  });

  it("is unpaid only when the Coin is gone and income doesn't cover it", () => {
    const base = { coin: 0.4, incomePerMinute: 1, upkeepPerMinute: 2, regimentCoinPerMinute: 1 };
    expect(regimentsUnpaid(base)).toBe(true);
    expect(regimentsUnpaid({ ...base, coin: 1 })).toBe(false);
    expect(regimentsUnpaid({ ...base, incomePerMinute: 2 })).toBe(false);
    expect(regimentsUnpaid({ ...base, regimentCoinPerMinute: 0 })).toBe(false);
  });
});
