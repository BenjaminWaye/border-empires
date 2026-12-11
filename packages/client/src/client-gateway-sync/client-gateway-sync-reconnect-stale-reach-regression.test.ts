import { describe, expect, it } from "vitest";

import { applyGatewayInitialState } from "./client-gateway-sync.js";
import { createClientOptimisticStateController } from "../client-optimistic-state/client-optimistic-state.js";
import type { Tile } from "../client-types.js";

// Player report (2026-12-11): after destroying every Relay Beacon a rival had
// on an island, the player's own tiles there still read "Inside Kettleford
// Reach" with the rival hatch, until they built their own beacon. The session
// spanned a server restart: boot restore dropped the rival's dead reach without
// a live delta, and the reconnect INIT merged its snapshot over the cached
// tiles. The login projection omits reachOwnerId when nobody holds reach, so
// "absent" read as "unchanged" and the cached rival reach owner survived.
const createDeps = () => {
  const state = {
    me: "me",
    tiles: new Map<string, Tile>(),
    tilesRevision: 0,
    tilesRevisionChangedKeys: new Set<string>(),
    tilesRevisionOverflowed: false,
    incomingAttacksByTile: new Map<string, { attackerName: string; resolvesAt: number }>(),
    discoveredTiles: new Set<string>(),
    upkeepLastTick: { foodCoverage: 1 },
    mods: { income: 1.0 }
  };
  const keyFor = (x: number, y: number) => `${x},${y}`;
  const { mergeIncomingTileDetail } = createClientOptimisticStateController({
    state: state as never,
    keyFor,
    terrainAt: () => "LAND",
    tileVisibilityStateAt: () => "visible"
  });
  return { state, keyFor, mergeIncomingTileDetail, mergeServerTileWithOptimisticState: (tile: Tile) => tile };
};

const reconnectWith = (cached: Tile, snapshotTile: Parameters<typeof applyGatewayInitialState>[1] extends infer S ? NonNullable<NonNullable<S>["tiles"]>[number] : never) => {
  const deps = createDeps();
  const key = `${cached.x},${cached.y}`;
  deps.state.tiles.set(key, cached);
  deps.state.discoveredTiles.add(key);
  applyGatewayInitialState(deps, { tiles: [snapshotTile] }, { preserveExistingDiscoveredTiles: true });
  return deps.state.tiles.get(key);
};

describe("reconnect INIT snapshot vs cached reach owner", () => {
  it("clears a rival reach owner the snapshot no longer sends for the viewer's own tile", () => {
    const tile = reconnectWith(
      { x: 553, y: 306, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", fogged: false, reachOwnerId: "ai-7" },
      { x: 553, y: 306, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" }
    );
    expect(tile?.reachOwnerId).toBeUndefined();
  });

  it("clears a stale reach owner on a rival tile the snapshot sends in full", () => {
    const tile = reconnectWith(
      { x: 4, y: 4, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", fogged: false, reachOwnerId: "rival" },
      { x: 4, y: 4, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", resource: "FARM" }
    );
    expect(tile?.reachOwnerId).toBeUndefined();
  });

  it("takes the reach owner the snapshot does send", () => {
    const tile = reconnectWith(
      { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", fogged: false, reachOwnerId: "ai-7" },
      { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", reachOwnerId: "me" }
    );
    expect(tile?.reachOwnerId).toBe("me");
  });

  it("keeps the cached reach owner behind a rival lock-target stub (the stub is redacted, not authoritative)", () => {
    const tile = reconnectWith(
      { x: 9, y: 9, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", fogged: false, reachOwnerId: "rival" },
      { x: 9, y: 9, terrain: "LAND" }
    );
    expect(tile?.reachOwnerId).toBe("rival");
  });
});
