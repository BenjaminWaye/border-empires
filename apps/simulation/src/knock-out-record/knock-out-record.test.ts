// Regression (fix check 2026-12-24, pt-oldphone): a player back after five days read "Your empire fell" with no who
// or when. The notice was in memory only, so a deploy lost it, and the flip log behind it holds just 24h.
import { expect, it, vi } from "vitest";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { applySimulationEventsToRecoveredState, type RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import { shouldPersistEvent } from "../simulation-persistence-queue/simulation-persistence-queue.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents, submitRedeployHouse } from "../runtime/runtime.test-helpers.js";

const FELL_AT = 1_000;
const FIVE_DAYS_LATER = FELL_AT + 5 * 24 * 60 * 60 * 1_000;

const openGround = () => Array.from({ length: 81 }, (_, i) => ({ x: 5 + (i % 9), y: 5 + Math.floor(i / 9), terrain: "LAND" as const }));

const fallenRuntime = () => {
  const runtime = new SimulationRuntime({
    now: () => FELL_AT,
    initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000 })]]),
    seedTiles: new Map(),
    initialState: { tiles: openGround(), activeLocks: [] }
  });
  const internals = runtime as unknown as {
    activityLogs: { topCaptorOf: (playerId: string) => string | undefined };
    respawnIfEliminated(playerId: string, commandId: string): void;
  };
  internals.activityLogs.topCaptorOf = () => "ai-4";
  return { runtime, fall: () => internals.respawnIfEliminated("player-1", "lock-1") };
};

/** The saved snapshot as a new process reads it: JSON, then a boot days later with an empty flip log. */
const restart = (state: unknown): SimulationRuntime =>
  new SimulationRuntime({ now: () => FIVE_DAYS_LATER, seedTiles: new Map(), initialState: JSON.parse(JSON.stringify(state)) as RecoveredSimulationState });

it("still says who took the empire and when after a restart days later", () => {
  const { runtime, fall } = fallenRuntime();
  fall();
  const booted = restart(runtime.exportSnapshotSections().initialState);
  expect(booted.fogMemoryFor("player-1").landlessCause).toEqual({ fellToPlayerId: "ai-4", fellAt: FELL_AT });
});

it("replays a knock-out that happened after the last snapshot", () => {
  const { runtime, fall } = fallenRuntime();
  const before = JSON.parse(JSON.stringify(runtime.exportSnapshotSections().initialState)) as RecoveredSimulationState;
  const seen: SimulationEvent[] = collectEvents(runtime);
  fall();
  const booted = restart(applySimulationEventsToRecoveredState(before, seen.filter(shouldPersistEvent)));
  expect(booted.fogMemoryFor("player-1").landlessCause).toEqual({ fellToPlayerId: "ai-4", fellAt: FELL_AT });
});

it("keeps the knock-out's time on the landing, then forgets the record", async () => {
  const { runtime, fall } = fallenRuntime();
  fall();
  const booted = restart(runtime.exportSnapshotSections().initialState);
  const saved = JSON.parse(JSON.stringify(booted.exportSnapshotSections().initialState)) as RecoveredSimulationState;
  const seen: SimulationEvent[] = collectEvents(booted);
  submitRedeployHouse(booted, "player-1", "redeploy-1");
  await vi.waitFor(() => expect(booted.fogMemoryFor("player-1").landless).toBe(false));

  const notice = booted.peekRespawnNoticeForPlayer("player-1");
  expect(notice).toMatchObject({ reasonCode: "eliminated", fellToPlayerId: "ai-4", at: FELL_AT });
  expect(notice?.fellAtUnknown).toBeUndefined();

  const knockOutOf = (state: RecoveredSimulationState) => state.players?.find((player) => player.id === "player-1")?.knockOut;
  expect(knockOutOf(saved)).toEqual({ at: FELL_AT, fellToPlayerId: "ai-4" });
  expect(knockOutOf(booted.exportSnapshotSections().initialState as RecoveredSimulationState)).toBeUndefined();
  expect(knockOutOf(applySimulationEventsToRecoveredState(saved, seen.filter(shouldPersistEvent)))).toBeUndefined();
});

// A record left on a House that has landed again would put the old captor and time on its next fall.
it("drops the record of a House that holds land again", () => {
  const { runtime, fall } = fallenRuntime();
  fall();
  const saved = JSON.parse(JSON.stringify(runtime.exportSnapshotSections().initialState)) as RecoveredSimulationState;
  saved.tiles = saved.tiles.map((tile, index) => (index === 0 ? { ...tile, ownerId: "player-1", ownershipState: "SETTLED" } : tile));
  const booted = restart(saved).exportSnapshotSections().initialState as RecoveredSimulationState;
  expect(booted.players?.find((player) => player.id === "player-1")?.knockOut).toBeUndefined();
});
