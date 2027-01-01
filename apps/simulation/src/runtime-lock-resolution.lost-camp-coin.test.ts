import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { BARBARIAN_CAPTURE_PLUNDER_GOLD } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import { resolveLock, type RuntimeLockResolutionContext } from "./runtime-lock-resolution.js";
import type { LockRecord, SimulationTileWireDelta } from "./runtime-types.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";

const ATTACKER_ID = "barbarian-1";
const DEFENDER_ID = "player-1";
const ORIGIN_KEY = simulationTileKey(5, 5);
const TARGET_KEY = simulationTileKey(6, 5);

function makePlayer(id: string): DomainPlayer {
  return { id, isAi: false, points: 0, manpower: 0, techIds: new Set(), allies: new Set() };
}

/** Builds a fake RuntimeLockResolutionContext backed by plain Maps, with every
 * side-effect a no-op except replaceTileState/emitEvent, so resolveLock can be
 * exercised directly with a pre-baked combatResolution (bypassing combat RNG). */
function createContext(tiles: Map<string, DomainTileState>, paid: number[]) {
  const events: SimulationEvent[] = [];
  const context: RuntimeLockResolutionContext = {
    players: new Map([[ATTACKER_ID, makePlayer(ATTACKER_ID)], [DEFENDER_ID, makePlayer(DEFENDER_ID)]]),
    tiles,
    locksByTile: new CombatLockIndex(),
    locksByCommandId: new Map(),
    musterReservedByKey: new Map(),
    now: () => 0,
    emitEvent: (event) => { events.push(event); },
    emitPlayerStateUpdate: () => {},
    replaceTileState: (tileKey, tile) => { tiles.set(tileKey, tile); },
    tileDeltaFromState: (tile) => ({ x: tile.x, y: tile.y, ownerId: tile.ownerId, ownershipState: tile.ownershipState, musterJson: tile.muster ? JSON.stringify(tile.muster) : "" }) as SimulationTileWireDelta,
    buildCaptureRevealTileDeltas: () => [],
    buildLockedCombatResolution: () => undefined,
    isTileShieldedByAegisLock: () => false,
    consumeOriginMuster: () => {},
    applyLockedManpowerDelta: () => 0,
    applySettledCapturePlunder: ({ attacker, gold }) => { if (attacker.id === DEFENDER_ID) paid.push(gold); },
    playerManpowerCap: () => 0,
    extendFortPatrolGrace: () => {},
    clearFortPatrolGrace: () => {},
    onCaptureRevealBuilt: undefined,
    planetaryDefenseCampCount: () => 0,
    applyEncirclement: () => {},
    applyEncirclementForExpand: () => {},
    relocateSettlementForPlayer: () => false,
    summaryForPlayer: () => ({ territoryTileKeys: new Set() }) as ReturnType<RuntimeLockResolutionContext["summaryForPlayer"]>,
    respawnPlayerOnUnownedLand: () => false,
    respawnIfEliminated: () => {},
    ensureGrossIncomeSettlementForPlayer: () => false,
    maybeActivateWaystation: () => {},
    maybeDrainClaimContinuation: () => {},
    isTileBeyondReach: () => false,
    isPlayerTileInOwnReach: () => true,
    canAutoSettleCapturedAnchor: () => false,
    autoSettleCapturedAnchor: () => {},
    tryDrainWaypointQueue: () => {}
  };
  return { context, events };
}

function makeLostAttackLock(): LockRecord {
  return {
    commandId: "attack-1",
    playerId: ATTACKER_ID,
    actionType: "ATTACK",
    manpowerCost: 100,
    originX: 5,
    originY: 5,
    targetX: 6,
    targetY: 5,
    targetKey: TARGET_KEY,
    originKey: ORIGIN_KEY,
    resolvesAt: 0,
    source: "player",
    combatResolution: {
      result: {
        attackType: "ATTACK",
        attackerWon: false,
        winnerId: DEFENDER_ID,
        defenderOwnerId: DEFENDER_ID,
        origin: { x: 5, y: 5 },
        target: { x: 6, y: 5 },
        // Mirrors buildLockedCombatResolution's real shape for a lost attack
        // against a real owner whose origin isn't fort-held: the origin flips
        // to the defender.
        changes: [{ x: 5, y: 5, ownerId: DEFENDER_ID, ownershipState: "FRONTIER" }],
        pointsDelta: 0,
        manpowerDelta: -50,
        pillagedGold: 0,
        pillagedShare: 0,
        pillagedStrategic: {},
        atkEff: 1,
        defEff: 2,
        winChance: 0.1,
        levelDelta: 0
      },
      defenderGoldLoss: 0,
      targetRecentlyPillaged: false
    }
  };
}

// Six-player playtest 2027-01-01: two of six won their first camp when it struck the army beside it, lost and fell. The
// attack card had promised "+10 coin"; nothing came.
describe("a camp lost by its own failed attack", () => {
  const coinFor = (ownershipState: "SETTLED" | "FRONTIER"): number[] => {
    const paid: number[] = [];
    const { context } = createContext(new Map<string, DomainTileState>([
      [ORIGIN_KEY, { x: 5, y: 5, terrain: "LAND", ownerId: ATTACKER_ID, ownershipState }],
      [TARGET_KEY, { x: 6, y: 5, terrain: "LAND", ownerId: DEFENDER_ID, ownershipState: "FRONTIER" }]
    ]), paid);
    const lock = makeLostAttackLock();
    context.locksByTile.addLock(lock);
    resolveLock(context, lock);
    expect(context.tiles.get(ORIGIN_KEY)?.ownerId).toBe(DEFENDER_ID);
    return paid;
  };

  it("pays the House that held what any camp taken pays", () => {
    expect(coinFor("SETTLED")).toEqual([BARBARIAN_CAPTURE_PLUNDER_GOLD]);
  });

  it("pays nothing for the land around a camp", () => {
    expect(coinFor("FRONTIER")).toEqual([]);
  });
});
