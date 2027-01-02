import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { NEWCOMER_PROTECTION_MS } from "@border-empires/shared";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { capturedStructureFields } from "../capture-structures/capture-structures.js";
import { mergePlannerTileDelta, toPlannerTileDelta } from "../ai/planner-tile-delta-merge.js";
import { toPlannerTileView } from "../ai/planner-world-view-slice.js";
import { createBarbarianPlanner } from "../ai/system-job-barbarian-planner.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { isMarchSiegeTarget } from "../runtime-muster-tick/muster-march-siege.js";
import { landingProtection } from "./newcomer-protection-runtime.js";

const NOW = 1_000;
const UNTIL = NOW + NEWCOMER_PROTECTION_MS;
const cover = { ownerId: "player-2", until: UNTIL };
const flagTile: DomainTileState = { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT" }, muster: { ownerId: "player-1", amount: 999, mode: "HOLD", updatedAt: 0 } };
const land = (x: number, y: number, extra: Partial<DomainTileState> = {}): DomainTileState => ({ x, y, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", ...extra });
const homeTown = (extra: Partial<DomainTileState> = {}): DomainTileState => land(10, 11, { town: { type: "FARMING", populationTier: "SETTLEMENT", newcomerProtection: cover }, ...extra });

const build = (tiles: DomainTileState[], now = NOW): SimulationRuntime =>
  new SimulationRuntime({
    now: () => now,
    seedTiles: new Map(),
    initialPlayers: new Map(["player-1", "player-2"].map((id) => [id, buildPlayer(id, { manpower: 1_000 })])),
    initialState: { activeLocks: [], tiles }
  });
const attack = async (runtime: SimulationRuntime, playerId: string, from: [number, number], to: [number, number]): Promise<SimulationEvent[]> => {
  const events = collectEvents(runtime);
  runtime.submitCommand({ commandId: "attack-1", sessionId: "s", playerId, clientSeq: 1, issuedAt: NOW, type: "ATTACK", payloadJson: JSON.stringify({ fromX: from[0], fromY: from[1], toX: to[0], toY: to[1] }) });
  await Promise.resolve();
  await Promise.resolve();
  return events;
};
const live = (runtime: SimulationRuntime) => runtime as unknown as { state: { tiles: Map<string, DomainTileState> }; replaceTileState: (key: string, tile: DomainTileState) => void };
const tileAt = (runtime: SimulationRuntime, x: number, y: number) => live(runtime).state.tiles.get(`${x},${y}`)!;

describe("a newcomer's first town and AFC can't be taken for 48 hours", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("covers a human's first landing only", () => {
    expect(landingProtection({ id: "p", isAi: false }, true, NOW)).toEqual({ newcomerProtection: { ownerId: "p", until: UNTIL } });
    expect(landingProtection({ id: "p", isAi: true }, true, NOW)).toEqual({});
    expect(landingProtection({ id: "p", isAi: false }, false, NOW)).toEqual({});
    expect(landingProtection({ id: "p", isAi: false, redeploys: 1 }, true, NOW)).toEqual({});
  });

  it("lands a joining player with it", () => {
    const open: DomainTileState[] = Array.from({ length: 225 }, (_, i) => ({ x: 5 + (i % 15), y: 5 + Math.floor(i / 15), terrain: "LAND" }));
    const runtime = build(open);
    expect(runtime.ensurePlayerHasSpawnTerritory("newcomer", undefined, undefined, { firstLandingOnly: true })).toBe(true);
    const afc = [...live(runtime).state.tiles.values()].find((tile) => tile.ownerId === "newcomer" && tile.afc)?.afc;
    expect(afc?.newcomerProtection).toEqual({ ownerId: "newcomer", until: UNTIL });
  });

  it("refuses an attack on the town, and allows it once the time is up", async () => {
    const refused = await attack(build([flagTile, homeTown()]), "player-1", [10, 10], [10, 11]);
    expect(refused).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", code: "SHIELDED" }));
    const later = await attack(build([flagTile, homeTown()], UNTIL), "player-1", [10, 10], [10, 11]);
    expect(later.map((event) => event.eventType)).toContain("COMMAND_ACCEPTED");
  });

  it("covers nothing else the newcomer holds", async () => {
    const events = await attack(build([flagTile, homeTown({ x: 12, y: 12 }), land(10, 11)]), "player-1", [10, 10], [10, 11]);
    expect(events.map((event) => event.eventType)).toContain("COMMAND_ACCEPTED");
  });

  it("ends when the newcomer attacks another House, not Insurgents", async () => {
    const mine = homeTown({ muster: { ownerId: "player-2", amount: 999, mode: "HOLD", updatedAt: 0 } });
    const onHouse = build([{ ...flagTile, ownershipState: "FRONTIER", muster: undefined }, mine]);
    const events = await attack(onHouse, "player-2", [10, 11], [10, 10]);
    expect(events.map((event) => event.eventType)).toContain("COMMAND_ACCEPTED");
    expect(tileAt(onHouse, 10, 11).town?.newcomerProtection).toBeUndefined();

    const onInsurgents = build([{ x: 10, y: 10, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" }, mine]);
    expect((await attack(onInsurgents, "player-2", [10, 11], [10, 10])).map((event) => event.eventType)).toContain("COMMAND_ACCEPTED");
    expect(tileAt(onInsurgents, 10, 11).town?.newcomerProtection).toEqual(cover);
  });

  it("shares the AFC's protection with the first town garrisoned, not the second", async () => {
    const afc = land(20, 20, { afc: { ownerId: "player-2", status: "active", activatedAt: 0, newcomerProtection: cover } });
    const bare = (x: number): DomainTileState => land(x, 20, { ownershipState: "FRONTIER", town: { type: "FARMING", populationTier: "SETTLEMENT" } });
    const runtime = build([afc, bare(21), bare(19)]);
    const settle = (x: number): void => {
      live(runtime).replaceTileState(`${x},20`, { ...tileAt(runtime, x, 20), ownershipState: "SETTLED" });
    };
    settle(21);
    settle(19);
    expect(tileAt(runtime, 21, 20).town?.newcomerProtection).toEqual(cover);
    expect(tileAt(runtime, 19, 20).town?.newcomerProtection).toBeUndefined();
  });

  it("survives a save and a restart", () => {
    const afc = land(20, 20, { afc: { ownerId: "player-2", status: "active", newcomerProtection: cover } });
    const saved = JSON.parse(JSON.stringify(build([homeTown(), afc]).exportSnapshotSections().initialState)) as NonNullable<ConstructorParameters<typeof SimulationRuntime>[0]>["initialState"];
    const restarted = new SimulationRuntime({ now: () => NOW, seedTiles: new Map(), initialPlayers: new Map([["player-2", buildPlayer("player-2")]]), initialState: saved! });
    expect(tileAt(restarted, 10, 11).town?.newcomerProtection).toEqual(cover);
    expect(tileAt(restarted, 20, 20).afc?.newcomerProtection).toEqual(cover);
  });

  it("goes with a captured AFC's old owner", () => {
    const taken = capturedStructureFields(land(20, 20, { afc: { ownerId: "player-2", status: "active", newcomerProtection: cover } }), "player-1", NOW);
    expect(taken.afc).toBeDefined();
    expect(taken.afc?.newcomerProtection).toBeUndefined();
  });

  it("reaches the AI's own copy of the map, whole or as an update", () => {
    for (const tile of [homeTown(), land(20, 20, { afc: { ownerId: "player-2", status: "active", newcomerProtection: cover } })]) {
      const view = toPlannerTileView(tile);
      const merged = mergePlannerTileDelta(undefined, toPlannerTileDelta(view));
      expect((view.town ?? view.afc)?.newcomerProtection).toEqual(cover);
      expect((merged?.town ?? merged?.afc)?.newcomerProtection).toEqual(cover);
    }
  });

  it("is no target for a march or an Insurgent camp", () => {
    expect(isMarchSiegeTarget(homeTown(), "player-1", undefined, NOW)).toBe(false);
    expect(isMarchSiegeTarget(homeTown(), "player-1", undefined, UNTIL)).toBe(true);
    const camp: DomainTileState = { x: 10, y: 10, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED", campId: "10,10" };
    const choose = (now: number) => {
      const tiles = new Map([camp, homeTown()].map((tile) => [`${tile.x},${tile.y}`, tile]));
      return createBarbarianPlanner({ tilesByKey: tiles, campIds: () => ["10,10"], campTiles: () => [camp], getDockLinksByDockTileKey: () => new Map(), getAwakeCampIds: () => new Set(["10,10"]), now: () => now }).choose(1, now);
    };
    expect(choose(NOW)).toBeNull();
    expect(choose(UNTIL)?.type).toBe("ATTACK");
  });
});
