import { describe, expect, it } from "vitest";
import { computeFrontierSupplyModel, type FrontierSupplyTile } from "./client-frontier-supply.js";

// Owner decision 2026-12-08: the viewer's own flag on an ally's land supplies
// the frontier beside it, as the sim's encirclement does (isAlliedFlagSupply).
const WORLD = { worldWidth: 100, worldHeight: 100, reach: new Set<string>() };
const frontier = (x: number, y: number): FrontierSupplyTile => ({ x, y, ownerId: "me", ownershipState: "FRONTIER" });

describe("frontier supply lines from a flag on allied ground", () => {
  it("draws the line out of the viewer's flag on the ally's tile", () => {
    const flagTile: FrontierSupplyTile = { x: 10, y: 10, ownerId: "ally", ownershipState: "SETTLED", muster: { ownerId: "me" } };
    const model = computeFrontierSupplyModel({ tiles: [flagTile, frontier(11, 10), frontier(12, 10)], me: "me", ...WORLD });
    expect(model.links.find((link) => link.to.x === 11 && link.to.y === 10)?.from).toEqual({ x: 10, y: 10 });
  });

  it("does not treat an ally's own flag as the viewer's supply", () => {
    const flagTile: FrontierSupplyTile = { x: 10, y: 10, ownerId: "ally", ownershipState: "SETTLED", muster: { ownerId: "ally" } };
    const model = computeFrontierSupplyModel({ tiles: [flagTile, frontier(11, 10), frontier(12, 10)], me: "me", ...WORLD });
    expect(model.links.some((link) => link.from.x === 10 && link.from.y === 10)).toBe(false);
  });
});
