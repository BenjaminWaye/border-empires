import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { CombatLockIndex } from "../combat-lock-index/combat-lock-index.js";
import { ExploredTilesStore } from "../explored-tiles/explored-tiles-store.js";
import { createEmptyPlayerRuntimeSummary } from "../player-runtime-summary.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { AFC_CALL_DOWN_ORIGIN_SCAN_LIMIT, planAiAfcCallDown } from "./ai-afc-call-down.js";

/** AI House "ai-1" holds 8..12 with its AFC at (10,10); open land from 5..40 (or sea past a 1-tile beach on an island); it has explored `explore`. */
const fixture = (options: { explore: (x: number, y: number) => boolean; domains?: string[]; island?: boolean }) => {
  const tiles: DomainTileState[] = [];
  for (let x = 5; x <= 40; x++) for (let y = 5; y <= 30; y++) {
    const home = x >= 8 && x <= 12 && y >= 8 && y <= 12;
    const sea = options.island && (x < 7 || x > 13 || y < 7 || y > 13);
    tiles.push({ x, y, terrain: sea ? "SEA" : "LAND", ...(home ? { ownerId: "ai-1", ownershipState: "SETTLED" as const } : {}) });
  }
  tiles.find(t => t.x === 10 && t.y === 10)!.afc = { ownerId: "ai-1", status: "active", activatedAt: 0 };
  const explored = new ExploredTilesStore(WORLD_WIDTH, WORLD_HEIGHT);
  for (const tile of tiles) if (options.explore(tile.x, tile.y)) explored.mark("ai-1", tile.x, tile.y);
  const player = buildPlayer("ai-1", { isAi: true, points: 500, manpower: 1000, landingReserveGranted: true });
  player.afcUpgradeRuleset = "afc-v1";
  for (const id of options.domains ?? ["afc-dominion-3"]) player.domainIds.add(id);
  const runtime = new SimulationRuntime({ now: () => 5000, scheduleAfter: (delay, callback) => { if (delay === 0) callback(); },
    initialPlayers: new Map([["ai-1", player]]), seedTiles: new Map(), initialState: { tiles, activeLocks: [], exploredTiles: explored.exportSnapshot() } });
  const events = collectEvents(runtime);
  const afcTiles = () => runtime.exportState().tiles.filter(t => t.afcJson?.includes('"ownerId":"ai-1"'));
  const callDownEvents = () => events.filter(e => "commandId" in e && String(e.commandId).startsWith("ai-runtime:afc-call-down"));
  const exported = () => runtime.exportState().players.find(p => p.id === "ai-1")!;
  return { runtime, afcTiles, callDownEvents, exported };
};

describe("AI Orbital Drop Clearance", () => {
  it("lands one free AFC on explored open land and never retries once the charge is spent", () => {
    const f = fixture({ explore: (x) => x <= 30 });
    f.runtime.tickAetherShields(1_000);
    expect(f.callDownEvents()).toContainEqual(expect.objectContaining({ eventType: "COMMAND_RESOLVED" }));
    expect(f.callDownEvents().filter(e => e.eventType === "COMMAND_REJECTED")).toEqual([]);
    expect(f.afcTiles()).toHaveLength(2);
    const landed = f.afcTiles().find(t => !(t.x === 10 && t.y === 10))!;
    expect(landed.x > 12 || landed.y > 12 || landed.x < 8 || landed.y < 8).toBe(true);
    expect(f.exported().afcCampaign?.callDownsUsed).toBe(1);
    expect(f.exported().points).toBe(500);

    const eventCount = f.callDownEvents().length;
    for (let pass = 1; pass <= 4; pass++) f.runtime.tickAetherShields(1_000 + pass * 15_000);
    expect(f.callDownEvents()).toHaveLength(eventCount);
    expect(f.afcTiles()).toHaveLength(2);
    expect(f.exported().afcCampaign?.callDownsUsed).toBe(1);
  });

  it("issues nothing when no explored site past the border is valid", () => {
    // A cramped island: the only open land is a one-tile beach, too narrow for a 3x3 footprint.
    const f = fixture({ explore: () => true, island: true });
    for (let pass = 0; pass < 3; pass++) f.runtime.tickAetherShields(1_000 + pass * 15_000);
    expect(f.callDownEvents()).toEqual([]);
    expect(f.afcTiles()).toHaveLength(1);
    expect(f.exported().afcCampaign?.callDownsUsed ?? 0).toBe(0);
  });

  it("issues nothing without Orbital Drop Clearance", () => {
    const f = fixture({ explore: (x) => x <= 30, domains: ["afc-dominion-1"] });
    f.runtime.tickAetherShields(1_000);
    expect(f.callDownEvents()).toEqual([]);
  });
});

describe("planAiAfcCallDown scan budget", () => {
  it("bounds each pass and resumes past interior territory to find the border", () => {
    let reads = 0;
    class CountedTiles extends Map<string, DomainTileState> {
      override get(key: string): DomainTileState | undefined { reads++; return super.get(key); }
    }
    const tiles = new CountedTiles();
    const summary = createEmptyPlayerRuntimeSummary();
    // A 40x40 solid block: only its outer ring has open land 3-5 tiles away.
    for (let x = 0; x < 60; x++) for (let y = 0; y < 60; y++) {
      const owned = x >= 10 && x < 50 && y >= 10 && y < 50;
      tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ...(owned ? { ownerId: "ai-1", ownershipState: "SETTLED" as const } : {}) });
    }
    // Interior first, so the first passes find nothing.
    for (let x = 20; x < 40; x++) for (let y = 20; y < 40; y++) summary.territoryTileKeys.add(`${x},${y}`);
    for (let x = 10; x < 50; x++) for (let y = 10; y < 50; y++) summary.territoryTileKeys.add(`${x},${y}`);
    const player = buildPlayer("ai-1", { isAi: true });
    player.afcUpgradeRuleset = "afc-v1";
    player.domainIds.add("afc-dominion-3");
    const context = { tiles, locksByTile: new CombatLockIndex(), pendingSettlementsByTile: new Map(), summaryForPlayer: () => summary, isExplored: () => true, now: () => 1000 };
    let command;
    let passes = 0;
    while (!command && passes < 200) {
      reads = 0;
      command = planAiAfcCallDown(context, player);
      passes++;
      expect(reads).toBeLessThanOrEqual(AFC_CALL_DOWN_ORIGIN_SCAN_LIMIT * (1 + 16 * 60));
    }
    expect(passes).toBeGreaterThan(1);
    expect(command).toMatchObject({ type: "CALL_DOWN_AFC", playerId: "ai-1" });
    const { x, y } = JSON.parse(command!.payloadJson) as { x: number; y: number };
    expect(tiles.get(`${x},${y}`)?.ownerId).toBeUndefined();
    expect(summary.afcCallDownSiteCursor).toBeUndefined();
  });
});
