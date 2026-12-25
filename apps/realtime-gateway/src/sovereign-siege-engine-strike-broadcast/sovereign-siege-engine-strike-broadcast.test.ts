import { describe, expect, it } from "vitest";
import type { SimulationClientEvent } from "../sim-client/sim-client.js";
import { createSovereignSiegeEngineStrikeGatewayIntegration, withDisplayNames } from "./sovereign-siege-engine-strike-broadcast.js";

const RAW_ID = "abcdefBIPZxa2lEpCAaL40WLUH2";
const payload = {
  type: "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT",
  strikeId: "s1:bc",
  occurredAt: Date.now(),
  casterId: RAW_ID,
  casterName: RAW_ID,
  targetX: 40,
  targetY: 41,
  townName: "Vel",
  populationTier: "CITY",
  populationLost: 5_000_000,
  targetOwnerId: "ai-1",
  targetOwnerName: "House Sterncastle"
};

describe("Worldbreaker Shot announcement names", () => {
  // Owner, 2026-12-25: the popup named the shooter by their raw player id.
  it("sends and stores the shooter's display name instead of the player id", async () => {
    const names = new Map([[RAW_ID, "House Ash"]]);
    const strike = await createSovereignSiegeEngineStrikeGatewayIntegration({}, (id) => names.get(id) ?? id);
    const sent: unknown[] = [];
    const event = { eventType: "PLAYER_MESSAGE", commandId: "s1:bc", playerId: "__broadcast__", messageType: payload.type, payload } as SimulationClientEvent;
    expect(strike.handleSimulationEvent(event, (message) => sent.push(message), () => {})).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sent).toHaveLength(1);
    expect(await strike.store.listSince(0)).toEqual([expect.objectContaining({ casterId: RAW_ID, casterName: "House Ash", targetOwnerName: "House Sterncastle" })]);
  });

  it("never falls back to the raw id, keeps the simulation's name when it is the only one, and leaves unclaimed ground unnamed", () => {
    const unknown = (id: string): string => id;
    expect(withDisplayNames(payload, unknown).casterName).toMatch(/^Empire [0-9A-Z]{6}$/);
    expect(withDisplayNames(payload, unknown).targetOwnerName).toBe("House Sterncastle");
    expect(withDisplayNames({ casterId: "ai-1", casterName: "X", targetOwnerName: "" }, unknown).targetOwnerName).toBe("");
  });
});
