import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { afcCampaignGuardCounters } from "../afc-specializations/afc-diagnostics.js";
import { CombatLockIndex } from "../combat-lock-index/combat-lock-index.js";
import { ExploredTilesStore } from "../explored-tiles/explored-tiles-store.js";
import { createEmptyPlayerRuntimeSummary } from "../player-runtime-summary.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { AFC_CALL_DOWN_BORDER_PROBE_LIMIT, AFC_CALL_DOWN_ORIGIN_VISIT_LIMIT, AFC_CALL_DOWN_PROBE_OFFSETS, planAiAfcCallDown } from "./ai-afc-call-down.js";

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

/** Tile reads one probe can cost: owner check, site rule (centre + 5x5 clear + 3x3 members), busy footprint, 5x5 score. */
const READS_PER_PROBE = 1 + (1 + 25 + 9) + 9 + 25;
const READS_PER_ORIGIN = 1 + 4;

const plannerFixture = (options: { width: number; height: number; owned: (x: number, y: number) => boolean; order?: (keys: string[]) => string[];
  terrain?: (x: number, y: number) => "LAND" | "SEA"; rival?: (x: number, y: number) => boolean; explored?: (x: number, y: number) => boolean }) => {
  let reads = 0;
  class CountedTiles extends Map<string, DomainTileState> {
    override get(key: string): DomainTileState | undefined { reads++; return super.get(key); }
  }
  const tiles = new CountedTiles();
  const summary = createEmptyPlayerRuntimeSummary();
  const ownedKeys: string[] = [];
  for (let x = 0; x < options.width; x++) for (let y = 0; y < options.height; y++) {
    const owner = options.owned(x, y) ? "ai-1" : options.rival?.(x, y) ? "rival" : undefined;
    tiles.set(`${x},${y}`, { x, y, terrain: options.terrain?.(x, y) ?? "LAND", ...(owner ? { ownerId: owner, ownershipState: "SETTLED" as const } : {}) });
    if (owner === "ai-1") ownedKeys.push(`${x},${y}`);
  }
  for (const key of options.order?.(ownedKeys) ?? ownedKeys) summary.territoryTileKeys.add(key);
  const player = buildPlayer("ai-1", { isAi: true });
  player.afcUpgradeRuleset = "afc-v1";
  player.domainIds.add("afc-dominion-3");
  const explored = options.explored ?? (() => true);
  const context = { tiles, locksByTile: new CombatLockIndex(), pendingSettlementsByTile: new Map(), summaryForPlayer: () => summary,
    isExplored: (_id: string, x: number, y: number) => explored(x, y), now: () => 1000 };
  /** Runs passes until a command comes back (or `maxPasses`), returning it with per-pass read counts. */
  const plan = (maxPasses = 50) => {
    const readsPerPass: number[] = [];
    let command;
    while (!command && readsPerPass.length < maxPasses) {
      reads = 0;
      command = planAiAfcCallDown(context, player);
      readsPerPass.push(reads);
    }
    const site = command ? JSON.parse(command.payloadJson) as { x: number; y: number } : undefined;
    return { command, site, readsPerPass };
  };
  const pass = () => planAiAfcCallDown(context, player);
  return { tiles, summary, plan, pass };
};

/** Strip y 10..12. West of x=30 the sea closes in (sites score 20); east, rival posts dot rows 5 and 17 (sites score 22-23).
 * Sea past both ends, so no site scores a perfect 25 and every choice needs a full rotation. */
const stripFixture = () => plannerFixture({ width: 60, height: 30, owned: (x, y) => x >= 10 && x <= 50 && y >= 10 && y <= 12,
  terrain: (x, y) => x < 8 || x > 52 || (x < 30 && (y <= 5 || y >= 17)) ? "SEA" : "LAND", rival: (x, y) => x >= 30 && x % 2 === 0 && (y === 5 || y === 17) });

describe("planAiAfcCallDown scan", () => {
  it("stays inside its per-pass read budget when no site ends the scan early", () => {
    // A 40x40 block in explored-checkerboard land: every probed site is valid but scores below 25, so nothing breaks early.
    const f = plannerFixture({ width: 70, height: 70, owned: (x, y) => x >= 15 && x < 55 && y >= 15 && y < 55, explored: (x, y) => (x + y) % 2 === 0 });
    const { command, site, readsPerPass } = f.plan();
    const budget = AFC_CALL_DOWN_ORIGIN_VISIT_LIMIT * READS_PER_ORIGIN + AFC_CALL_DOWN_BORDER_PROBE_LIMIT * AFC_CALL_DOWN_PROBE_OFFSETS.length * READS_PER_PROBE;
    for (const reads of readsPerPass) expect(reads).toBeLessThanOrEqual(budget);
    // The worst case is really exercised: passes do far more than one full probe per border origin.
    expect(Math.max(...readsPerPass)).toBeGreaterThan(AFC_CALL_DOWN_BORDER_PROBE_LIMIT * READS_PER_PROBE * 2);
    expect(command).toMatchObject({ type: "CALL_DOWN_AFC", playerId: "ai-1" });
    expect(f.tiles.get(`${site!.x},${site!.y}`)?.ownerId).toBeUndefined();
    expect(f.summary.afcCallDownSiteScan).toBeUndefined();
  });

  it("passes over interior territory quickly, even when it was claimed first", () => {
    const f = plannerFixture({ width: 120, height: 120, owned: (x, y) => x >= 10 && x < 110 && y >= 10 && y < 110,
      order: (keys) => [...keys].sort((a, b) => ring(b) - ring(a)) });
    const { command, readsPerPass } = f.plan();
    expect(command).toBeDefined();
    // 10,000 tiles, interior first: the border is reached within 10,000 / 512 passes, not 10,000 / 32.
    expect(readsPerPass.length).toBeLessThanOrEqual(Math.ceil(10_000 / AFC_CALL_DOWN_ORIGIN_VISIT_LIMIT) + 1);
  });

  it("keeps the best site across passes instead of spending the charge on the first window", () => {
    const f = stripFixture();
    const { site, readsPerPass } = f.plan();
    expect(readsPerPass.length).toBeGreaterThan(1);
    expect(site!.x).toBeGreaterThanOrEqual(30);
  });

  it("re-checks the kept site before spending the charge and starts over when the AI has since taken it", () => {
    const f = stripFixture();
    expect(f.pass()).toBeUndefined();
    const kept = f.summary.afcCallDownSiteScan!.best!;
    kept.score = 25; // nothing later in the rotation beats it, so it is the site the re-check sees
    // Ordinary expansion settles the kept site before the rotation finishes.
    f.tiles.set(`${kept.x},${kept.y}`, { x: kept.x, y: kept.y, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED" });
    const staleBefore = afcCampaignGuardCounters.aiCallDownSitesWentStale;
    const issuedBefore = afcCampaignGuardCounters.aiCallDownsIssued;
    const { site } = f.plan();
    expect(afcCampaignGuardCounters.aiCallDownSitesWentStale).toBe(staleBefore + 1);
    expect(afcCampaignGuardCounters.aiCallDownsIssued).toBe(issuedBefore + 1);
    expect(site).toBeDefined();
    expect(site).not.toEqual({ x: kept.x, y: kept.y });
    expect(f.tiles.get(`${site!.x},${site!.y}`)?.ownerId).toBeUndefined();
  });

  it("finishes a rotation even while the territory keeps growing at the iterator's tail", () => {
    const f = stripFixture();
    let command;
    let added = 0;
    for (let pass = 0; pass < 10 && !command; pass++) {
      command = f.pass();
      // Faster than the scan can visit: 1,000 new keys a pass (ids only, as fresh claims would be).
      for (let i = 0; i < 1_000; i++) f.summary.territoryTileKeys.add(`grown-${added++}`);
    }
    expect(command).toMatchObject({ type: "CALL_DOWN_AFC" });
  });

  it("only lands on explored land, even when better ground lies unexplored", () => {
    const f = plannerFixture({ width: 40, height: 40, owned: (x, y) => x >= 10 && x <= 14 && y >= 10 && y <= 14, explored: (x) => x <= 16 });
    const { site } = f.plan();
    expect(site!.x).toBeLessThanOrEqual(16);
    const none = plannerFixture({ width: 40, height: 40, owned: (x, y) => x >= 10 && x <= 14 && y >= 10 && y <= 14, explored: (x, y) => x >= 10 && x <= 14 && y >= 10 && y <= 14 });
    expect(none.plan(5).command).toBeUndefined();
  });
});

/** Distance from the 120x120 block's edge, for interior-first ordering. */
const ring = (key: string): number => {
  const [x, y] = key.split(",").map(Number) as [number, number];
  return Math.min(x - 10, 109 - x, y - 10, 109 - y);
};
