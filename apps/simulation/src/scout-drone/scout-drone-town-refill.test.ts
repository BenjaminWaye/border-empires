import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { SCOUT_DRONE_MAX_CHARGES } from "@border-empires/shared";
import { createScoutChargeLedger } from "./scout-drone-charge-ledger.js";
import { createScoutTownRefill, createScoutTownRefillCounters, renderScoutTownRefillPrometheusLines } from "./scout-drone-town-refill.js";

// Owner decision 2026-11-30: a town seen for the first time this season gives back one drone charge.
const NOW = 10_000;
const town = { type: "SETTLEMENT", populationTier: "SETTLEMENT" } as unknown as DomainTileState["town"];

const setup = (options: { spends?: number[]; isAi?: boolean; landing?: boolean; subscribed?: boolean; extraTiles?: DomainTileState[] } = {}) => {
  const player = { id: "p1", isAi: options.isAi ?? false, ...(options.spends ? { scoutChargeSpends: [...options.spends] } : {}) } as unknown as DomainPlayer;
  const players = new Map([["p1", player]]);
  const tiles = new Map<string, DomainTileState>([
    ["5,5", { x: 5, y: 5, terrain: "LAND", town }],
    ["6,5", { x: 6, y: 5, terrain: "LAND" }],
    ...(options.extraTiles ?? []).map((tile): [string, DomainTileState] => [`${tile.x},${tile.y}`, tile])
  ]);
  const charges = createScoutChargeLedger(() => players);
  const counters = createScoutTownRefillCounters();
  const messages: Array<{ commandId: string; payload: Record<string, unknown> }> = [];
  const refill = createScoutTownRefill({
    now: () => NOW,
    tiles: () => tiles,
    players: () => players,
    charges,
    counters,
    emitPlayerMessage: (command, payload) => messages.push({ commandId: command.commandId, payload }),
    isPlayerSubscribed: () => options.subscribed ?? true,
    isLanding: () => options.landing ?? false
  });
  refill.arm();
  return { refill, charges, counters, messages, player };
};

describe("scout drone charge refill on a found town", () => {
  it("gives back one charge for a town's first sighting and tells the player", () => {
    const { refill, charges, counters, messages } = setup({ spends: [1_000, 2_000, 3_000] });
    refill.onTileSighted("p1", "5,5", true);
    expect(charges.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES - 2);
    expect(counters.snapshot().granted).toBe(1);
    expect(messages).toHaveLength(1);
    // The most recent spend comes back, so the next-refill clock stays on the oldest one.
    expect(messages[0]!.payload).toMatchObject({ type: "SCOUT_CHARGE_GRANTED", reason: "TOWN_FOUND", x: 5, y: 5, charges: { usedAt: [1_000, 2_000] } });
    expect(messages[0]!.commandId).toBe("scout-town-refill:p1:5,5");
  });

  it("pays nothing for a town already explored (re-reveal, restart) and counts it", () => {
    const { refill, charges, counters, messages } = setup({ spends: [1_000] });
    refill.onTileSighted("p1", "5,5", false);
    expect(charges.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES - 1);
    expect(counters.snapshot()).toMatchObject({ granted: 0, already_paid: 1 });
    expect(messages).toEqual([]);
  });

  it("caps at the maximum: a full drone gets nothing and it is counted", () => {
    const { refill, charges, counters, messages } = setup();
    refill.onTileSighted("p1", "5,5", true);
    expect(charges.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES);
    expect(counters.snapshot()).toMatchObject({ granted: 0, capped: 1 });
    expect(messages).toEqual([]);
  });

  it("pays nothing for towns in sight while the House is landing", () => {
    const { refill, charges, counters } = setup({ spends: [1_000], landing: true });
    refill.onTileSighted("p1", "5,5", true);
    expect(charges.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES - 1);
    expect(counters.snapshot()).toMatchObject({ granted: 0, landing: 1 });
  });

  it("pays nothing before the runtime is armed (boot rebuilds coverage before the saved memory loads)", () => {
    const { charges } = setup({ spends: [1_000] });
    const players = new Map([["p1", { id: "p1", isAi: false, scoutChargeSpends: [1_000] } as unknown as DomainPlayer]]);
    const ledger = createScoutChargeLedger(() => players);
    const unarmed = createScoutTownRefill({ now: () => NOW, tiles: () => new Map([["5,5", { x: 5, y: 5, terrain: "LAND", town } as DomainTileState]]), players: () => players, charges: ledger, counters: createScoutTownRefillCounters(), emitPlayerMessage: () => undefined });
    unarmed.onTileSighted("p1", "5,5", true);
    expect(ledger.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES - 1);
    expect(charges.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES - 1);
  });

  // Review of PR #3168: the drone now flies over rival land, so a town another House holds must not pay,
  // or one flight over a big House would land with more charges than it left with.
  it("pays nothing for a town another House holds, but still pays for an Insurgent town", () => {
    const extraTiles: DomainTileState[] = [
      { x: 7, y: 5, terrain: "LAND", town, ownerId: "rival" } as DomainTileState,
      { x: 8, y: 5, terrain: "LAND", town, ownerId: "barbarian-1" } as DomainTileState
    ];
    const { refill, charges, counters } = setup({ spends: [1_000, 2_000, 3_000], extraTiles });
    const before = charges.available("p1", NOW);
    refill.onTileSighted("p1", "7,5", true);
    expect(charges.available("p1", NOW)).toBe(before);
    expect(counters.snapshot()).toMatchObject({ house_town: 1, granted: 0 });
    refill.onTileSighted("p1", "8,5", true);
    expect(charges.available("p1", NOW)).toBe(before + 1);
    expect(counters.snapshot().granted).toBe(1);
  });

  it("excludes AI Houses (they never fly scout drones) and ignores tiles with no town", () => {
    const ai = setup({ spends: [1_000], isAi: true });
    ai.refill.onTileSighted("p1", "5,5", true);
    expect(ai.charges.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES - 1);
    const human = setup({ spends: [1_000] });
    human.refill.onTileSighted("p1", "6,5", true);
    expect(human.charges.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES - 1);
    expect({ ...ai.counters.snapshot(), ...human.counters.snapshot() }).toEqual({ granted: 0, capped: 0, already_paid: 0, landing: 0, house_town: 0 });
  });

  it("still grants to an offline player, without a message (the charges ride on the next SCOUT_DRONE)", () => {
    const { refill, charges, messages } = setup({ spends: [1_000], subscribed: false });
    refill.onTileSighted("p1", "5,5", true);
    expect(charges.available("p1", NOW)).toBe(SCOUT_DRONE_MAX_CHARGES);
    expect(messages).toEqual([]);
  });

  it("renders every outcome as a Prometheus counter", () => {
    const counters = createScoutTownRefillCounters();
    counters.increment("granted");
    expect(renderScoutTownRefillPrometheusLines(counters)).toEqual([
      "# TYPE sim_scout_town_refill_total counter",
      'sim_scout_town_refill_total{outcome="granted"} 1',
      'sim_scout_town_refill_total{outcome="capped"} 0',
      'sim_scout_town_refill_total{outcome="already_paid"} 0',
      'sim_scout_town_refill_total{outcome="landing"} 0',
      'sim_scout_town_refill_total{outcome="house_town"} 0'
    ]);
  });
});
