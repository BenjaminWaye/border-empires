import { findMostDeadlyTile } from "./season-stats/season-stats.js";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { requiredMusterForFort } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attackerOutpostMult, buildLockedCombatResolution, previewSettledCapturePlunder, type RuntimeCombatSupportContext } from "./runtime-combat-support.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";

function makePlayer(id: string, points: number): DomainPlayer {
  return { id, isAi: false, points, manpower: 0, techIds: new Set(), allies: new Set() };
}

function makeFoodTile(): DomainTileState {
  return { x: 9, y: 270, terrain: "FOREST", resource: "FOOD", ownershipState: "SETTLED" };
}

describe("previewSettledCapturePlunder", () => {
  it("does not fabricate strategic-resource plunder when capturing a FARM/FISH tile", () => {
    const plunder = previewSettledCapturePlunder({
      defender: makePlayer("player-defender", 100),
      defenderTileCountBeforeCapture: 5,
      target: makeFoodTile()
    });

    expect(plunder.strategic).toEqual({});
  });

  it("still computes gold plunder as a share of the defender's points", () => {
    const plunder = previewSettledCapturePlunder({
      defender: makePlayer("player-defender", 100),
      defenderTileCountBeforeCapture: 5,
      target: makeFoodTile()
    });

    expect(plunder.gold).toBe(20);
    expect(plunder.strategic).toEqual({});
  });

  it("barbarian captures use the fixed gold cap and never populate strategic", () => {
    const plunder = previewSettledCapturePlunder({
      defender: makePlayer("barbarian-1", 9999),
      defenderTileCountBeforeCapture: 1,
      target: makeFoodTile()
    });

    expect(plunder.gold).toBe(10);
    expect(plunder.strategic).toEqual({});
  });
});

describe("attackerOutpostMult", () => {
  const ATTACKER_ID = "player-attacker";
  const OUTPOST_KEY = simulationTileKey(10, 10);

  function makeOutpostContext(outpostTile: DomainTileState): RuntimeCombatSupportContext {
    const tiles = new Map<string, DomainTileState>([[OUTPOST_KEY, outpostTile]]);
    return {
      now: () => 0,
      players: new Map([[ATTACKER_ID, { id: ATTACKER_ID, isAi: false, points: 0, manpower: 0, techIds: new Set(), allies: new Set() }]]),
      tiles,
      musterTilesByOwner: new Map(),
      musterReservedByKey: new Map(),
      locksByTile: new CombatLockIndex(),
      locksByCommandId: new Map(),
      planetaryDefenseCampCount: () => 0,
      summaryForPlayer: () => ({ territoryTileKeys: new Set([OUTPOST_KEY]) }) as ReturnType<RuntimeCombatSupportContext["summaryForPlayer"]>,
      replaceTileState: () => {},
      tileDeltaFromState: (tile) => ({ x: tile.x, y: tile.y }),
      tileDeltaRevealOnly: (tile) => ({ x: tile.x, y: tile.y }),
      emitEvent: () => {},
      emitPlayerStateUpdate: () => {},
      isStructureDormant: () => false,
      manpowerLossByTileKey: new Map(),
      ownedStructureCountForPlayer: () => 0
    };
  }

  it("still grants the attack bonus from a siege battery sitting on a FRONTIER (unsettled) tile", () => {
    const context = makeOutpostContext({
      x: 10,
      y: 10,
      terrain: "LAND",
      ownerId: ATTACKER_ID,
      ownershipState: "FRONTIER",
      siegeBattery: { ownerId: ATTACKER_ID, status: "active", variant: "SIEGE_BATTERY" }
    });

    // Target within the outpost's aura radius (chebyshev distance 4 <= 5).
    expect(attackerOutpostMult(context, ATTACKER_ID, 14, 10)).toBeGreaterThan(1);
  });
});

describe("buildLockedCombatResolution against a FRONTIER (undefended) target", () => {
  const ATTACKER_ID = "player-attacker";
  const DEFENDER_ID = "player-defender";
  const ORIGIN_KEY = simulationTileKey(5, 5);
  const TARGET_KEY = simulationTileKey(6, 5);

  function makeContext(tiles: Map<string, DomainTileState>, attackerManpower: number): RuntimeCombatSupportContext {
    return {
      now: () => 0,
      players: new Map([
        [ATTACKER_ID, { id: ATTACKER_ID, isAi: false, points: 0, manpower: attackerManpower, techIds: new Set(), allies: new Set() }],
        [DEFENDER_ID, { id: DEFENDER_ID, isAi: false, points: 0, manpower: 0, techIds: new Set(), allies: new Set() }]
      ]),
      tiles,
      musterTilesByOwner: new Map(),
      musterReservedByKey: new Map(),
      locksByTile: new CombatLockIndex(),
      locksByCommandId: new Map(),
      planetaryDefenseCampCount: () => 0,
      summaryForPlayer: () => ({ settledTileCount: 1, territoryTileKeys: new Set() }) as ReturnType<RuntimeCombatSupportContext["summaryForPlayer"]>,
      replaceTileState: () => {},
      tileDeltaFromState: (tile) => ({ x: tile.x, y: tile.y }),
      tileDeltaRevealOnly: (tile) => ({ x: tile.x, y: tile.y }),
      emitEvent: () => {},
      emitPlayerStateUpdate: () => {},
      isStructureDormant: () => false,
      manpowerLossByTileKey: new Map(),
      ownedStructureCountForPlayer: () => 0
    };
  }

  it("is a guaranteed capture, not a probabilistic roll -- even for a zero-effective-power attacker", () => {
    const tiles = new Map<string, DomainTileState>([
      [TARGET_KEY, { x: 6, y: 5, terrain: "LAND", ownerId: DEFENDER_ID, ownershipState: "FRONTIER" }]
    ]);
    // Deliberately 0 manpower committed: with the general ATTACK combat roll
    // (resolveAttackCombat -> rollFrontierCombat), atkEff <= 0 forces
    // combatWinChance to return 0 -- an undefended tile should never be able
    // to "repel" an attack regardless of the attacker's own strength.
    const context = makeContext(tiles, 0);

    const resolution = buildLockedCombatResolution(context, {
      actionType: "ATTACK",
      commandId: "attack-1",
      playerId: ATTACKER_ID,
      manpowerCost: 0,
      originKey: ORIGIN_KEY,
      originX: 5,
      originY: 5,
      targetX: 6,
      targetY: 5,
      targetKey: TARGET_KEY
    });

    expect(resolution?.result.attackerWon).toBe(true);
  });

  // Regression: a freshly captured dock lands as FRONTIER, and FRONTIER was
  // always a guaranteed capture -- the previous owner retook it for free.
  // Inside its capture-hold window it now rolls real combat instead.
  it("rolls real combat against a FRONTIER tile still inside its capture-hold window", () => {
    const tiles = new Map<string, DomainTileState>([
      [TARGET_KEY, { x: 6, y: 5, terrain: "LAND", ownerId: DEFENDER_ID, ownershipState: "FRONTIER", dockId: "dock-1", captureHoldUntil: 60_000 }]
    ]);
    const context = makeContext(tiles, 100);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);

    const resolution = buildLockedCombatResolution(context, {
      actionType: "ATTACK",
      commandId: "attack-1",
      playerId: ATTACKER_ID,
      manpowerCost: 15,
      originKey: ORIGIN_KEY,
      originX: 5,
      originY: 5,
      targetX: 6,
      targetY: 5,
      targetKey: TARGET_KEY
    });
    random.mockRestore();

    expect(resolution?.result.winChance).toBeCloseTo(0.5, 5);
    expect(resolution?.result.attackerWon).toBe(false);
    expect(resolution?.defendedFrontier).toBe(true);
    expect(findMostDeadlyTile(context.manpowerLossByTileKey)?.mostLossesPlayer).toMatchObject({
      playerId: ATTACKER_ID, manpowerLost: 15
    });
  });

  it("is a guaranteed capture again once the capture-hold window has expired", () => {
    const tiles = new Map<string, DomainTileState>([
      [TARGET_KEY, { x: 6, y: 5, terrain: "LAND", ownerId: DEFENDER_ID, ownershipState: "FRONTIER", captureHoldUntil: -1 }]
    ]);
    const context = makeContext(tiles, 100);

    const resolution = buildLockedCombatResolution(context, {
      actionType: "ATTACK",
      commandId: "attack-1",
      playerId: ATTACKER_ID,
      manpowerCost: 15,
      originKey: ORIGIN_KEY,
      originX: 5,
      originY: 5,
      targetX: 6,
      targetY: 5,
      targetKey: TARGET_KEY
    });

    expect(resolution?.result.winChance).toBe(1);
    expect(resolution?.result.attackerWon).toBe(true);
    expect(resolution?.defendedFrontier).toBeUndefined();
  });

  // Regression: a fort captured along with its tile kept counting as a fort
  // in the combat roll while the capturing troops held the tile (attacker's
  // "vs forts" terms, the logged defense variant), though it can't defend.
  it("gives a just-captured fort no part in combat while the tile is held", () => {
    const losses: Array<{ defenseVariant?: string }> = [];
    const tiles = new Map<string, DomainTileState>([
      [TARGET_KEY, { x: 6, y: 5, terrain: "LAND", ownerId: DEFENDER_ID, ownershipState: "FRONTIER", captureHoldUntil: 60_000, fort: { ownerId: DEFENDER_ID, status: "active", variant: "FORT" } }]
    ]);
    const context = { ...makeContext(tiles, 100), recordCombatManpowerLoss: (entry: { defenseVariant?: string }) => losses.push(entry) };
    const resolution = buildLockedCombatResolution(context, {
      actionType: "ATTACK", commandId: "attack-1", playerId: ATTACKER_ID, manpowerCost: 15,
      originKey: ORIGIN_KEY, originX: 5, originY: 5, targetX: 6, targetY: 5, targetKey: TARGET_KEY
    });

    expect(resolution?.result.winChance).toBeCloseTo(0.5, 5);
    expect(losses).toHaveLength(1);
    expect(losses[0]?.defenseVariant).toBeUndefined();
  });
});

describe("buildLockedCombatResolution against a SETTLED target (plunder wiring)", () => {
  const ATTACKER_ID = "player-attacker";
  const DEFENDER_ID = "player-defender";
  const ORIGIN_KEY = simulationTileKey(5, 5);
  const TARGET_KEY = simulationTileKey(6, 5);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeSettledContext(recordCombatManpowerLoss: RuntimeCombatSupportContext["recordCombatManpowerLoss"]): RuntimeCombatSupportContext {
    const tiles = new Map<string, DomainTileState>([
      [TARGET_KEY, { x: 6, y: 5, terrain: "FOREST", resource: "FOOD", ownerId: DEFENDER_ID, ownershipState: "SETTLED" }]
    ]);
    return {
      now: () => 12_345,
      players: new Map([
        [ATTACKER_ID, { id: ATTACKER_ID, isAi: false, points: 0, manpower: 500, techIds: new Set(), allies: new Set() }],
        [DEFENDER_ID, { id: DEFENDER_ID, isAi: false, points: 100, manpower: 0, techIds: new Set(), allies: new Set() }]
      ]),
      tiles,
      musterTilesByOwner: new Map(),
      musterReservedByKey: new Map(),
      locksByTile: new CombatLockIndex(),
      locksByCommandId: new Map(),
      planetaryDefenseCampCount: () => 0,
      summaryForPlayer: () =>
        ({ settledTileCount: 5, territoryTileKeys: new Set() }) as ReturnType<RuntimeCombatSupportContext["summaryForPlayer"]>,
      replaceTileState: () => {},
      tileDeltaFromState: (tile) => ({ x: tile.x, y: tile.y }),
      tileDeltaRevealOnly: (tile) => ({ x: tile.x, y: tile.y }),
      emitEvent: () => {},
      emitPlayerStateUpdate: () => {},
      isStructureDormant: () => false,
      manpowerLossByTileKey: new Map(),
      ownedStructureCountForPlayer: () => 0,
      recordCombatManpowerLoss
    };
  }

  it("threads the already-computed plunder values into recordCombatManpowerLoss instead of recomputing them", () => {
    // Force a deterministic attacker win and a nonzero, deterministic
    // manpower loss -- rollFrontierCombat falls back to Math.random() when
    // called with no explicit randomValue; loss itself is now fixed =
    // commitment (D6), no randomness involved.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const recordCombatManpowerLoss = vi.fn();
    const context = makeSettledContext(recordCombatManpowerLoss);

    const resolution = buildLockedCombatResolution(context, {
      actionType: "ATTACK",
      commandId: "attack-1",
      playerId: ATTACKER_ID,
      manpowerCost: 50,
      originKey: ORIGIN_KEY,
      originX: 5,
      originY: 5,
      targetX: 6,
      targetY: 5,
      targetKey: TARGET_KEY
    });

    expect(resolution?.result.attackerWon).toBe(true);
    expect(recordCombatManpowerLoss).toHaveBeenCalledTimes(1);
    const recorded = recordCombatManpowerLoss.mock.calls[0]![0];
    expect(recorded.targetWasSettled).toBe(true);
    expect(recorded.pillagedGold).toBeGreaterThan(0);
    expect(recorded.pillagedGold).toBe(resolution!.result.pillagedGold);
    expect(recorded.defenderGoldLoss).toBeGreaterThan(0);
    expect(recorded.defenderGoldLoss).toBe(resolution!.defenderGoldLoss);
  });

  it("records an upgrade's bounty for a camp with the plunder", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const recordCombatManpowerLoss = vi.fn();
    const taken = (domainIds: string[]): number => {
      const context = makeSettledContext(recordCombatManpowerLoss);
      const camp = { x: 6, y: 5, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as DomainTileState;
      const players = new Map(context.players);
      players.set("barbarian-1", { ...players.get(DEFENDER_ID)!, id: "barbarian-1" });
      players.set(ATTACKER_ID, { ...players.get(ATTACKER_ID)!, domainIds: new Set(domainIds) });
      buildLockedCombatResolution({ ...context, players, tiles: new Map([[TARGET_KEY, camp]]) }, {
        actionType: "ATTACK", commandId: "camp", playerId: ATTACKER_ID, manpowerCost: 60, originKey: ORIGIN_KEY, originX: 5, originY: 5, targetX: 6, targetY: 5, targetKey: TARGET_KEY
      });
      return recordCombatManpowerLoss.mock.calls.at(-1)![0].pillagedGold;
    };
    expect(taken(["afc-vanguard-1"]) - taken([])).toBe(25);
  });

  it("records targetWasSettled true but zero plunder when the attacker loses", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    const recordCombatManpowerLoss = vi.fn();
    const context = makeSettledContext(recordCombatManpowerLoss);

    const resolution = buildLockedCombatResolution(context, {
      actionType: "ATTACK",
      commandId: "attack-2",
      playerId: ATTACKER_ID,
      manpowerCost: 50,
      originKey: ORIGIN_KEY,
      originX: 5,
      originY: 5,
      targetX: 6,
      targetY: 5,
      targetKey: TARGET_KEY
    });

    expect(resolution?.result.attackerWon).toBe(false);
    expect(recordCombatManpowerLoss).toHaveBeenCalledTimes(1);
    const recorded = recordCombatManpowerLoss.mock.calls[0]![0];
    expect(recorded.targetWasSettled).toBe(true);
    expect(recorded.pillagedGold).toBe(0);
    expect(recorded.defenderGoldLoss).toBe(0);
  });

  it("records the active fortification defending the target, and none when it is dormant", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    const attack = (dormant: boolean): { defenseVariant?: string; originX?: number; originY?: number } => {
      const recordCombatManpowerLoss = vi.fn();
      const context = makeSettledContext(recordCombatManpowerLoss);
      context.tiles.set(TARGET_KEY, { x: 6, y: 5, terrain: "FOREST", ownerId: DEFENDER_ID, ownershipState: "SETTLED", fort: { ownerId: DEFENDER_ID, status: "active", variant: "PALISADE" } });
      context.isStructureDormant = () => dormant;
      buildLockedCombatResolution(context, { actionType: "ATTACK", commandId: "attack-fort", playerId: ATTACKER_ID, manpowerCost: 50, originKey: ORIGIN_KEY, originX: 5, originY: 5, targetX: 6, targetY: 5, targetKey: TARGET_KEY });
      return recordCombatManpowerLoss.mock.calls[0]![0];
    };
    expect(attack(false)).toMatchObject({ defenseVariant: "PALISADE", originX: 5, originY: 5 });
    expect(attack(true).defenseVariant).toBeUndefined();
  });

  it("applies the effort-level odds scale to a barbarian defender exactly like a player defender", () => {
    const winChanceFor = (ownerId: string, manpowerCost: number): number => {
      const context = makeSettledContext(vi.fn());
      context.tiles.set(TARGET_KEY, { x: 6, y: 5, terrain: "LAND", ownerId, ownershipState: "SETTLED" });
      context.players.set(ownerId, { id: ownerId, isAi: false, points: 0, manpower: 0, techIds: new Set(), allies: new Set() });
      const resolution = buildLockedCombatResolution(context, {
        actionType: "ATTACK",
        commandId: "barb-effort",
        playerId: ATTACKER_ID,
        manpowerCost,
        originKey: ORIGIN_KEY,
        originX: 5,
        originY: 5,
        targetX: 6,
        targetY: 5,
        targetKey: TARGET_KEY
      });
      return resolution!.result.winChance;
    };
    const floor = requiredMusterForFort(undefined);
    expect(winChanceFor("barbarian-1", floor * 2)).toBeCloseTo(winChanceFor(DEFENDER_ID, floor * 2), 10);
    expect(winChanceFor("barbarian-1", floor)).toBeLessThan(winChanceFor("barbarian-1", floor * 2));
  });
});
