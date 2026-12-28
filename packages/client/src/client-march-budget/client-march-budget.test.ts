import { describe, expect, it } from "vitest";
import { marchBudget, marchBudgetLine } from "./client-march-budget.js";
import { winChanceEntriesAlongLine } from "../client-win-chance-paint-trigger.js";
import type { Tile } from "../client-types.js";

const enemy = (x: number, y: number, extra: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED", ...extra }) as Tile;

// Regression (fast playtest run 6, pt-warlord): the sheet quoted the town at the whole 1,050 while the tile in front took it.
describe("march budget on the Commit march sheet", () => {
  const way = enemy(1, 0);
  const town = enemy(2, 0);
  const state = { tiles: new Map([["1,0", way], ["2,0", town]]), me: "me" };
  const at = (pool: number | undefined) =>
    marchBudget(state, { fights: [{ x: 1, y: 0, tile: way }, { x: 2, y: 0, tile: town }], target: town, targetTile: town, commit: 1_000, held: 1_000, pool, nowMs: 0 });

  it("gives the tile on the way a quarter and says what is left for the target", () => {
    const budget = at(0);
    expect(budget.byTile.get("1,0")).toEqual({ committedManpower: 250, baseMusterCost: 60 });
    expect(budget.leftForTarget).toBe(750);
    expect(marchBudgetLine(budget, true)).toBe("On the way: 1 fight, ~250 manpower. ~750 left for the target.");
  });

  it("keeps the whole commitment for the target when the pool refills the flag", () => {
    expect(at(400).leftForTarget).toBe(1_000);
    expect(at(undefined).leftForTarget).toBe(1_000);
  });

  it("scores the arrow's label on the way at that tile's share", () => {
    const labels = winChanceEntriesAlongLine(state, 0, 0, 2, 0, (x, y) => `${x},${y}`, { committedManpower: 750, baseMusterCost: 60, byTile: at(0).byTile }, () => 0.2);
    // 0.2 is 1:4; 250/60 makes it 1.04:1, 750/60 makes it 3.1:1.
    expect(labels[0]?.winChance).toBeCloseTo(0.51, 2);
    expect(labels[1]?.winChance).toBeCloseTo(0.758, 2);
  });

  it("says nothing with nothing in the way", () => {
    const clear = marchBudget(state, { fights: [{ x: 2, y: 0, tile: town }], target: town, targetTile: town, commit: 500, held: 0, pool: 0, nowMs: 0 });
    expect(marchBudgetLine(clear, true)).toBe("");
    expect(clear.leftForTarget).toBe(500);
  });
});
