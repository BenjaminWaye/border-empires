import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import type { SimulationClientEvent } from "../sim-client/sim-client.js";
import { createScorchMarkGatewayIntegration } from "./scorch-mark-gateway.js";
import { registerScorchMarkRoutes } from "./scorch-mark-routes.js";

const scorchEvent = (playerId = "__broadcast__"): SimulationClientEvent => ({
  eventType: "PLAYER_MESSAGE",
  commandId: "bombard-1:scorch",
  playerId,
  messageType: "SCORCH_MARKS",
  payload: { type: "SCORCH_MARKS", burnId: "bombard-1:scorch", marks: [{ x: 4, y: 5, occurredAt: Date.now(), source: "bombard" }] }
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("scorch mark gateway integration", () => {
  it("stores a scorch broadcast and fans it out to every socket", async () => {
    const scorch = await createScorchMarkGatewayIntegration();
    const sent: unknown[] = [];
    expect(scorch.handleSimulationEvent(scorchEvent(), (payload) => sent.push(payload))).toBe(true);
    await settle();
    expect(sent).toHaveLength(1);
    expect(await scorch.store.listLive()).toEqual([expect.objectContaining({ x: 4, y: 5 })]);
  });

  it("leaves other events, and scorch messages not addressed to everyone, to normal routing", async () => {
    const scorch = await createScorchMarkGatewayIntegration();
    const sent: unknown[] = [];
    expect(scorch.handleSimulationEvent(scorchEvent("player-1"), (payload) => sent.push(payload))).toBe(false);
    expect(scorch.handleSimulationEvent({ eventType: "COMMAND_RESOLVED", commandId: "c", playerId: "p" } as SimulationClientEvent, (payload) => sent.push(payload))).toBe(false);
    expect(sent).toEqual([]);
  });

  it("forgets every scorch on a season rollover but lets the rollover through", async () => {
    const scorch = await createScorchMarkGatewayIntegration();
    scorch.handleSimulationEvent(scorchEvent(), () => {});
    await settle();
    const rollover = { eventType: "PLAYER_MESSAGE", commandId: "r", playerId: "__broadcast__", messageType: "SEASON_ROLLOVER", payload: { type: "SEASON_ROLLOVER" } } as SimulationClientEvent;
    expect(scorch.handleSimulationEvent(rollover, () => {})).toBe(false);
    await settle();
    expect(await scorch.store.listLive()).toEqual([]);
  });

  it("serves live marks to players who connect later", async () => {
    const scorch = await createScorchMarkGatewayIntegration();
    scorch.handleSimulationEvent(scorchEvent(), () => {});
    await settle();
    const app = Fastify();
    registerScorchMarkRoutes(app, { scorchMarkStore: scorch.store });
    const response = await app.inject({ method: "GET", url: "/world-events/scorch-marks" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, marks: [expect.objectContaining({ x: 4, y: 5, source: "bombard" })] });
    await app.close();
  });
});
