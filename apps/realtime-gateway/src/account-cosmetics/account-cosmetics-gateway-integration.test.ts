import { describe, expect, it } from "vitest";
import { isWaystationDropCosmetic } from "@border-empires/shared";

import { createAccountCosmeticsGatewayIntegration, isAiHouseForCosmetics } from "./account-cosmetics-gateway-integration.js";

const activatedTile = (x: number, y: number, by: string) => ({
  x,
  y,
  waystationJson: JSON.stringify({ activated: true, activatedByPlayerId: by, activatedAt: Date.now(), grantedEffect: "GOLD", grantedGold: 40 })
});

const build = async () => {
  const sent: Array<{ socket: string; payload: unknown }> = [];
  const integration = await createAccountCosmeticsGatewayIntegration({}, {
    preSerializeBroadcast: (payload) => payload,
    allSockets: () => [],
    socketsForPlayer: (playerId) => (playerId === "p1" ? ["sock-p1"] : playerId === "seeded-bot" ? ["sock-bot"] : []),
    queueOrSendSessionPayload: (socket, payload) => sent.push({ socket, payload }),
    getCurrentSeasonId: async () => "s1",
    aiPlayerIds: ["seeded-bot"]
  });
  return { integration, sent };
};

describe("account cosmetics gateway integration: waystation drops", () => {
  it("gives a human their first waystation find and sends COSMETICS_STATE then COSMETIC_FOUND to their sockets", async () => {
    const { integration, sent } = await build();
    integration.waystationDrops.onTileDeltas("p1", [activatedTile(7, 8, "p1")]);
    await integration.waystationDrops.idle();
    const types = sent.filter((entry) => entry.socket === "sock-p1").map((entry) => (entry.payload as { type: string }).type);
    expect(types).toEqual(["COSMETICS_STATE", "COSMETIC_FOUND"]);
    const found = sent.at(-1)?.payload as { cosmeticId: string; x: number; y: number };
    expect(isWaystationDropCosmetic(found.cosmeticId)).toBe(true);
    expect(found).toMatchObject({ x: 7, y: 8 });
  });

  it("gives nothing to a seeded AI House", async () => {
    const { integration, sent } = await build();
    integration.waystationDrops.onTileDeltas("seeded-bot", [activatedTile(7, 8, "seeded-bot")]);
    await integration.waystationDrops.idle();
    expect(sent.filter((entry) => entry.socket === "sock-bot")).toEqual([]);
  });

  it("treats seeded, ai-<n> and barbarian ids as AI Houses", () => {
    const seeded = new Set(["seeded-bot"]);
    expect(isAiHouseForCosmetics(seeded, "seeded-bot")).toBe(true);
    expect(isAiHouseForCosmetics(seeded, "ai-4")).toBe(true);
    expect(isAiHouseForCosmetics(seeded, "barbarian-2")).toBe(true);
    expect(isAiHouseForCosmetics(seeded, "kq9Vt2firebaseUid")).toBe(false);
  });
});
