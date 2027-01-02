import { describe, expect, it } from "vitest";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { REGIMENT_AFC_CAPACITY, REGIMENT_MARCH_MS_PER_TILE, REGIMENT_SIZE, REGIMENT_TRAIN_MS, musterFlagCap, type PopulationTier } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { createRegimentsRuntime, type RegimentsRuntimeDeps } from "./regiments-runtime.js";

const MANPOWER_CAP = 1_000;

const townTile = (x: number, y: number, ownerId: string, tier: PopulationTier): DomainTileState => ({
  x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", town: { type: "MARKET", populationTier: tier }
});

const flagTile = (x: number, y: number, ownerId: string, amount: number): DomainTileState => ({
  x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", muster: { ownerId, amount, mode: "HOLD", setAt: 0, updatedAt: 0 }
});

const afcTile = (x: number, y: number, ownerId: string, status: "active" | "inactive" = "active"): DomainTileState => ({
  x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", afc: { ownerId, status }
});

const fortTile = (x: number, y: number, ownerId: string): DomainTileState => ({
  x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", fort: { ownerId, status: "active", variant: "FORT" }
});

const setup = (options: { enabled?: boolean; manpower?: number; tier?: PopulationTier } = {}) => {
  let now = 1_000_000;
  const player: DomainPlayer = { id: "p1", isAi: false, points: 0, manpower: options.manpower ?? 500 } as DomainPlayer;
  const players = new Map<string, DomainPlayer>([["p1", player]]);
  const tiles = new Map<string, DomainTileState>();
  tiles.set(simulationTileKey(10, 10), townTile(10, 10, "p1", options.tier ?? "CITY"));
  tiles.set(simulationTileKey(15, 12), flagTile(15, 12, "p1", 40));
  const events: SimulationEvent[] = [];
  const pushes: Record<string, unknown>[] = [];
  const reinforced: string[] = [];
  const deps: RegimentsRuntimeDeps = {
    enabled: options.enabled ?? true,
    players: () => players,
    tiles: () => tiles,
    now: () => now,
    applyManpowerRegen: () => undefined,
    playerManpowerCap: () => MANPOWER_CAP,
    replaceTileState: (key, tile) => void tiles.set(key, tile),
    tileDeltaFromState: (tile) => ({ x: tile.x, y: tile.y }) as ReturnType<RegimentsRuntimeDeps["tileDeltaFromState"]>,
    emitEvent: (event) => void events.push(event),
    emitPlayerMessage: (_command, payload) => void pushes.push(payload),
    emitPlayerStateUpdate: () => undefined,
    isPlayerSubscribed: () => true,
    afterFlagReinforced: (playerId) => void reinforced.push(playerId),
    flagAttacking: () => false,
    isInReach: () => false,
    defendingRegiments: () => new Set(),
    flagTileKeys: (playerId) => [...tiles.entries()].flatMap(([key, tile]) => (tile.muster?.ownerId === playerId ? [key] : [])),
    territoryTileKeys: (playerId) => [...tiles.entries()].flatMap(([key, tile]) => (tile.ownerId === playerId ? [key] : [])),
    afcTileKeys: () => []
  };
  const runtime = createRegimentsRuntime(deps);
  let seq = 0;
  const command = (type: string, payload: Record<string, unknown>): CommandEnvelope =>
    ({ commandId: `c${++seq}`, sessionId: "s", playerId: "p1", clientSeq: seq, issuedAt: now, type, payloadJson: JSON.stringify(payload) }) as CommandEnvelope;
  const lastEvent = () => events[events.length - 1];
  return { player, tiles, events, pushes, reinforced, runtime, command, lastEvent, advance: (ms: number) => { now += ms; return now; } };
};

describe("regiments runtime", () => {
  it("rejects training while the feature is off", () => {
    const t = setup({ enabled: false });
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENTS_DISABLED" });
    expect(t.player.manpower).toBe(500);
  });

  it("trains a regiment at a town: spends manpower and becomes ready after the training time", () => {
    const t = setup();
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    expect(t.player.manpower).toBe(500 - REGIMENT_SIZE);
    expect(t.player.regiments).toHaveLength(1);
    expect(t.player.regiments?.[0]).toMatchObject({ status: "TRAINING", homeX: 10, homeY: 10, size: REGIMENT_SIZE });
    expect(t.pushes.at(-1)).toMatchObject({ type: "REGIMENTS", enabled: true });

    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS - 1));
    expect(t.player.regiments?.[0]?.status).toBe("TRAINING");
    t.runtime.tick(t.advance(1));
    expect(t.player.regiments?.[0]?.status).toBe("STATIONED");
    expect(t.player.regiments?.[0]?.readyAt).toBeUndefined();
  });

  it("refuses a Settlement, a full town and too little manpower", () => {
    const settlement = setup({ tier: "SETTLEMENT" });
    settlement.runtime.handleTrainCommand(settlement.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(settlement.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENT_INVALID" });

    const full = setup({ tier: "TOWN" });
    full.runtime.handleTrainCommand(full.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    full.runtime.tick(full.advance(REGIMENT_TRAIN_MS));
    full.runtime.handleTrainCommand(full.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(full.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENT_INVALID" });

    const poor = setup({ manpower: REGIMENT_SIZE - 1 });
    poor.runtime.handleTrainCommand(poor.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(poor.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "INSUFFICIENT_MANPOWER" });
    expect(poor.player.regiments).toBeUndefined();
  });

  it("marches a stationed regiment to a flag and adds its manpower there, raising the flag's cap to hold it", () => {
    const t = setup();
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    const id = t.player.regiments![0]!.id;
    t.runtime.handleSendCommand(t.command("SEND_REGIMENT", { regimentId: id, x: 15, y: 12 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENT_INVALID" });

    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    t.runtime.handleSendCommand(t.command("SEND_REGIMENT", { regimentId: id, x: 15, y: 12 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    const marching = t.player.regiments![0]!;
    // Chebyshev distance from (10,10) to (15,12) is 5 tiles.
    expect(marching.status).toBe("MARCHING");
    expect(marching.arrivesAt! - marching.departedAt!).toBe(5 * REGIMENT_MARCH_MS_PER_TILE);

    t.runtime.tick(t.advance(5 * REGIMENT_MARCH_MS_PER_TILE - 1));
    expect(t.tiles.get(simulationTileKey(15, 12))?.muster?.amount).toBe(40);
    t.runtime.tick(t.advance(1));
    const muster = t.tiles.get(simulationTileKey(15, 12))?.muster;
    expect(muster?.amount).toBe(40 + REGIMENT_SIZE);
    expect(musterFlagCap(MANPOWER_CAP, muster?.capLevel)).toBeGreaterThanOrEqual(40 + REGIMENT_SIZE);
    expect(t.player.regiments).toBeUndefined();
    expect(t.reinforced).toEqual(["p1"]);
    expect(t.events.some((e) => e.eventType === "TILE_DELTA_BATCH")).toBe(true);
  });

  it("refuses to send to a tile without one of the House's flags", () => {
    const t = setup();
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    t.tiles.set(simulationTileKey(20, 20), flagTile(20, 20, "p2", 10));
    t.runtime.handleSendCommand(t.command("SEND_REGIMENT", { regimentId: t.player.regiments![0]!.id, x: 20, y: 20 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENT_INVALID" });
    expect(t.player.regiments![0]!.status).toBe("STATIONED");
  });

  it("returns home when the flag is gone on arrival", () => {
    const t = setup();
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    t.runtime.handleSendCommand(t.command("SEND_REGIMENT", { regimentId: t.player.regiments![0]!.id, x: 15, y: 12 }));
    const { muster: _gone, ...noFlag } = t.tiles.get(simulationTileKey(15, 12))!;
    t.tiles.set(simulationTileKey(15, 12), noFlag);
    t.runtime.tick(t.advance(5 * REGIMENT_MARCH_MS_PER_TILE));
    expect(t.player.regiments).toHaveLength(1);
    expect(t.player.regiments![0]).toMatchObject({ status: "STATIONED", homeX: 10, homeY: 10 });
    expect(t.player.regiments![0]!.arrivesAt).toBeUndefined();
  });

  it("loses regiments waiting in a captured town but not one already marching", () => {
    const t = setup();
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    const [first, second] = t.player.regiments!;
    t.runtime.handleSendCommand(t.command("SEND_REGIMENT", { regimentId: first!.id, x: 15, y: 12 }));
    t.tiles.set(simulationTileKey(10, 10), townTile(10, 10, "p2", "CITY"));
    t.runtime.tick(t.advance(1_000));
    expect(t.player.regiments?.map((r) => r.id)).toEqual([first!.id]);
    expect(t.player.regiments?.some((r) => r.id === second!.id)).toBe(false);
    // The marching one still reinforces its flag.
    t.runtime.tick(t.advance(5 * REGIMENT_MARCH_MS_PER_TILE));
    expect(t.tiles.get(simulationTileKey(15, 12))?.muster?.amount).toBe(40 + REGIMENT_SIZE);
    expect(t.player.regiments).toBeUndefined();
  });

  // Owner 2026-12-27: a regiment that was away when its home fell walks to another town with room.
  it("walks a regiment coming back from a flag to another town when its home fell, and loses it only with none free", () => {
    const comeHome = (withTown: boolean) => {
      const t = setup();
      t.tiles.set(simulationTileKey(10, 10), townTile(10, 10, "p2", "CITY"));
      if (withTown) t.tiles.set(simulationTileKey(10, 20), townTile(10, 20, "p1", "TOWN"));
      t.player.regiments = [{ id: "r1", homeX: 10, homeY: 10, size: 70, status: "MARCHING", targetX: 10, targetY: 10, departedAt: 0, arrivesAt: 1_000_000, returning: true, fromX: 15, fromY: 12 }];
      t.runtime.tick(t.advance(1_000));
      return t;
    };
    const t = comeHome(true);
    expect(t.player.regiments).toEqual([expect.objectContaining({ id: "r1", size: 70, status: "MARCHING", homeX: 10, homeY: 20, targetY: 20, returning: true })]);
    t.runtime.tick(t.advance(10 * REGIMENT_MARCH_MS_PER_TILE));
    expect(t.player.regiments).toEqual([expect.objectContaining({ id: "r1", status: "STATIONED", homeY: 20 })]);
    expect(comeHome(false).player.regiments).toBeUndefined();
  });

  it("sends no REGIMENTS push while the feature is off", () => {
    const t = setup({ enabled: false });
    t.runtime.sendTo("p1");
    t.runtime.tick(t.advance(1_000));
    expect(t.pushes).toHaveLength(0);
  });

  it("an AFC holds REGIMENT_AFC_CAPACITY regiments, training one at a time", () => {
    const t = setup({ manpower: 5_000 });
    t.tiles.set(simulationTileKey(20, 20), afcTile(20, 20, "p1"));
    for (let i = 0; i < REGIMENT_AFC_CAPACITY; i += 1) {
      t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 20, y: 20 }));
      expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_RESOLVED" });
      t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    }
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 20, y: 20 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENT_INVALID", message: `This AFC holds ${REGIMENT_AFC_CAPACITY} regiments at most` });
    expect(t.player.regiments?.filter((r) => r.homeX === 20 && r.status === "STATIONED")).toHaveLength(REGIMENT_AFC_CAPACITY);
  });

  it("an inactive AFC keeps its regiments but can't train more", () => {
    const t = setup();
    t.tiles.set(simulationTileKey(20, 20), afcTile(20, 20, "p1"));
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 20, y: 20 }));
    t.tiles.set(simulationTileKey(20, 20), afcTile(20, 20, "p1", "inactive"));
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    expect(t.player.regiments?.[0]).toMatchObject({ status: "STATIONED", homeX: 20 });
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 20, y: 20 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", message: "This AFC is inactive" });
  });

  it("regiments at a captured AFC are lost with it", () => {
    const t = setup();
    t.tiles.set(simulationTileKey(20, 20), afcTile(20, 20, "p1"));
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 20, y: 20 }));
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    t.tiles.set(simulationTileKey(20, 20), afcTile(20, 20, "p2"));
    t.runtime.tick(t.advance(1_000));
    expect(t.player.regiments).toBeUndefined();
  });

  it("queues training: a second order at the same town starts when the first is ready", () => {
    const t = setup();
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    expect(t.player.manpower).toBe(500 - 2 * REGIMENT_SIZE);
    const [first, second] = t.player.regiments ?? [];
    expect((second?.readyAt ?? 0) - (first?.readyAt ?? 0)).toBe(REGIMENT_TRAIN_MS);
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    expect(t.player.regiments?.map((r) => r.status)).toEqual(["STATIONED", "TRAINING"]);
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    expect(t.player.regiments?.map((r) => r.status)).toEqual(["STATIONED", "STATIONED"]);
    // A City holds 2: a third order is refused even while both are queued or waiting.
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENT_INVALID" });
  });

  it("a battle costs the defending regiments their losses, refills a fallen one at home and reports it", () => {
    const t = setup();
    t.player.regiments = [
      { id: "r1", homeX: 10, homeY: 10, size: 100, status: "STATIONED" },
      { id: "r2", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }
    ];
    t.runtime.applyBattle({
      attackerId: "p2", defenderId: "p1", x: 11, y: 10, at: 5, attackerWon: true,
      battle: { attackerWon: true, winChance: 0.6, rounds: 4, attackerStart: 400, attackerLoss: 120, defenderStart: 236, militia: 36, regimentLosses: { r1: 40, r2: 100 }, regimentIds: ["r1", "r2"], militiaLoss: 36 }
    });
    // Owner 2026-12-28 ("set and leave"): the fallen one stays, empty, and refills from the pool at the training rate.
    expect(t.player.regiments).toEqual([{ id: "r1", homeX: 10, homeY: 10, size: 60, status: "STATIONED" }, { id: "r2", homeX: 10, homeY: 10, size: 0, status: "STATIONED" }]);
    t.runtime.handleSendCommand(t.command("SEND_REGIMENT", { regimentId: "r2", x: 15, y: 12 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", message: "That regiment is still refilling" });
    const payload = t.pushes.at(-1) as { battles?: Array<Record<string, unknown>> };
    expect(payload.battles?.[0]).toMatchObject({ side: "DEFENDER", foeId: "p2", won: false, x: 11, y: 10, defenderLoss: 176, regimentsLost: 1, refilling: 1, attackerLoss: 120, rounds: 4 });
  });

  // Review 2026-12-25: a town could train past its capacity by sending each regiment to a flag, then Disband
  // brought them all home (8 regiments in a Town that holds 1, all defending it).
  it("counts a home's regiments on flags against its capacity", () => {
    const t = setup({ tier: "TOWN" });
    const flag = t.tiles.get(simulationTileKey(15, 12))!;
    t.tiles.set(simulationTileKey(15, 12), { ...flag, muster: { ...flag.muster!, amount: 100, regiments: [{ id: "away", homeX: 10, homeY: 10, size: 100 }] } });
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENT_INVALID", message: "This town holds 1 regiment at most; 1 of them is on flags" });
  });

  // Review 2026-12-25: the battle is rolled at launch, so a defender could send a defending regiment to a flag
  // before it resolved and dodge its losses.
  it("a battle's losses still reach a defending regiment that joined a flag meanwhile", () => {
    const t = setup();
    const flag = t.tiles.get(simulationTileKey(15, 12))!;
    t.tiles.set(simulationTileKey(15, 12), { ...flag, muster: { ...flag.muster!, amount: 140, regiments: [{ id: "r1", homeX: 10, homeY: 10, size: 100 }] } });
    t.runtime.applyBattle({
      attackerId: "p2", defenderId: "p1", x: 11, y: 10, at: 5, attackerWon: false,
      battle: { attackerWon: false, winChance: 0.4, rounds: 4, attackerStart: 400, attackerLoss: 120, defenderStart: 136, militia: 36, regimentLosses: { r1: 30 }, regimentIds: ["r1"], militiaLoss: 10 }
    });
    expect(t.tiles.get(simulationTileKey(15, 12))?.muster).toMatchObject({ amount: 110, regiments: [{ id: "r1", size: 70 }] });
  });

  // Owner 2026-12-26: "a regiment trained from a flag could march sounds good".
  it("marches a regiment trained from a flag to it once trained, or waits at home if the flag is gone", () => {
    const t = setup();
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10, flagX: 15, flagY: 12 }));
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10, flagX: 15, flagY: 12 }));
    expect(t.player.regiments?.[0]).toMatchObject({ status: "TRAINING", forFlagX: 15, forFlagY: 12 });
    const readyAt = t.player.regiments![0]!.readyAt!;
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    expect(t.player.regiments?.[0]).toMatchObject({ status: "MARCHING", targetX: 15, targetY: 12, departedAt: readyAt, arrivesAt: readyAt + 5 * REGIMENT_MARCH_MS_PER_TILE });
    expect(t.player.regiments?.[0]?.forFlagX).toBeUndefined();
    // The flag comes down before the second is trained: it waits at home.
    t.tiles.delete(simulationTileKey(15, 12));
    t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
    expect(t.player.regiments?.[1]).toMatchObject({ status: "STATIONED" });
  });

  it("a flag's Train Regiment at a full town trains at the nearest home with room instead (two quick taps)", () => {
    const t = setup({ tier: "TOWN" });
    t.tiles.set(simulationTileKey(20, 12), afcTile(20, 12, "p1"));
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10, flagX: 15, flagY: 12 }));
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10, flagX: 15, flagY: 12 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    expect(t.player.regiments?.map((r) => [r.homeX, r.homeY, r.forFlagX])).toEqual([[10, 10, 15], [20, 12, 15]]);
    // Without a flag the full town is still refused.
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 10, y: 10 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENT_INVALID" });
  });

  // Playtest 2026-12-27: two regiments ordered from a flag trained in a ruined fort just retaken, and fell with it.
  it("trains nothing in a fort on frontier land: a flag's order goes to a safer home, a direct one is refused", () => {
    const t = setup();
    t.tiles.set(simulationTileKey(14, 11), { ...fortTile(14, 11, "p1"), ownershipState: "FRONTIER" });
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 14, y: 11, flagX: 15, flagY: 12 }));
    expect(t.player.regiments).toMatchObject([{ homeX: 10, homeY: 10, forFlagX: 15 }]);
    t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 14, y: 11 }));
    expect(t.lastEvent()).toMatchObject({ eventType: "COMMAND_REJECTED", message: "Garrison the fort's land first" });
  });

  describe("a fort the House removed itself (owner 2026-12-27)", () => {
    const trainedAtFort = (tier?: PopulationTier) => {
      const t = setup(tier ? { tier } : {});
      t.tiles.set(simulationTileKey(14, 10), fortTile(14, 10, "p1"));
      t.runtime.handleTrainCommand(t.command("TRAIN_REGIMENT", { x: 14, y: 10 }));
      t.runtime.tick(t.advance(REGIMENT_TRAIN_MS));
      expect(t.player.regiments?.[0]).toMatchObject({ status: "STATIONED", homeX: 14 });
      return t;
    };

    it("sends its regiments on foot to the nearest town with room", () => {
      const t = trainedAtFort();
      const { fort: _fort, ...bare } = t.tiles.get(simulationTileKey(14, 10))!;
      t.tiles.set(simulationTileKey(14, 10), bare);
      t.runtime.tick(t.advance(1_000));
      const regiment = t.player.regiments?.[0];
      expect(regiment).toMatchObject({ status: "MARCHING", homeX: 10, homeY: 10, targetX: 10, targetY: 10, returning: true, fromX: 14, fromY: 10 });
      expect(regiment!.arrivesAt! - regiment!.departedAt!).toBe(4 * REGIMENT_MARCH_MS_PER_TILE);
      t.runtime.tick(t.advance(4 * REGIMENT_MARCH_MS_PER_TILE));
      expect(t.player.regiments?.[0]).toMatchObject({ status: "STATIONED", homeX: 10, homeY: 10 });
    });

    it("loses them when no town has room", () => {
      const t = trainedAtFort("SETTLEMENT");
      const { fort: _fort, ...bare } = t.tiles.get(simulationTileKey(14, 10))!;
      t.tiles.set(simulationTileKey(14, 10), bare);
      t.runtime.tick(t.advance(1_000));
      expect(t.player.regiments).toBeUndefined();
    });

    it("a captured fort still loses them", () => {
      const t = trainedAtFort();
      t.tiles.set(simulationTileKey(14, 10), fortTile(14, 10, "p2"));
      t.runtime.tick(t.advance(1_000));
      expect(t.player.regiments).toBeUndefined();
    });
  });
});
