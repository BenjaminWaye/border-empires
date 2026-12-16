import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { claimContinuationContextFromDevQueueContext } from "./runtime-claim-continuation-command-handlers.js";
import type { RuntimeDevQueueCommandContext } from "./runtime-dev-queue-command-handlers.js";

// Review of #3329: handleSettleCommand garrisons a relic or AFC site from its centre, so its reach exemption
// covers every footprint tile. The Expand + Garrison continuation judged the tapped footprint tile alone and
// silently dropped a garrison the SETTLE handler accepts.
describe("claim continuation garrison reach gate", () => {
  const tiles = new Map<string, DomainTileState>();
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const tile: DomainTileState = { x: 50 + dx, y: 50 + dy, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" };
      if (dx === 0 && dy === 0) tile.naturalWonder = { type: "WARPRESS", relicVersion: 1, remainingUses: 5 };
      tiles.set(`${tile.x},${tile.y}`, tile);
    }
  }
  tiles.set("70,70", { x: 70, y: 70, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER" });
  const context = claimContinuationContextFromDevQueueContext({} as RuntimeDevQueueCommandContext, tiles, () => false);

  it("lets a relic footprint tile outside reach garrison, like its centre", () => {
    expect(context.isGarrisonBlockedByReach("player-1", 51, 49)).toBe(false);
    expect(context.isGarrisonBlockedByReach("player-1", 50, 50)).toBe(false);
  });

  it("still blocks plain land outside reach", () => {
    expect(context.isGarrisonBlockedByReach("player-1", 70, 70)).toBe(true);
  });
});
