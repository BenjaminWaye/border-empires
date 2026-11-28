// First-15 playtest round 3 (pt-optimiser): right after Garrison the town card read "Unfed: no coin · garrison
// grain or fish in reach" for several seconds while the top bar had already allocated its FOOD, then flipped to Fed.
// The tile shows SETTLED optimistically with the ungarrisoned isFed:false until the server's settle lands.
import { describe, expect, it } from "vitest";
import type { Tile, TileMenuView } from "../client-types.js";
import { townGarrisonState } from "./client-hud-v2-town-garrison-state.js";
import { townScreenRegions } from "./client-hud-v2-town.js";

const base = { x: 0, y: 0, terrain: "LAND", ownerId: "me", town: { name: "Thramshaft Engine", type: "FARMING", populationTier: "TOWN", population: 23_791, isFed: false, goldPerMinute: 0 } } as Tile;
const state = { me: "me" };
const view = { title: "Thramshaft Engine", subtitle: "", actions: [], buildings: [], crystal: [], tabs: ["actions"], overviewLines: [] } as unknown as TileMenuView;

describe("town garrison state", () => {
  it("reads Garrisoning…, not Unfed, while the Garrison waits for the server", () => {
    const pending = { ...base, ownershipState: "SETTLED", optimisticPending: "settle" } as Tile;
    expect(townGarrisonState(state, pending)).toBe("on_its_way");
    const left = townScreenRegions({ town: pending, focus: pending, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined, garrison: townGarrisonState(state, pending) }).left;
    expect(left).toContain("Garrisoning…");
    expect(left).not.toContain("Unfed");
  });

  it("keeps the other states", () => {
    expect(townGarrisonState(state, { ...base, ownershipState: "FRONTIER" } as Tile)).toBe("none");
    expect(townGarrisonState(state, { ...base, ownershipState: "SETTLED" } as Tile)).toBeUndefined();
    expect(townGarrisonState(state, { ...base, ownerId: "rival", ownershipState: "SETTLED", optimisticPending: "settle" } as Tile)).toBeUndefined();
  });
});
