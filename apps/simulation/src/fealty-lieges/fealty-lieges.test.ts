// Owner, 2026-11-29/30: every bond is fealty, and the realm's top liege wins
// Diplomatic Dominance, so the simulation keeps who swore to whom, synced from
// the gateway and kept across checkpoints and event recovery.
import { describe, expect, it } from "vitest";

import { applySimulationEventsToRecoveredState } from "../event-recovery/event-recovery.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { applyAllianceLiege } from "./fealty-lieges.js";

const sync = (runtime: SimulationRuntime, id: string, payload: Record<string, unknown>): void =>
  runtime.submitCommand({ commandId: id, sessionId: "system-runtime:social", playerId: "a", clientSeq: 0, issuedAt: 1_000, type: "SYNC_ALLIANCE", payloadJson: JSON.stringify(payload) });
const liegesOf = (runtime: SimulationRuntime, id: string) => runtime.exportState().players.find((player) => player.id === id)?.lieges;

describe("applyAllianceLiege", () => {
  it("records the sworn House's liege, ignores a liege who is neither House, and drops it when the bond ends", () => {
    const a = { id: "a" } as { id: string; lieges?: Set<string> }, b = { id: "b" } as { id: string; lieges?: Set<string> };
    applyAllianceLiege(a, b, true, "b");
    expect([a.lieges, b.lieges]).toEqual([new Set(["b"]), undefined]);
    applyAllianceLiege(a, b, true, "stranger");
    expect(a.lieges).toEqual(new Set(["b"]));
    applyAllianceLiege(a, b, false, undefined);
    expect([a.lieges, b.lieges]).toEqual([undefined, undefined]);
  });
});

describe("SYNC_ALLIANCE liege", () => {
  const runtime = () => new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([["a", buildPlayer("a")], ["b", buildPlayer("b")]]),
    seedTiles: new Map(),
    initialState: { tiles: [], activeLocks: [] }
  });

  it("keeps the liege from the gateway, exports it, and drops it when the bond is broken", async () => {
    const sim = runtime();
    const seen = collectEvents(sim);
    sync(sim, "ally", { targetPlayerId: "b", allied: true, liegePlayerId: "b" });
    await Promise.resolve();
    expect(liegesOf(sim, "a")).toEqual(["b"]);
    expect(liegesOf(sim, "b")).toBeUndefined();
    expect(seen).toContainEqual(expect.objectContaining({ messageType: "SOCIAL_STATE_SYNCED", payloadJson: expect.stringContaining('"liegePlayerId":"b"') }));
    sync(sim, "break", { targetPlayerId: "b", allied: false });
    await Promise.resolve();
    expect(liegesOf(sim, "a")).toBeUndefined();
  });

  it("restores lieges from an exported state, only for current allies", () => {
    const state = { tiles: [], activeLocks: [], players: [{ id: "a", allies: ["b"], lieges: ["b", "gone"] }, { id: "b", allies: ["a"] }] };
    const restored = new SimulationRuntime({ now: () => 1_000, seedTiles: new Map(), initialState: state as never });
    expect(liegesOf(restored, "a")).toEqual(["b"]);
  });

  it("replays the liege onto a checkpoint during event recovery", () => {
    const after = applySimulationEventsToRecoveredState({ tiles: [], activeLocks: [], players: [{ id: "a" }, { id: "b" }] }, [
      { eventType: "PLAYER_MESSAGE", commandId: "ally", playerId: "a", messageType: "SOCIAL_STATE_SYNCED", payloadJson: JSON.stringify({ targetPlayerId: "b", allied: true, liegePlayerId: "b" }) }
    ]);
    expect(after.players).toEqual([{ id: "a", allies: ["b"], lieges: ["b"] }, { id: "b", allies: ["a"] }]);
    const broken = applySimulationEventsToRecoveredState(after, [
      { eventType: "PLAYER_MESSAGE", commandId: "break", playerId: "b", messageType: "SOCIAL_STATE_SYNCED", payloadJson: JSON.stringify({ targetPlayerId: "a", allied: false }) }
    ]);
    expect(broken.players).toEqual([{ id: "a", allies: [] }, { id: "b", allies: [] }]);
  });
});
