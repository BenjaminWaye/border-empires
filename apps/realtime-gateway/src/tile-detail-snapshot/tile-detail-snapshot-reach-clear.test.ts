import { describe, expect, it } from "vitest";

import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";

import { buildSnapshotTileDetail } from "./tile-detail-snapshot.js";

// Regression (playtest 2026-12-17): a player's own frontier tile kept reading
// "Inside House Kettleford Reach", with the rival hatch, days after the
// server had dropped that reach (Kettleford's Relay Beacon there was razed).
// Tapping the tile fetches fresh detail, but the gateway decodes "no reach"
// as reachOwnerId: undefined, and JSON.stringify drops undefined keys, so the
// client's sparse merge read the field as "unchanged" and kept the stale
// rival owner. The tile-detail refresh could never heal it.
const wire = (detail: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(detail)) as Record<string, unknown>;

describe("buildSnapshotTileDetail reach clear-signaling", () => {
  it("sends an explicit null reachOwnerId when no reach covers the tile (as the gateway decodes it)", () => {
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [{ x: 345, y: 195, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", reachOwnerId: undefined }]
    };
    const detail = wire(buildSnapshotTileDetail(snapshot, "player-1", 345, 195));
    expect("reachOwnerId" in detail).toBe(true);
    expect(detail.reachOwnerId).toBeNull();
  });

  it("sends an explicit null reachOwnerId when the key is absent altogether", () => {
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [{ x: 345, y: 195, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" }]
    };
    expect(wire(buildSnapshotTileDetail(snapshot, "player-1", 345, 195)).reachOwnerId).toBeNull();
  });

  it("passes a real reach owner through", () => {
    const snapshot: PlayerSubscriptionSnapshot = {
      playerId: "player-1",
      tiles: [{ x: 345, y: 195, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", reachOwnerId: "ai-7" }]
    };
    expect(wire(buildSnapshotTileDetail(snapshot, "player-1", 345, 195)).reachOwnerId).toBe("ai-7");
  });
});
