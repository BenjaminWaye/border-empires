import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { DEFAULT_AUTO_SETTLE_PREFS, SCOUT_DRONE_MAX_CHARGES } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { createScoutDroneRuntime } from "./scout-drone-runtime.js";

// Playtest Run 6 (2026-12-07, pt-worldbuilder): a server update mid-flight docked the drone with no result,
// and the charge stayed spent. Flights live only in memory; the charges the one in the air spent now ride on
// the player (scoutFlightSpends) and boot gives back the ones still spent, once.
const land = (x: number, y: number, extra: Partial<DomainTileState> = {}): DomainTileState => ({ x, y, terrain: "LAND", ...extra }) as DomainTileState;

const world = () => {
  const tiles = new Map<string, DomainTileState>();
  for (let x = 0; x < 5; x += 1) tiles.set(`${x},10`, land(x, 10, { ownerId: "me", ...(x === 2 ? { afc: { ownerId: "me", status: "active" } } : {}) } as Partial<DomainTileState>));
  const me = { id: "me", allies: new Set(), techIds: new Set() } as unknown as DomainPlayer;
  return { tiles, me, players: new Map([["me", me]]) };
};

const boot = (w: ReturnType<typeof world>, clock: { now: number }, messages: Array<Record<string, unknown>> = []) =>
  createScoutDroneRuntime({
    now: () => clock.now, worldWidth: 100, worldHeight: 60, tiles: () => w.tiles, players: () => w.players,
    afcTileKeys: () => ["2,10"], reachOwnerAt: () => undefined,
    visibilityCoverage: () => ({ addTemporaryReveal: () => undefined, removeTemporaryReveal: () => undefined }),
    visionTransitionCallbacks: () => ({}), recordPersonalImpact: () => undefined, emitEvent: () => undefined, emitPlayerMessage: (_command, payload) => { messages.push(payload); }
  });

const explore = (runtime: ReturnType<typeof boot>): void =>
  runtime.handleExplore({ commandId: "explore-1", playerId: "me", sessionId: "s", type: "EXPLORE", payloadJson: JSON.stringify({ x: 8, y: 10 }) } as unknown as CommandEnvelope);

const available = (w: ReturnType<typeof world>, now: number): number => SCOUT_DRONE_MAX_CHARGES - (w.me.scoutChargeSpends?.filter((at) => at <= now).length ?? 0);

describe("a drone a restart docks mid-flight", () => {
  it("gets its charge back on the first tick after boot", () => {
    const w = world();
    const clock = { now: 1_000 };
    const before = boot(w, clock);
    explore(before);
    expect(before.flightFor("me")).toBeDefined();
    expect(available(w, clock.now)).toBe(SCOUT_DRONE_MAX_CHARGES - 1);
    expect(w.me.scoutFlightSpends).toEqual([1_000]);

    clock.now += 5_000; // the server restarts mid-flight: a new runtime, no flights in memory
    const after = boot(w, clock);
    after.tick(clock.now);
    expect(available(w, clock.now)).toBe(SCOUT_DRONE_MAX_CHARGES);
    expect(w.me.scoutFlightSpends).toBeUndefined();
    expect(after.gauge().dockedFlightRefunds).toBe(1);
    after.tick(clock.now + 1_000);
    expect(after.gauge().dockedFlightRefunds).toBe(1);
  });

  it("keeps the charge spent for a flight that landed", () => {
    const w = world();
    const clock = { now: 1_000 };
    const runtime = boot(w, clock);
    explore(runtime);
    clock.now = runtime.flightFor("me")!.landsAt;
    runtime.tick(clock.now);
    expect(runtime.flightFor("me")).toBeUndefined();
    expect(w.me.scoutFlightSpends).toBeUndefined();
    boot(w, clock).tick(clock.now);
    expect(available(w, clock.now)).toBe(SCOUT_DRONE_MAX_CHARGES - 1);
  });

  it("is saved with the player in the export and the snapshot", () => {
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      seedTiles: new Map(),
      initialState: {
        tiles: [],
        activeLocks: [],
        players: [{ id: "scout", isAi: false, points: 0, manpower: 100, techIds: [], domainIds: [], allies: [], autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS }, scoutChargeSpends: [900], scoutFlightSpends: [900] }]
      }
    });
    expect(runtime.exportState().players.find((player) => player.id === "scout")?.scoutFlightSpends).toEqual([900]);
    expect(JSON.stringify(runtime.exportSnapshotSections())).toContain('"scoutFlightSpends":[900]');
  });

  it("gives back only charges still spent when a town found mid-flight already paid one", () => {
    const w = world();
    const clock = { now: 1_000 };
    explore(boot(w, clock));
    w.me.scoutChargeSpends = [500]; // an older spend; the town refill gave back the flight's own charge
    clock.now += 5_000;
    boot(w, clock).tick(clock.now);
    expect(w.me.scoutChargeSpends).toEqual([500]);
    expect(w.me.scoutFlightSpends).toBeUndefined();
  });

  it("refunds before an Explore sent ahead of the first tick, and tells the client", () => {
    const w = world();
    const clock = { now: 1_000 };
    explore(boot(w, clock));
    clock.now += 5_000;
    const messages: Array<Record<string, unknown>> = [];
    const after = boot(w, clock, messages);
    explore(after); // the reconnecting player explores before the scout tick runs
    expect(after.gauge().dockedFlightRefunds).toBe(1);
    expect(available(w, clock.now)).toBe(SCOUT_DRONE_MAX_CHARGES - 1); // only the new flight's charge
    expect(w.me.scoutFlightSpends).toEqual([clock.now]);
    const resend = messages[0] as { flight: unknown; charges: { usedAt: number[] } };
    expect(resend.flight).toBeNull();
    expect(resend.charges.usedAt).toEqual([]);
  });

  it("survives a restart through the runtime export and hydration", () => {
    const players = [{ id: "scout", isAi: false, points: 0, manpower: 100, techIds: [], domainIds: [], allies: [], autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS }, scoutChargeSpends: [900], scoutFlightSpends: [900] }];
    const first = new SimulationRuntime({ now: () => 1_000, seedTiles: new Map(), initialState: { tiles: [], activeLocks: [], players } });
    const exported = first.exportState();
    const second = new SimulationRuntime({ now: () => 2_000, seedTiles: new Map(), initialState: { tiles: [], activeLocks: [], players: exported.players } });
    expect(second.exportState().players.find((player) => player.id === "scout")?.scoutFlightSpends).toEqual([900]);
  });
});
