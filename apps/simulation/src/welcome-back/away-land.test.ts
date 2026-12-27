import { describe, expect, it } from "vitest";
import { DEFAULT_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { AWAY_LAND_MAX_TAKERS, noteAwayTileFlip } from "./away-land.js";

const DAY = 24 * 60 * 60_000;
const tile = (x: number, ownerId: string) => ({ x, y: 5, terrain: "LAND" as const, ownerId, ownershipState: "SETTLED" as const });
const saved = (id: string, isAi = false) => ({ id, isAi, points: 0, manpower: 100, techIds: [], domainIds: [], allies: [], autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS } });
const boot = (now: number, tiles: ReturnType<typeof tile>[], players: object[]) =>
  new SimulationRuntime({ now: () => now, seedTiles: new Map(), initialState: { tiles, activeLocks: [], players: players as never } });
const playersOf = (runtime: SimulationRuntime) => (runtime as unknown as { state: { players: Map<string, { awayLand?: { takenBy: Record<string, number> } }> } }).state.players;

describe("whole-absence report", () => {
  // Playtest Run 7b: after days away the report only covered the last 24 hours.
  it("compares land held at the last command with land held now, across a restart", () => {
    const start = 10 * DAY;
    const before = boot(start, [tile(5, "p1"), tile(6, "p1"), tile(7, "p1")], [saved("p1"), saved("p2")]);
    before.updatePlayerLastActive("p1", start);
    noteAwayTileFlip(playersOf(before), { fromOwner: "p1", toOwner: "p2" });
    noteAwayTileFlip(playersOf(before), { fromOwner: "p1", toOwner: "p2" });
    const kept = before.exportState().players;
    expect(kept.find((p) => p.id === "p1")?.awayLand).toEqual({ tiles: 3, towns: 0, takenBy: { p2: 2 } });
    expect(JSON.stringify(before.exportSnapshotSections())).toContain('"awayLand":{"tiles":3');

    const after = boot(start + 3 * DAY, [tile(5, "p1")], kept);
    const summary = after.welcomeBackSummary("p1", start + 3 * DAY);
    expect(summary.land).toEqual({ tilesBefore: 3, tilesNow: 1, townsBefore: 0, townsNow: 0, takenBy: [{ playerId: "p2", tiles: 2 }] });
    after.updatePlayerLastActive("p1", start + 3 * DAY);
    expect(playersOf(after).get("p1")?.awayLand).toEqual({ tiles: 1, towns: 0, takenBy: {} });
  });

  it("stays out of the way when the activity list already covers the absence", () => {
    const runtime = boot(DAY, [tile(5, "p1")], [saved("p1")]);
    runtime.updatePlayerLastActive("p1", DAY);
    expect(runtime.welcomeBackSummary("p1", 2 * DAY).land).toBeUndefined();
  });

  it("keeps no record for AI Houses, neutral land or a tile kept, and names a bounded number of Houses", () => {
    const runtime = boot(DAY, [tile(5, "p1"), tile(6, "ai-1")], [saved("p1"), saved("ai-1", true)]);
    runtime.updatePlayerLastActive("p1", DAY);
    runtime.updatePlayerLastActive("ai-1", DAY);
    const players = playersOf(runtime);
    expect(players.get("ai-1")?.awayLand).toBeUndefined();
    noteAwayTileFlip(players, { fromOwner: "ai-1", toOwner: "p1" });
    noteAwayTileFlip(players, { fromOwner: "p1", toOwner: undefined });
    noteAwayTileFlip(players, { fromOwner: "p1", toOwner: "p1" });
    expect(players.get("p1")?.awayLand?.takenBy).toEqual({});
    for (let i = 0; i < AWAY_LAND_MAX_TAKERS + 3; i += 1) noteAwayTileFlip(players, { fromOwner: "p1", toOwner: `h${i}` });
    expect(Object.keys(players.get("p1")?.awayLand?.takenBy ?? {})).toHaveLength(AWAY_LAND_MAX_TAKERS);
    // A late conqueror is counted even when the list was already full of one-tile takers.
    for (let i = 0; i < 20; i += 1) noteAwayTileFlip(players, { fromOwner: "p1", toOwner: "conqueror" });
    expect(players.get("p1")?.awayLand?.takenBy.conqueror).toBe(20);
    expect(Object.keys(players.get("p1")?.awayLand?.takenBy ?? {})).toHaveLength(AWAY_LAND_MAX_TAKERS);
  });
});
