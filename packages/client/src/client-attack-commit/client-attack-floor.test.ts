import { describe, expect, it } from "vitest";
import { FRONTIER_ATTACK_MUSTER_COST } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { attackFloorForPlayer } from "./client-attack-floor.js";

// Regression: the sim fights an attack on any tile of an AFC site at the AFC
// centre, but the client priced the tile aimed at. Once forts could stand on
// an AFC, a footprint tile showed the bare-tile muster floor.

const enemy = (x: number, y: number, extra: Partial<Tile> = {}): Tile =>
  ({ x, y, terrain: "LAND", ownerId: "e", ownershipState: "SETTLED", ...extra }) as Tile;

describe("attack floor on an AFC site", () => {
  it("prices a footprint tile at the fortified AFC", () => {
    const fort = { ownerId: "e", status: "active", variant: "FORT" } as Tile["fort"];
    const centre = enemy(10, 10, { afc: { ownerId: "e" }, fort } as Partial<Tile>);
    const arm = enemy(11, 10);
    const tiles = new Map([["10,10", centre], ["11,10", arm]]);
    expect(attackFloorForPlayer({ tiles }, arm)).toBe(attackFloorForPlayer({ tiles }, centre));
    expect(attackFloorForPlayer({ tiles }, arm)).toBeGreaterThan(attackFloorForPlayer({}, arm));
  });

  it("keeps the frontier price for a plain frontier tile", () => {
    const tile = enemy(30, 30, { ownershipState: "FRONTIER" });
    expect(attackFloorForPlayer({ tiles: new Map([["30,30", tile]]) }, tile)).toBe(FRONTIER_ATTACK_MUSTER_COST);
  });
});
