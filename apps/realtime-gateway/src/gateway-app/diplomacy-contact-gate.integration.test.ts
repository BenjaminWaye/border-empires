import { afterEach, describe, expect, it } from "vitest";

import { InMemoryGatewayCommandStore } from "../command-store/command-store.js";
import { createRealtimeGatewayApp } from "./gateway-app.js";
import { createSimulationService } from "../../../simulation/src/simulation-service/simulation-service.js";
import { closeSocket, meetHouses, nextMatchingMessage, nextNonBootstrapMessage, nextTypedMessage, openSocket, silentLog } from "./rewrite-stack-test-helpers.js";
import { diplomacyContactCounters } from "../diplomacy-contact-gate/diplomacy-contact-gate.js";

// Deals need contact (owner decision 2026-11-30): a playtester got AI Houses to
// swear fealty without ever meeting them, because nothing on the gateway
// refused offers to unmet Houses.
describe("deals need contact over the rewrite gateway", () => {
  const cleanup: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanup.length > 0) await cleanup.pop()?.();
  });

  it("refuses truce, fealty and trade offers to an unmet House, and lets the other House answer once met", async () => {
    const simulation = await createSimulationService({ host: "127.0.0.1", port: 0, log: silentLog });
    cleanup.push(() => simulation.close());
    const simulationAddress = await simulation.start();
    const gateway = await createRealtimeGatewayApp({
      host: "127.0.0.1",
      port: 0,
      logger: false,
      simulationAddress: simulationAddress.address,
      commandStore: new InMemoryGatewayCommandStore(),
      defaultHumanPlayerId: "player-1"
    });
    cleanup.push(() => gateway.close());
    const gatewayAddress = await gateway.start();
    const playerOne = await openSocket(gatewayAddress.wsUrl);
    cleanup.push(() => closeSocket(playerOne.socket));
    const playerTwo = await openSocket(gatewayAddress.wsUrl);
    cleanup.push(() => closeSocket(playerTwo.socket));
    playerOne.socket.send(JSON.stringify({ type: "AUTH", token: "player-1" }));
    playerTwo.socket.send(JSON.stringify({ type: "AUTH", token: "player-2" }));
    expect(await nextNonBootstrapMessage(playerOne, "player one init")).toEqual(expect.objectContaining({ type: "INIT" }));
    const playerTwoInit = await nextNonBootstrapMessage(playerTwo, "player two init");
    const before = diplomacyContactCounters.snapshot();

    const notMet = expect.objectContaining({ type: "ERROR", code: "DIPLOMACY_NOT_MET", message: "Meet them first." });
    playerOne.socket.send(JSON.stringify({ type: "TRUCE_REQUEST", targetPlayerName: "player-2", durationHours: 12 }));
    expect(await nextTypedMessage(playerOne, "truce refused", "ERROR")).toEqual(notMet);
    playerOne.socket.send(JSON.stringify({ type: "ALLIANCE_REQUEST", targetPlayerName: "player-2", fealtyStanding: "DEMAND" }));
    expect(await nextTypedMessage(playerOne, "fealty refused", "ERROR")).toEqual(notMet);
    playerOne.socket.send(JSON.stringify({
      type: "RESOURCE_TRADE_REQUEST", targetPlayerName: "player-2", terms: { give: { gold: 0, resources: { FOOD: 1 } }, ask: { gold: 2 } }
    }));
    expect(await nextTypedMessage(playerOne, "trade refused", "ERROR")).toEqual(notMet);
    const after = diplomacyContactCounters.snapshot();
    expect(after.refused_truce - before.refused_truce).toBe(1);
    expect(after.refused_alliance - before.refused_alliance).toBe(1);
    expect(after.refused_trade - before.refused_trade).toBe(1);

    // player-2 has met player-1: its offer goes through, and player-1 (who never met player-2) can still accept it.
    await meetHouses(playerTwo, playerTwoInit, ["player-1"]);
    playerTwo.socket.send(JSON.stringify({ type: "TRUCE_REQUEST", targetPlayerName: "Nauticus", targetPlayerId: "player-1", durationHours: 12 }));
    const incoming = await nextTypedMessage(playerOne, "truce incoming", "TRUCE_REQUEST_INCOMING");
    const requestId = (incoming.request as { id: string }).id;
    playerOne.socket.send(JSON.stringify({ type: "TRUCE_ACCEPT", requestId }));
    expect(
      await nextMatchingMessage(playerOne, "truce accepted", (message) => message.type === "TRUCE_UPDATE" && Array.isArray(message.activeTruces) && message.activeTruces.length === 1)
    ).toEqual(expect.objectContaining({ activeTruces: [expect.objectContaining({ otherPlayerId: "player-2" })] }));
  }, 30_000);
});
