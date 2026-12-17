import { tileKey } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { foreignOwnersReachingTile, reachOwnerIdsForTile, rivalReachNamesForUnclaimedTile, tileMenuReachHeaderStatus, unclaimedTileReachStatus } from "./client-tile-menu-reach-owners.js";

const tile = (x: number, y: number, overrides: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ...overrides }) as Tile;

const mapOf = (...tiles: Tile[]): Map<string, Tile> => new Map(tiles.map((t) => [tileKey(t.x, t.y), t]));

const enemyTown = (x: number, y: number, ownerId: string): Tile =>
  tile(x, y, { ownerId, ownershipState: "SETTLED", townType: "MARKET" } as Partial<Tile>);

describe("foreignOwnersReachingTile", () => {
  const mine = tile(50, 50, { ownerId: "me", ownershipState: "FRONTIER" });

  it("names a foreign owner whose town disk covers the tile", () => {
    const tiles = mapOf(mine, enemyTown(52, 51, "rival"));
    expect(foreignOwnersReachingTile(tiles, mine, "me")).toEqual(["rival"]);
  });

  it("ignores foreign towns whose disk does not reach the tile", () => {
    const tiles = mapOf(mine, enemyTown(54, 50, "rival"));
    expect(foreignOwnersReachingTile(tiles, mine, "me")).toEqual([]);
  });

  it("ignores foreign frontier tiles (not live anchors) and the viewer's own anchors", () => {
    const tiles = mapOf(
      mine,
      tile(51, 50, { ownerId: "rival", ownershipState: "FRONTIER", townType: "MARKET" } as Partial<Tile>),
      enemyTown(49, 50, "me")
    );
    expect(foreignOwnersReachingTile(tiles, mine, "me")).toEqual([]);
  });

  it("skips a fogged rival anchor: it is frozen as last seen and may already be razed", () => {
    const tiles = mapOf(mine, { ...enemyTown(52, 51, "rival"), fogged: true } as Tile);
    expect(foreignOwnersReachingTile(tiles, mine, "me")).toEqual([]);
  });

  it("lists each covering owner once, even with several anchors", () => {
    const tiles = mapOf(mine, enemyTown(52, 50, "rival"), enemyTown(48, 50, "rival"), enemyTown(50, 52, "other"));
    expect(foreignOwnersReachingTile(tiles, mine, "me").sort()).toEqual(["other", "rival"]);
  });
});

describe("reachOwnerIdsForTile", () => {
  it("names the server's reach owner when no covering anchor is visible", () => {
    const mine = tile(50, 50, { ownerId: "me", ownershipState: "FRONTIER", reachOwnerId: "rival" });
    expect(reachOwnerIdsForTile(mapOf(mine), mine, "me")).toEqual(["rival"]);
  });

  it("leads with the server's owner and appends other local owners once", () => {
    const mine = tile(50, 50, { ownerId: "me", ownershipState: "FRONTIER", reachOwnerId: "rival" });
    const tiles = mapOf(mine, enemyTown(52, 50, "other"), enemyTown(48, 50, "rival"));
    expect(reachOwnerIdsForTile(tiles, mine, "me")).toEqual(["rival", "other"]);
  });

  it("ignores a barbarian server stamp, like the map's incursion hatch", () => {
    const mine = tile(50, 50, { ownerId: "me", ownershipState: "FRONTIER", reachOwnerId: "barbarian-1" });
    expect(reachOwnerIdsForTile(mapOf(mine), mine, "me")).toEqual([]);
  });

  it("ignores a server stamp naming the viewer", () => {
    const mine = tile(50, 50, { ownerId: "me", ownershipState: "FRONTIER", reachOwnerId: "me" });
    expect(reachOwnerIdsForTile(mapOf(mine), mine, "me")).toEqual([]);
  });
});

// Regression (playtest 2026-12-14): an unclaimed tile inside House Kettleford's reach said only "Unclaimed";
// "Inside House Kettleford Reach" first appeared after Expand To had taken it.
describe("unclaimed land inside a rival's reach", () => {
  const names = (ownerId?: string | null): string | undefined => (ownerId === "rival" ? "House Kettleford" : undefined);
  const state = (tiles: Map<string, Tile>) => ({ tiles, me: "me", serverReach: new Set<string>(), serverReachRevision: 1 });
  const battle = { text: "Being captured", tone: "warning" as const };

  it("names the House from the server's reach stamp", () => {
    const target = tile(50, 50, { reachOwnerId: "rival" });
    expect(unclaimedTileReachStatus(target, "me", names)).toEqual(expect.objectContaining({ text: "Inside House Kettleford Reach", tone: "warning" }));
    expect(tileMenuReachHeaderStatus(state(mapOf(target)), target, names)?.text).toBe("Inside House Kettleford Reach");
    expect(rivalReachNamesForUnclaimedTile(target, "me", names)).toEqual(["House Kettleford"]);
  });

  it("trusts a missing stamp over a nearby rival town (the local scan is only an approximation)", () => {
    const target = tile(50, 50);
    expect(tileMenuReachHeaderStatus(state(mapOf(target, enemyTown(52, 50, "rival"))), target, names)).toBeUndefined();
  });

  it("says nothing for your own reach, barbarians, fogged tiles, or towns and docks (garrisoned without reach)", () => {
    for (const overrides of [{ reachOwnerId: "me" }, { reachOwnerId: "barbarian-1" }, { reachOwnerId: "rival", fogged: true }, { reachOwnerId: "rival", town: {} }, { reachOwnerId: "rival", dockId: "d1" }]) {
      expect(unclaimedTileReachStatus(tile(50, 50, overrides as Partial<Tile>), "me", names)).toBeUndefined();
    }
  });

  it("keeps a battle status ahead of the reach line", () => {
    const target = tile(50, 50, { reachOwnerId: "rival" });
    expect(tileMenuReachHeaderStatus(state(mapOf(target)), target, names, () => battle)).toBe(battle);
  });

  it("leaves your own and other empires' tiles to their existing status", () => {
    const foreign = tile(50, 50, { ownerId: "rival", ownershipState: "SETTLED", reachOwnerId: "rival" });
    expect(tileMenuReachHeaderStatus(state(mapOf(foreign)), foreign, names)).toBeUndefined();
    const mine = tile(50, 50, { ownerId: "me", ownershipState: "FRONTIER", reachOwnerId: "rival" });
    expect(tileMenuReachHeaderStatus(state(mapOf(mine)), mine, names)?.text).toBe("Inside House Kettleford Reach");
  });
});

describe("foreignOwnersReachingTile and barbarians", () => {
  it("ignores a barbarian-held town: barbarians hold no reach anchors", () => {
    const mine = tile(50, 50, { ownerId: "me", ownershipState: "FRONTIER" });
    expect(foreignOwnersReachingTile(mapOf(mine, enemyTown(52, 50, "barbarian-1")), mine, "me")).toEqual([]);
  });
});
