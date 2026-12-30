// Fast playtest run 16 (pt-predator): the flag read "755 / 731 to strike" while its march walked on, with no time.
import { describe, expect, it } from "vitest";
import { ownMusterFlags } from "../client-muster-flags-panel/client-muster-flags-panel.js";
import { musterStatusText } from "../client-side-panel-html/client-side-panel-html.js";
import type { Tile } from "../client-types.js";

const NOW = Date.now();
/** A flag at (x0, 5) marching on (x0 + 4, 5) over open land; each test on its own row of tiles, as routes are kept a few seconds. */
const march = (x0: number, amount: number, manpower: number, extra: Partial<NonNullable<Tile["muster"]>> = {}) => {
  const tiles = new Map<string, Tile>();
  for (let x = x0; x <= x0 + 4; x += 1) tiles.set(`${x},5`, { x, y: 5, terrain: "LAND" } as Tile);
  tiles.set(`${x0},5`, { x: x0, y: 5, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", mode: "MARCH", amount, commitManpower: 700, targetX: x0 + 4, targetY: 5, ratePerMin: 100, setAt: NOW, ...extra } } as unknown as Tile);
  tiles.set(`${x0 + 4},5`, { x: x0 + 4, y: 5, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED" } as Tile);
  return ownMusterFlags({ me: "me", tiles, manpower, manpowerCap: 10_000, musterAmountRateByTile: new Map() })[0]!;
};

describe("a march on its way", () => {
  it("says when it strikes once its flag is full", () => {
    expect(musterStatusText(march(10, 755, 500), NOW)).toMatch(/^Marching toward \(14, 5\)\. Strikes in ~2m\.$/);
  });
  it("counts the filling still to come", () => {
    expect(musterStatusText(march(30, 100, 5_000), NOW)).toContain("Strikes in ~6m.");
  });
  it("promises no time while the pool can't fill the flag, or another House is in the way", () => {
    expect(march(50, 100, 50).strikeInMs).toBeUndefined();
    expect(march(70, 755, 500, { routeBlockedBy: { x: 72, y: 5, ownerId: "foe" } }).strikeInMs).toBeUndefined();
  });
  it("gives a flag that holds no time", () => {
    expect(march(90, 755, 500, { mode: "HOLD" }).strikeInMs).toBeUndefined();
  });
});
