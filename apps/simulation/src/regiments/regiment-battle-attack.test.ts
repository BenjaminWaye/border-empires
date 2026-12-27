import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { REGIMENT_BATTLE_LUCK_WIDTH } from "@border-empires/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The regiments switch is read when used; set it only while this file runs, so it can't leak into other files
// that share the test worker.
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());

const { buildLockedCombatResolution } = await import("../runtime-combat-support.js");
const { CombatLockIndex } = await import("../combat-lock-index/combat-lock-index.js");
const { regimentBattleForAttack } = await import("./regiment-battle-attack.js");
const { targetRegimentDefendersFor } = await import("../afc-specializations/afc-player-combat-facts.js");
type Ctx = Parameters<typeof buildLockedCombatResolution>[0];

// Owner 2026-12-23, option C: an attack on garrisoned land near the defender's town or AFC is a battle between
// regiments (the town's militia plus regiments waiting in range); bare land away from them keeps today's roll.
const ATTACKER = "player-attacker";
const DEFENDER = "player-defender";

const land = (x: number, y: number, extra: Partial<DomainTileState> = {}): DomainTileState =>
  ({ x, y, terrain: "LAND", ownerId: DEFENDER, ownershipState: "SETTLED", ...extra }) as DomainTileState;

const world = (withTown: boolean): Map<string, DomainTileState> => {
  const tiles = new Map<string, DomainTileState>();
  for (let x = 0; x <= 12; x += 1) tiles.set(`${x},5`, land(x, 5));
  tiles.set("4,5", { x: 4, y: 5, terrain: "LAND", ownerId: ATTACKER, ownershipState: "SETTLED" } as DomainTileState);
  if (withTown) tiles.set("7,5", land(7, 5, { town: { type: "MARKET", populationTier: "CITY" } } as Partial<DomainTileState>));
  return tiles;
};

const defenderWith = (regiments: DomainPlayer["regiments"]) =>
  ({ id: DEFENDER, isAi: false, points: 0, manpower: 100, techIds: new Set(), allies: new Set(), ...(regiments ? { regiments } : {}) }) as unknown as DomainPlayer;

const context = (tiles: Map<string, DomainTileState>, defender: DomainPlayer): Ctx => ({
  now: () => 0,
  players: new Map([
    [ATTACKER, { id: ATTACKER, isAi: false, points: 0, manpower: 100, techIds: new Set(), allies: new Set() } as unknown as DomainPlayer],
    [DEFENDER, defender]
  ]) as Ctx["players"],
  tiles,
  musterTilesByOwner: new Map(),
  musterReservedByKey: new Map(),
  locksByTile: new CombatLockIndex(),
  locksByCommandId: new Map(),
  planetaryDefenseCampCount: () => 0,
  summaryForPlayer: () => ({ settledTileCount: 1, territoryTileKeys: new Set() }) as ReturnType<Ctx["summaryForPlayer"]>,
  replaceTileState: () => {},
  tileDeltaFromState: (tile) => ({ x: tile.x, y: tile.y }),
  tileDeltaRevealOnly: (tile) => ({ x: tile.x, y: tile.y }),
  emitEvent: () => {},
  emitPlayerStateUpdate: () => {},
  isStructureDormant: () => false,
  manpowerLossByTileKey: new Map(),
  ownedStructureCountForPlayer: () => 0
});

const attack = (ctx: Ctx, commit: number) =>
  buildLockedCombatResolution(ctx, {
    actionType: "ATTACK", commandId: "attack", playerId: ATTACKER, manpowerCost: commit,
    originKey: "4,5", originX: 4, originY: 5, targetX: 5, targetY: 5, targetKey: "5,5"
  });

describe("attacks near a town are battles between regiments", () => {
  it("fights a battle near the defender's town, with its militia and the regiments waiting there", () => {
    const defender = defenderWith([
      { id: "r1", homeX: 7, homeY: 5, size: 100, status: "STATIONED" },
      { id: "far", homeX: 12, homeY: 5, size: 100, status: "STATIONED" },
      { id: "busy", homeX: 7, homeY: 5, size: 100, status: "MARCHING", targetX: 1, targetY: 1 }
    ]);
    const resolution = attack(context(world(true), defender), 300);
    const battle = resolution?.regimentBattle;
    expect(battle).toBeDefined();
    expect(battle?.militia).toBeGreaterThan(0);
    expect(battle?.regimentIds).toEqual(["r1"]);
    expect(resolution?.result.attackerWon).toBe(battle?.attackerWon);
    // The attacker pays only its casualties, never more than it brought.
    expect(resolution?.result.manpowerDelta).toBe(-(battle?.attackerLoss ?? 0));
    expect(battle?.attackerLoss ?? 0).toBeLessThanOrEqual(300);
  });

  // Playtest 2026-12-26: "battle reports don't say why I lost".
  it("records why a battle went its way: the odds, the edge, each side's luck and how it ended", () => {
    const resolution = attack(context(world(true), defenderWith([{ id: "r1", homeX: 7, homeY: 5, size: 100, status: "STATIONED" }])), 300);
    const why = resolution?.regimentBattle?.why;
    expect(why?.winChance).toBeGreaterThanOrEqual(0);
    expect(why?.edge).toBeGreaterThan(0);
    for (const luck of [why?.attackerLuck, why?.defenderLuck]) {
      expect(luck).toBeGreaterThanOrEqual(1 - REGIMENT_BATTLE_LUCK_WIDTH / 2);
      expect(luck).toBeLessThanOrEqual(1 + REGIMENT_BATTLE_LUCK_WIDTH / 2);
    }
    expect(["BROKE", "GAVE_UP"]).toContain(why?.ended);
  });

  // The attack preview's battle odds (gateway attack-preview-regiment-battle.ts) need the regiments that defend the tile.
  it("tells the attack preview which regiments would defend the tile, and nothing where no battle is fought", () => {
    const defender = defenderWith([{ id: "r1", homeX: 7, homeY: 5, size: 64, status: "STATIONED" }]);
    expect(targetRegimentDefendersFor({ tiles: world(true) }, defender, world(true).get("5,5"), { x: 5, y: 5 })).toEqual({ targetRegimentDefenders: [64] });
    expect(targetRegimentDefendersFor({ tiles: world(false) }, defender, world(false).get("5,5"), { x: 5, y: 5 })).toEqual({});
  });

  // Owner 2026-12-27: forts hold regiments. A fort guards the land around it only while one waits on it.
  it("fights a battle near a fort with a regiment on it, and keeps the roll near a fort with none", () => {
    const tiles = world(false);
    tiles.set("7,5", land(7, 5, { fort: { ownerId: DEFENDER, status: "active", variant: "FORT" } } as Partial<DomainTileState>));
    const empty = attack(context(tiles, defenderWith(undefined)), 300);
    expect(empty?.regimentBattle).toBeUndefined();
    const held = attack(context(tiles, defenderWith([{ id: "f1", homeX: 7, homeY: 5, size: 100, status: "STATIONED" }])), 300);
    expect(held?.regimentBattle?.regimentIds).toEqual(["f1"]);
  });

  // Owner 2026-12-27: a fort's strength counted twice, in its walls and in a bigger militia, so none could be taken.
  it("raises the same militia behind a Thunder Bastion as in an open town", () => {
    const tiles = world(true);
    const open = attack(context(tiles, defenderWith(undefined)), 1_000)?.regimentBattle;
    tiles.set("5,5", land(5, 5, { fort: { ownerId: DEFENDER, status: "active", variant: "THUNDER_BASTION" } } as Partial<DomainTileState>));
    const walled = attack(context(tiles, defenderWith(undefined)), 1_000)?.regimentBattle;
    expect(open?.militia).toBe(40);
    expect(walled?.militia).toBe(40);
  });

  // Owner 2026-12-27: siege engines break walls, not regiments; every fort has the same wall.
  it("fights at a fort's x2 wall whatever its tier, and a Dread Tower only breaks that wall", () => {
    const edgeAt = (variant?: string, dread = false) => {
      const tiles = world(true);
      if (variant) tiles.set("5,5", land(5, 5, { fort: { ownerId: DEFENDER, status: "active", variant } } as Partial<DomainTileState>));
      if (dread) tiles.set("4,5", { ...tiles.get("4,5")!, siegeBattery: { ownerId: ATTACKER, status: "active", variant: "DREAD_TOWER" } } as DomainTileState);
      const ctx = context(tiles, defenderWith(undefined));
      const summary = { settledTileCount: 1, territoryTileKeys: new Set(["4,5"]) } as ReturnType<Ctx["summaryForPlayer"]>;
      return attack({ ...ctx, summaryForPlayer: () => summary }, 1_000)!.regimentBattle!.why.edge;
    };
    expect(edgeAt("FORT")).toBeCloseTo(edgeAt() / 2, 1);
    expect(edgeAt("THUNDER_BASTION")).toBe(edgeAt("FORT"));
    expect(edgeAt(undefined, true)).toBe(edgeAt());
    expect(edgeAt("FORT", true)).toBeCloseTo(edgeAt() / 1.2, 1);
  });

  it("keeps today's single roll on bare land with no town or AFC in range, losing only the tile's cost", () => {
    const resolution = attack(context(world(false), defenderWith(undefined)), 300);
    expect(resolution?.regimentBattle).toBeUndefined();
    // Owner 2026-12-26: "Open land costs a whole regiment doesn't sound good": the tile's own 60, not all 300.
    expect(resolution?.result.manpowerDelta).toBe(-60);
    expect(resolution?.regimentOpenLandLoss).toBe(60);
  });

  it("fights no battle while regiments are off, or against barbarians", () => {
    const base = { tiles: world(true), defender: defenderWith(undefined), x: 5, y: 5, commit: 300, preview: () => ({ atkEff: 1, defEff: 1 }) as never, targetHasActiveFort: false };
    expect(regimentBattleForAttack({ ...base, attackerId: ATTACKER, target: world(true).get("5,5"), enabled: false })).toBeUndefined();
    expect(regimentBattleForAttack({ ...base, attackerId: "barbarian-1", target: world(true).get("5,5"), enabled: true })).toBeUndefined();
  });
});
