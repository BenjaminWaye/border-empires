import { describe, expect, it } from "vitest";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { RESOURCE_NETWORKS, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { ExploredTilesStore } from "../explored-tiles/explored-tiles-store.js";
import { afcCampaignGuardCounters } from "../afc-specializations/afc-diagnostics.js";

const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const POOL = 300;

/**
 * p holds 10..18 x 10..18 with no AFC and POOL manpower (kept above its zero cap as overflow,
 * as after losing the last AFC) and 200 mustered at (10,10). e holds 6..9 on row 10 with an AFC at (8,10) founded by p.
 */
const fixture = (options: { techIds?: string[]; callDown?: boolean } = {}) => {
  let now = 1000;
  let sequence = 0;
  const timers: Array<{ at: number; callback: () => void }> = [];
  const tiles: DomainTileState[] = [];
  for (let x = 5; x <= 35; x++) for (let y = 5; y <= 30; y++) tiles.push({ x, y, terrain: "LAND", ...(x >= 10 && x <= 18 && y >= 10 && y <= 18 ? { ownerId: "p", ownershipState: "SETTLED" as const } : {}) });
  for (let x = 6; x <= 9; x++) { const t = tiles.find(t => t.x === x && t.y === 10)!; t.ownerId = "e"; t.ownershipState = "SETTLED"; }
  tiles.find(t => t.x === 10 && t.y === 10)!.muster = { ownerId: "p", amount: 200, mode: "HOLD", updatedAt: 0 };
  tiles.find(t => t.x === 8 && t.y === 10)!.afc = { ownerId: "e", status: "active", activatedAt: 0, foundedBy: "p" };
  const explored = new ExploredTilesStore(WORLD_WIDTH, WORLD_HEIGHT);
  for (let x = 5; x <= 35; x++) for (let y = 5; y <= 30; y++) explored.mark("p", x, y);
  const p = buildPlayer("p", { points: 500, manpower: POOL, landingReserveGranted: true, techIds: new Set(options.techIds ?? []), mods: { attack: 1000, defense: 1, income: 1, vision: 1 } });
  if (options.callDown) { p.afcUpgradeRuleset = "afc-v1"; p.domainIds.add("afc-dominion-3"); }
  const runtime = new SimulationRuntime({ now: () => now,
    scheduleAfter: (delay, callback) => { if (delay === 0) callback(); else timers.push({ at: now + delay, callback }); },
    initialPlayers: new Map([["p", p], ["e", buildPlayer("e", { points: 500, manpower: 1000 })]]),
    seedTiles: new Map(), initialState: { tiles, activeLocks: [], afcGlobalLosses: 1, exploredTiles: explored.exportSnapshot() } });
  const events = collectEvents(runtime);
  const submit = async (type: CommandEnvelope["type"], payload: object): Promise<string> => {
    const commandId = `regain-${++sequence}`;
    runtime.submitCommand({ type, commandId, playerId: "p", sessionId: "regain-test", clientSeq: sequence, issuedAt: now, payloadJson: JSON.stringify(payload) });
    await flush(); return commandId;
  };
  const player = () => runtime.exportState().players.find(entry => entry.id === "p")!;
  const tileAt = (x: number, y: number) => runtime.exportState().tiles.find(t => t.x === x && t.y === y);
  const advance = (at: number): void => { now = at; runtime.tickAetherShields(now); };
  const runDue = async (): Promise<void> => {
    for (const task of timers.splice(0)) { if (task.at <= now) task.callback(); else timers.push(task); }
    await flush();
  };
  /** Runs every pending timer at its own time, earliest first (no more game time than they need). */
  const runDueTimers = async (): Promise<void> => {
    while (timers.length > 0) { now = Math.max(now, Math.min(...timers.map(t => t.at))); await runDue(); }
  };
  return { runtime, events, submit, player, tileAt, advance, runDue, runDueTimers, setNow: (at: number) => { now = at; } };
};

const rejections = (events: ReadonlyArray<{ eventType: string }>) => events.filter(e => e.eventType === "COMMAND_REJECTED");

describe("regaining an AFC raises the manpower cap, not the pool (Playtest Run 7, PR 7)", () => {
  it("paid replacement landing, for a House with a resource-network tech", async () => {
    const f = fixture({ techIds: [RESOURCE_NETWORKS.PRECURSOR_SALVAGE.tech] });
    expect(f.player().manpowerCap).toBe(0);
    await f.submit("BUILD_AFC", { x: 10, y: 15 }); // footprint reaches x=9: the landing rewrites land around it
    expect(rejections(f.events)).toEqual([]);
    const before = f.player().manpower;
    f.advance(61000);
    expect(f.tileAt(10, 15)?.afcJson).toContain('"status":"active"');
    expect(f.player().manpowerCap).toBeGreaterThan(0);
    expect(f.player().manpower).toBe(before);
  });

  it("free call-down (Orbital Drop Clearance) while the House has no AFC", async () => {
    const f = fixture({ callDown: true });
    const before = f.player().manpower;
    const holds = afcCampaignGuardCounters.regainManpowerHolds;
    await f.submit("CALL_DOWN_AFC", { x: 25, y: 22 });
    expect(rejections(f.events)).toEqual([]);
    expect(f.tileAt(25, 22)?.afcJson).toContain('"status":"active"');
    expect(f.player().manpowerCap).toBeGreaterThan(0);
    expect(f.player().manpower).toBe(before);
    expect(afcCampaignGuardCounters.regainManpowerHolds).toBe(holds + 1);
  });

  it("retaking the House's own AFC site in combat", async () => {
    const f = fixture();
    const before = f.player().manpower;
    const id = await f.submit("ATTACK", { fromX: 10, fromY: 10, toX: 9, toY: 10 });
    expect(rejections(f.events)).toEqual([]);
    const lock = f.runtime.exportSnapshotSections().initialState.activeLocks.find(l => l.commandId === id);
    expect(lock).toBeDefined();
    f.setNow(lock!.resolvesAt);
    await f.runDue();
    expect(f.events.filter(e => e.eventType === "COMBAT_RESOLVED")).toContainEqual(expect.objectContaining({ attackerWon: true }));
    // A captured AFC arrives as FRONTIER: it counts once garrisoned.
    expect(f.tileAt(8, 10)).toMatchObject({ ownerId: "p", ownershipState: "FRONTIER" });
    expect(f.player().manpowerCap).toBe(0);
    await f.submit("SETTLE", { x: 8, y: 10 });
    expect(rejections(f.events)).toEqual([]);
    await f.runDueTimers();
    expect(f.tileAt(8, 10)).toMatchObject({ ownerId: "p", ownershipState: "SETTLED" });
    expect(f.player().manpowerCap).toBeGreaterThan(0);
    expect(f.player().manpower).toBeLessThanOrEqual(before); // the attack's own cost, never the +cap refill
  });
});
