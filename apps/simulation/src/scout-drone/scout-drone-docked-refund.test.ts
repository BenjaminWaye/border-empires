import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { DEFAULT_AUTO_SETTLE_PREFS, SCOUT_DRONE_MAX_CHARGES } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { createScoutDroneRuntime } from "./scout-drone-runtime.js";

// Playtest Run 6 (2026-12-07, pt-worldbuilder): a server update mid-flight docked the drone with no result,
// and the charge stayed spent. Flights live only in memory; the charges the one in the air spent now ride on
// the player (scoutFlightCharges) and the first tick after boot gives them back.
const land = (x: number, y: number, extra: Partial<DomainTileState> = {}): DomainTileState => ({ x, y, terrain: "LAND", ...extra }) as DomainTileState;

const world = () => {
  const tiles = new Map<string, DomainTileState>();
  for (let x = 0; x < 5; x += 1) tiles.set(`${x},10`, land(x, 10, { ownerId: "me", ...(x === 2 ? { afc: { ownerId: "me", status: "active" } } : {}) } as Partial<DomainTileState>));
  const me = { id: "me", allies: new Set(), techIds: new Set() } as unknown as DomainPlayer;
  return { tiles, me, players: new Map([["me", me]]) };
};

const boot = (w: ReturnType<typeof world>, clock: { now: number }) =>
  createScoutDroneRuntime({
    now: () => clock.now, worldWidth: 100, worldHeight: 60, tiles: () => w.tiles, players: () => w.players,
    afcTileKeys: () => ["2,10"], reachOwnerAt: () => undefined,
    visibilityCoverage: () => ({ addTemporaryReveal: () => undefined, removeTemporaryReveal: () => undefined }),
    visionTransitionCallbacks: () => ({}), recordPersonalImpact: () => undefined, emitEvent: () => undefined, emitPlayerMessage: () => undefined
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
    expect(w.me.scoutFlightCharges).toBe(1);

    clock.now += 5_000; // the server restarts mid-flight: a new runtime, no flights in memory
    const after = boot(w, clock);
    after.tick(clock.now);
    expect(available(w, clock.now)).toBe(SCOUT_DRONE_MAX_CHARGES);
    expect(w.me.scoutFlightCharges).toBeUndefined();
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
    expect(w.me.scoutFlightCharges).toBeUndefined();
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
        players: [{ id: "scout", isAi: false, points: 0, manpower: 100, techIds: [], domainIds: [], allies: [], autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS }, scoutChargeSpends: [900], scoutFlightCharges: 1 }]
      }
    });
    expect(runtime.exportState().players.find((player) => player.id === "scout")?.scoutFlightCharges).toBe(1);
    expect(JSON.stringify(runtime.exportSnapshotSections())).toContain('"scoutFlightCharges":1');
  });
});
