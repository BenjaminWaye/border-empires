import { describe, expect, it } from "vitest";
import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import { withFogMemory } from "./subscribe-player-reply.js";

type Player = NonNullable<PlayerSubscriptionSnapshot["player"]>;

describe("withFogMemory", () => {
  const player = { id: "me" } as unknown as Player;

  it("adds explored tiles and the land the player lost with who took it", () => {
    const reply = withFogMemory(player, { exploredTiles: [[0, 0, 3]] as never, lostTiles: [{ x: 4, y: 5, ownerId: "barbarian-1" }], rememberedTiles: [{ x: 6, y: 7, terrain: "LAND", resource: "FARM", visibilityState: "FOG" }], landless: false, landlessCause: {} });
    expect(reply).toMatchObject({ id: "me", exploredTiles: [[0, 0, 3]], lostTiles: [{ x: 4, y: 5, ownerId: "barbarian-1" }], rememberedTiles: [{ x: 6, y: 7, terrain: "LAND", resource: "FARM", visibilityState: "FOG" }] });
  });

  it("adds neither field when there is nothing to remember", () => {
    const reply = withFogMemory(player, { exploredTiles: undefined, lostTiles: [], rememberedTiles: [], landless: false, landlessCause: {} });
    expect(reply).not.toHaveProperty("exploredTiles");
    expect(reply).not.toHaveProperty("lostTiles");
    expect(reply).not.toHaveProperty("rememberedTiles");
  });

  // Regression (playtest run 6): a House knocked out while offline signed in to "Map sync stalled" under
  // "Your empire fell", because the login reply never said it was landless, nor who took the land.
  it("says whether the House holds any land, and who took it", () => {
    expect(withFogMemory(player, { exploredTiles: undefined, lostTiles: [], rememberedTiles: [], landless: true, landlessCause: { fellToPlayerId: "ai-3" } }))
      .toMatchObject({ landless: true, landlessCause: { fellToPlayerId: "ai-3" } });
    // A cause the subscribe cache merged earlier is overwritten, never left behind.
    const cached = { id: "me", landlessCause: { fellToPlayerId: "ai-9" } } as unknown as Player;
    const held = withFogMemory(cached, { exploredTiles: undefined, lostTiles: [], rememberedTiles: [], landless: false, landlessCause: {} });
    expect(held.landless).toBe(false);
    expect(held.landlessCause).toEqual({});
  });
});
