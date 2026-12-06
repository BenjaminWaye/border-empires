import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { afcCallDownChargesForState, afcCallDownPlacementCopy, afcPlacementMarkerValid, callDownAfcActionForTile } from "./client-afc-call-down.js";

/** Land 0..20 square; explored x <= 12; "me" holds (2,2), "rival" holds (11,5). */
const state = (options: { domains?: string[]; used?: number; fogged?: boolean } = {}) => {
  const tiles = new Map<string, Tile>();
  const discoveredTiles = new Set<string>();
  for (let x = 0; x <= 20; x++) for (let y = 0; y <= 20; y++) {
    const tile: Tile = { x, y, terrain: "LAND", ...(options.fogged ? { fogged: true } : {}) } as Tile;
    if (x === 2 && y === 2) Object.assign(tile, { ownerId: "me", ownershipState: "SETTLED" });
    if (x === 11 && y === 5) Object.assign(tile, { ownerId: "rival", ownershipState: "FRONTIER" });
    if (x === 6 && y === 9) Object.assign(tile, { resource: "FARM" });
    if (x <= 12) { tiles.set(`${x},${y}`, tile); discoveredTiles.add(`${x},${y}`); }
  }
  return { me: "me", tiles, discoveredTiles, domainIds: options.domains ?? ["afc-dominion-3"], callDownsUsed: options.used ?? 0 };
};
const at = (s: ReturnType<typeof state>, x: number, y: number): Tile => s.tiles.get(`${x},${y}`) ?? ({ x, y, terrain: "LAND" } as Tile);

describe("Orbital Drop Clearance client", () => {
  it("counts the free AFC from the installed upgrade and spends it", () => {
    expect(afcCallDownChargesForState(state())).toBe(1);
    expect(afcCallDownChargesForState(state({ used: 1 }))).toBe(0);
    expect(afcCallDownChargesForState(state({ domains: ["afc-dominion-1"] }))).toBe(0);
  });

  it("offers the call-down on explored neutral or own land, visible or fogged", () => {
    expect(callDownAfcActionForTile(state(), at(state(), 6, 6))).toMatchObject({ id: "call_down_afc", disabled: false });
    const fogged = state({ fogged: true });
    expect(callDownAfcActionForTile(fogged, at(fogged, 6, 6))).toMatchObject({ id: "call_down_afc", disabled: false });
    expect(callDownAfcActionForTile(state(), at(state(), 2, 3))).toMatchObject({ disabled: false });
  });

  it("explains a blocked footprint, and stays out of menus where an AFC could never land", () => {
    expect(callDownAfcActionForTile(state(), at(state(), 6, 8))).toMatchObject({ disabled: true, disabledReason: "Needs a clear 3×3 footprint" });
    expect(callDownAfcActionForTile(state(), at(state(), 10, 5))).toMatchObject({ disabled: true, disabledReason: "Another House holds this land" });
    expect(callDownAfcActionForTile(state(), at(state(), 11, 5))).toBeUndefined();
    expect(callDownAfcActionForTile(state(), at(state(), 6, 9))).toBeUndefined();
    expect(callDownAfcActionForTile(state(), at(state(), 16, 6))).toBeUndefined();
    expect(callDownAfcActionForTile(state({ used: 1 }), at(state(), 6, 6))).toBeUndefined();
  });

  it("names the problem on the placement prompt", () => {
    expect(afcCallDownPlacementCopy(state(), 6, 6).prompt).toEqual({ label: "Call down AFC", cost: "Free" });
    expect(afcCallDownPlacementCopy(state(), 16, 6).prompt).toEqual({ label: "Explore this land first", disabled: true });
    // Spent from another tab while placement was armed: say so rather than offer a Confirm that can't land.
    expect(afcCallDownPlacementCopy(state({ used: 1 }), 6, 6).prompt).toEqual({ label: "Your free AFC has already been called down", disabled: true });
  });

  it("colours an armed call-down by its tile even while a replacement AFC is on order (both renderers)", () => {
    expect(afcPlacementMarkerValid(true, true, false)).toBe(false);
    expect(afcPlacementMarkerValid(false, true, false)).toBe(true);
    expect(afcPlacementMarkerValid(true, false, true)).toBe(true);
  });
});
