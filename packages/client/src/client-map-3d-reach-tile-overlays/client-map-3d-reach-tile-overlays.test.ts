import { describe, expect, it } from "vitest";
import { addReachTileOverlays3D } from "./client-map-3d-reach-tile-overlays.js";
import type { ReachOverlay3D } from "../client-map-3d-aether-survey-line/client-map-3d-aether-survey-line.js";
import type { Tile } from "../client-types.js";

const land = (over: Partial<Tile>): Tile => ({ x: 20, y: 20, terrain: "LAND", ...over });
const dormantFort = { ownershipState: "FRONTIER", fort: { ownerId: "me", status: "active" } } as Partial<Tile>;

/** Every overlay method the per-tile pass calls, whatever its name. */
const overlayCalls = (tile: Tile, claimed?: boolean): string[] => {
  const calls: string[] = [];
  const overlay = new Proxy({}, { get: (_target, name) => () => void calls.push(String(name)) }) as ReachOverlay3D;
  addReachTileOverlays3D(overlay, tile, { x: 0, z: 0, y: 0 }, "me", claimed);
  return calls;
};

describe("addReachTileOverlays3D", () => {
  it("tints my own dormant frontier, inside my reach or a rival's", () => {
    expect(overlayCalls(land({ ...dormantFort, ownerId: "me", reachOwnerId: "me" }))).toEqual(["addDormantFrontierTile"]);
    expect(overlayCalls(land({ ...dormantFort, ownerId: "me", reachOwnerId: "rival" }))).toEqual(["addDormantFrontierTile"]);
  });

  it("leaves a rival's dormant frontier alone", () => {
    expect(overlayCalls(land({ ...dormantFort, ownerId: "rival", reachOwnerId: "rival" }))).toEqual([]);
  });

  it("drops the dormant tint while a frontier claim sweeps into the tile, so the claim plate shows", () => {
    expect(overlayCalls(land({ ...dormantFort, ownerId: "me" }), true)).toEqual([]);
  });

  // Owner request 2027-01-01: the two-colour hatch and spiked front line are gone.
  it("draws nothing extra on a tile held inside another House's reach", () => {
    for (const ownershipState of ["FRONTIER", "SETTLED"] as const) {
      expect(overlayCalls(land({ ownerId: "me", reachOwnerId: "rival", ownershipState }))).toEqual([]);
      expect(overlayCalls(land({ ownerId: "rival", reachOwnerId: "me", ownershipState }))).toEqual([]);
      expect(overlayCalls(land({ ownerId: "elin", reachOwnerId: "other-ai", ownershipState }))).toEqual([]);
    }
  });
});
