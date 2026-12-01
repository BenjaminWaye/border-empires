import { afterEach, describe, expect, it } from "vitest";

import { InMemoryGatewayCommandStore } from "../command-store/command-store.js";
import { createRealtimeGatewayApp } from "./gateway-app.js";
import { closeSocket, meetHouses, nextMatchingMessage, nextNonBootstrapMessage, openSocket } from "./rewrite-stack-test-helpers.js";
import type { SimulationClientMethods } from "../sim-client/sim-client.js";
import type { PlayerTradeHoldingsResult } from "../sim-client/sim-client-trade-holdings.js";

// Regression (first-15 r2, pt-diplomat): "wants about 3 coin more than you can
// offer" while holding 10 coin. The AI judged what the requester could pay
// from the gateway's cached subscription snapshot, taken at login: player
// updates are forwarded to the socket but never written back into it, so coin
// earned or spent since login was invisible. Here the player logs in with 0
// coin and has 10 by the time they offer: the AI must counter-offer with a
// price they can pay, not decline as if they were broke.
const touching = [
  { x: 0, y: 0, ownerId: "ai-2" },
  { x: 1, y: 0, ownerId: "player-1" }
];

const simulationClient = (liveGold: () => number): Pick<
  SimulationClientMethods,
  "preparePlayer" | "submitCommand" | "subscribePlayer" | "unsubscribePlayer" | "getSubscriptionNamespace" | "ping" | "streamEvents" | "getPlayerTradeHoldings"
> => ({
  preparePlayer: async (playerId) => ({ playerId, spawned: false }),
  submitCommand: async () => undefined,
  subscribePlayer: async (playerId) => ({
    playerId,
    player: {
      id: playerId,
      // The login snapshot: no coin yet.
      gold: 0,
      manpower: 8_000,
      manpowerCap: 10_000,
      incomePerMinute: 0,
      strategicResources: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 },
      strategicProductionPerMinute: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 },
      developmentProcessLimit: 3,
      activeDevelopmentProcessCount: 0,
      pendingSettlements: [],
      techIds: [],
      domainIds: []
    },
    tiles: touching
  }),
  // The simulation's current holdings.
  getPlayerTradeHoldings: async (playerId): Promise<PlayerTradeHoldingsResult | undefined> =>
    playerId === "player-1" ? { gold: liveGold(), activeSupplyAgreements: 0 } : { gold: 0, activeSupplyAgreements: 0 },
  unsubscribePlayer: async () => undefined,
  getSubscriptionNamespace: async () => "seeded-ai-requester-coin-test",
  ping: async () => undefined,
  streamEvents: (_listener, options) => {
    options?.onConnect?.();
    return () => undefined;
  }
});

describe("rewrite stack integration: the AI weighs the requester's current coin", () => {
  const cleanup: Array<() => Promise<void>> = [];
  afterEach(async () => {
    while (cleanup.length > 0) await cleanup.pop()?.();
  });

  it("counter-offers a price the requester can now pay instead of declining on login-time coin", async () => {
    let gold = 0;
    const gateway = await createRealtimeGatewayApp({
      host: "127.0.0.1",
      port: 0,
      logger: false,
      commandStore: new InMemoryGatewayCommandStore(),
      simulationSeedProfile: "stress-10ai",
      defaultHumanPlayerId: "player-1",
      simulationClient: simulationClient(() => gold)
    });
    cleanup.push(() => gateway.close());
    const gatewayAddress = await gateway.start();
    const player = await openSocket(gatewayAddress.wsUrl);
    cleanup.push(() => closeSocket(player.socket));

    player.socket.send(JSON.stringify({ type: "AUTH", token: "player-1" }));
    const playerInit = await nextNonBootstrapMessage(player, "init");
    expect(playerInit).toEqual(expect.objectContaining({ type: "INIT" }));
    await meetHouses(player, playerInit, ["ai-2"]);

    // Coin earned after login: the cached snapshot still says 0.
    gold = 10;
    player.socket.send(JSON.stringify({ type: "TRUCE_REQUEST", targetPlayerName: "House Cinderfell", durationHours: 12 }));

    // Cinderfell's price is 1 coin (rewrite-stack.seeded-ai-truce.integration.test.ts): with 10 in hand it counters.
    const counter = await nextMatchingMessage(player, "ai counter-offer", (message) =>
      message.type === "TRUCE_REQUEST_INCOMING" || (message.type === "TRUCE_UPDATE" && typeof message.announcement === "string" && message.announcement.includes("more than you offered"))
    );
    expect(counter).toEqual(
      expect.objectContaining({
        type: "TRUCE_REQUEST_INCOMING",
        request: expect.objectContaining({ fromPlayerId: "ai-2", toPlayerId: "player-1", terms: expect.objectContaining({ ask: expect.objectContaining({ gold: 1 }) }) })
      })
    );
  }, 20_000);
});
