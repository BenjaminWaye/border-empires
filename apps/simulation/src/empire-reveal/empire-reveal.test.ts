import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { EMPIRE_REVEAL_MIN_GAP_MS } from "./empire-reveal-command.js";
import { applySimulationEventsToRecoveredState } from "../event-recovery/event-recovery.js";
import { shouldPersistEvent } from "../simulation-persistence-queue/simulation-persistence-queue.js";
import { buildPlayerSubscriptionSnapshot } from "../player-snapshot/player-snapshot.js";

// Regression: REVEAL_EMPIRE only recorded its target. Nothing in the vision code read it, so the caster saw no new tile.
const land = (x: number, y: number, ownerId?: string, ownershipState: DomainTileState["ownershipState"] = "SETTLED"): DomainTileState =>
  ({ x, y, terrain: "LAND", ...(ownerId ? { ownerId, ownershipState } : {}) }) as DomainTileState;

const TILES = [land(10, 10, "me"), land(100, 100, "rival"), land(101, 100, "rival", "FRONTIER"), land(102, 100), land(200, 100, "other"), land(250, 100, "barbarian-1")];

const boot = (initialState: ConstructorParameters<typeof SimulationRuntime>[0] extends infer O ? NonNullable<O extends { initialState?: infer S } ? S : never> : never, now = () => 1_000) =>
  new SimulationRuntime({
    now,
    initialPlayers: new Map([
      ["me", buildPlayer("me", { techIds: new Set(["beacon-towers"]) })],
      ...["rival", "other", "barbarian-1"].map((id) => [id, buildPlayer(id)] as const)
    ]),
    seedTiles: new Map(),
    initialState
  });

const harness = () => {
  const clock = { now: 1_000 };
  const runtime = boot({ tiles: TILES as never, activeLocks: [] }, () => clock.now);
  const events = collectEvents(runtime);
  let seq = 0;
  const send = async (type: string, payload: object, playerId = "me") => {
    seq += 1;
    runtime.submitCommand({ commandId: `c${seq}`, sessionId: "s", playerId, clientSeq: type.startsWith("SYNC") ? 0 : seq, issuedAt: 1_000, type: type as never, payloadJson: JSON.stringify(payload) });
    await Promise.resolve();
  };
  const revealNow = (targetPlayerId: string) => send("REVEAL_EMPIRE", { targetPlayerId });
  const reveal = (targetPlayerId: string) => { clock.now += EMPIRE_REVEAL_MIN_GAP_MS; return revealNow(targetPlayerId); };
  return { runtime, events, send, reveal, revealNow };
};
const sees = (runtime: SimulationRuntime, key: string, viewer = "me") =>
  runtime.exportVisibleStateForPlayer(viewer).tiles.some((tile) => `${tile.x},${tile.y}` === key);
const replaceTile = (runtime: SimulationRuntime, tile: DomainTileState) =>
  (runtime as unknown as { replaceTileState: (key: string, tile: DomainTileState) => void }).replaceTileState(`${tile.x},${tile.y}`, tile);

describe("Reveal Empire", () => {
  it("shows every tile the empire owns, and only those, until cancelled", async () => {
    const { runtime, events, reveal } = harness();
    expect(sees(runtime, "100,100")).toBe(false);
    runtime.takeVisionTransitions();
    await reveal("rival");
    expect([sees(runtime, "100,100"), sees(runtime, "101,100"), sees(runtime, "102,100"), sees(runtime, "200,100")]).toEqual([true, true, false, false]);
    // The target learns and sees nothing.
    expect(sees(runtime, "10,10", "rival")).toBe(false);
    // Connected clients get the tiles at once, on this command's own batch.
    expect([...(runtime.takeVisionTransitions().entered.get("me") ?? [])].sort()).toEqual(["100,100", "101,100"]);
    expect(events).toContainEqual(expect.objectContaining({ eventType: "TILE_DELTA_BATCH", commandId: "c1" }));

    await reveal("rival");
    expect(sees(runtime, "100,100")).toBe(false);
    expect([...(runtime.takeVisionTransitions().left.get("me") ?? [])].sort()).toEqual(["100,100", "101,100"]);
  });

  it("follows land the empire gains, garrisons and loses", async () => {
    const { runtime, reveal } = harness();
    await reveal("rival");
    replaceTile(runtime, land(102, 100, "rival", "FRONTIER"));
    expect(sees(runtime, "102,100")).toBe(true);
    replaceTile(runtime, land(102, 100, "rival"));
    expect(sees(runtime, "102,100")).toBe(true);
    replaceTile(runtime, land(102, 100, "other"));
    expect(sees(runtime, "102,100")).toBe(false);
    replaceTile(runtime, land(100, 100));
    expect(sees(runtime, "100,100")).toBe(false);
    // Nothing is left counted after a cancel.
    await reveal("rival");
    for (const key of ["100,100", "101,100", "102,100"]) expect(sees(runtime, key)).toBe(false);
  });

  it("switches to another empire", async () => {
    const { runtime, reveal } = harness();
    await reveal("rival");
    await reveal("other");
    expect([sees(runtime, "100,100"), sees(runtime, "200,100")]).toEqual([false, true]);
  });

  it("can be cancelled during a truce, but not started, and never on Insurgents", async () => {
    const { runtime, events, send, reveal } = harness();
    await reveal("barbarian-1");
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", code: "REVEAL_EMPIRE_INVALID" }));
    expect(sees(runtime, "250,100")).toBe(false);
    await reveal("rival");
    await send("SYNC_TRUCE", { targetPlayerId: "rival", truced: true });
    await reveal("rival");
    expect(sees(runtime, "100,100")).toBe(false);
    await reveal("rival");
    expect(sees(runtime, "100,100")).toBe(false);
  });

  // Each reveal sends the whole empire, so a script alternating the free toggle could keep the server busy.
  it("holds back rapid reveals but never a cancel", async () => {
    const { runtime, events, reveal, revealNow } = harness();
    await reveal("rival");
    await revealNow("other");
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", message: "wait a moment before revealing another" }));
    expect([sees(runtime, "100,100"), sees(runtime, "200,100")]).toEqual([true, false]);
    await revealNow("rival");
    expect(sees(runtime, "100,100")).toBe(false);
  });

  it("replays a switch and a cancel saved after the snapshot", async () => {
    const { runtime, events, reveal } = harness();
    await reveal("rival");
    const before = runtime.exportSnapshotSections().initialState;
    const mark = events.length;
    const recover = () => boot(applySimulationEventsToRecoveredState(structuredClone(before), events.slice(mark).filter(shouldPersistEvent)) as never);
    await reveal("other");
    expect([sees(recover(), "100,100"), sees(recover(), "200,100")]).toEqual([false, true]);
    await reveal("other");
    expect([sees(recover(), "100,100"), sees(recover(), "200,100")]).toEqual([false, false]);
  });

  it("survives a restart, from the snapshot or from events after it, and stays private", async () => {
    const { runtime, events, reveal } = harness();
    const before = runtime.exportSnapshotSections().initialState;
    await reveal("rival");
    const fromSnapshot = boot(runtime.exportSnapshotSections().initialState);
    const fromEvents = boot(applySimulationEventsToRecoveredState(before, events.filter(shouldPersistEvent)) as never);
    for (const rebooted of [fromSnapshot, fromEvents]) {
      expect([sees(rebooted, "100,100"), sees(rebooted, "101,100")]).toEqual([true, true]);
      replaceTile(rebooted, land(100, 100));
      expect(sees(rebooted, "100,100")).toBe(false);
    }
    // What the client is told at login: its own pick, and never anyone else's.
    expect(buildPlayerSubscriptionSnapshot("me", fromSnapshot.exportVisibleStateForPlayer("me")).player?.activeRevealTargets).toEqual(["rival"]);
    const rivalView = fromSnapshot.exportVisibleStateForPlayer("rival");
    expect(rivalView.players.some((player) => player.revealedEmpireId)).toBe(false);
    expect(buildPlayerSubscriptionSnapshot("rival", rivalView).player?.activeRevealTargets).toEqual([]);
  });
});
