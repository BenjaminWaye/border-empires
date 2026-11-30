// Owner, 2026-11-30: Diplomatic Dominance goes to a realm's top liege, so every
// allied SYNC_ALLIANCE tells the simulation the bond's recorded liege.
import { describe, expect, it, vi } from "vitest";

import type { CommandEnvelope } from "@border-empires/sim-protocol";

import { createAllianceSimulationSync } from "./alliance-simulation-sync.js";

const setup = (liegeOf?: (a: string, b: string) => string | undefined) => {
  const submitted: CommandEnvelope[] = [];
  const sync = createAllianceSimulationSync({
    simulationClient: { submitCommand: vi.fn(async (command: CommandEnvelope) => { submitted.push(command); }) } as never,
    simulationHealth: { connected: true } as never,
    simulationSubmitTimeoutMs: 1_000,
    withTimeout: ((promise: Promise<unknown>) => promise) as never,
    markSimulationReady: () => {},
    handleSubmitError: () => {},
    recordGatewayEvent: () => {},
    ...(liegeOf ? { liegeOf } : {})
  });
  return { sync, payload: () => JSON.parse(submitted.at(-1)!.payloadJson) as Record<string, unknown> };
};

describe("createAllianceSimulationSync", () => {
  it("sends the bond's liege with an allied sync, and none with a break", async () => {
    const { sync, payload } = setup((a, b) => (a === "x" && b === "y" ? "y" : undefined));
    await sync({ playerId: "x", targetPlayerId: "y", allied: true });
    expect(payload()).toEqual({ targetPlayerId: "y", allied: true, liegePlayerId: "y" });
    await sync({ playerId: "x", targetPlayerId: "y", allied: false });
    expect(payload()).toEqual({ targetPlayerId: "y", allied: false });
  });

  it("sends no liege when none is recorded", async () => {
    const { sync, payload } = setup();
    await sync({ playerId: "x", targetPlayerId: "y", allied: true });
    expect(payload()).toEqual({ targetPlayerId: "y", allied: true });
  });
});
