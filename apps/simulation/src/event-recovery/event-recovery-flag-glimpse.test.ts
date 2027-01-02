import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { applySimulationEventsToRecoveredState } from "./event-recovery.js";

// SET_MUSTER logs the owner's own delta, then tells everyone else a flag stands there. Replayed over it, a flag placed
// just before a restart came back as an empty one with no target (found behind pt-predator's lost army, 2027-01-02).
const batch = (commandId: string, playerId: string, musterJson: string): SimulationEvent =>
  ({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [{ x: 5, y: 5, ownerId: "p1", ownershipState: "SETTLED", musterJson }] }) as SimulationEvent;

const flag = { ownerId: "p1", amount: 240, mode: "MARCH", targetX: 9, targetY: 9, updatedAt: 1 };
const glimpse = JSON.stringify({ ownerId: "p1", mode: "MARCH", amount: 0, updatedAt: 1, glimpse: true });
const recover = (events: SimulationEvent[]) =>
  applySimulationEventsToRecoveredState({ tiles: [{ x: 5, y: 5, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED" }], activeLocks: [] }, events).tiles[0]?.muster;

describe("what others are told about a flag, replayed after a restart", () => {
  it("leaves the flag as its owner set it", () => {
    expect(recover([batch("c", "p1", JSON.stringify(flag)), batch("c:bc", "__broadcast__", glimpse)])).toEqual(flag);
  });

  it("still clears a flag that was taken down", () => {
    expect(recover([batch("c", "p1", JSON.stringify(flag)), batch("d:bc", "__broadcast__", "")])).toBeUndefined();
  });
});
