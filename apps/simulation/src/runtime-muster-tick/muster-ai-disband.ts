import type { DomainTileState } from "@border-empires/game-domain";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import { coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { ADVANCE_MAX_RANGE_TILES, locksSourcedFromMusterTile } from "./muster-auto-fire-shared.js";
import { aiBattleTooStrong, withRegimentSizing } from "./muster-regiment-sizing.js";
import { AI_FLAG_POOR_ODDS_GRACE_MS } from "../ai-attack-odds/ai-attack-odds-policy.js";
import { rememberPoorOddsTargets } from "../ai-attack-odds/poor-odds-memory.js";
import { countPoorOddsFlagDisbanded, isPoorOddsAttack } from "../ai-attack-odds/ai-attack-odds-runtime.js";

/**
 * True when an AI-owned flag still has something to attack within its ADVANCE
 * reach: an enemy player's tile or a barbarian's. Once it has neither -- the
 * war it was planted for is over (a truce or alliance was signed, or the
 * enemy's border is gone) and no barbarians are left to clear -- the flag is
 * disbanded. Nothing else clears an AI flag: before this, a flag planted
 * against a player who then signed a truce sat there for MUSTER_STALE_MS (two
 * days), locking up manpower it could never spend.
 *
 * Barbarians keep a flag up because ADVANCE does attack them (see
 * scanAdvanceCandidates), so the flag is still spending its manpower. The AI
 * plants a HOLD flag against barbarians only while an Insurgent attack has no
 * flag in range to fund it (utility-dispatch.ts, unfundedInsurgentAttack); the
 * planner's ATTACK then spends it. This keeps that flag up while barbarians
 * remain, so it is not disbanded and re-planted while they last (a flag lost
 * with its tile is re-planted from the next launch tile).
 *
 * Walks the same ground as scanAdvanceCandidates (the flag owner's connected
 * land, dock and aether-bridge links as one hop, capped at
 * ADVANCE_MAX_RANGE_TILES) but ignores combat locks: a target that is merely
 * under attack right now is still an enemy, and the flag must survive the fight.
 */
export const aiFlagHasTargetInReach = (
  input: MusterTickInput,
  flag: DomainTileState,
  playerId: string,
  worthAttacking: (from: DomainTileState, enemy: DomainTileState) => boolean = () => true
): boolean => {
  const actor = input.players.get(playerId);
  if (!actor) return false;
  const bridgeLinksByKey = input.aetherBridgeNeighborKeysForPlayer(playerId);
  const originKey = simulationTileKey(flag.x, flag.y);
  const depthByKey = new Map<string, number>([[originKey, 0]]);
  const queue: DomainTileState[] = [flag];
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]!;
    const currentKey = simulationTileKey(current.x, current.y);
    const currentDepth = depthByKey.get(currentKey)!;
    const linkedCoords = [
      ...(input.dockCrossingTargetsByDockTileKey.get(currentKey) ?? []),
      ...(bridgeLinksByKey.get(currentKey) ?? [])
    ].map((key) => {
      const [x, y] = key.split(",").map(Number);
      return { x: x!, y: y! };
    });
    for (const { x, y } of [...coordsInChebyshevRadius(current.x, current.y, 1), ...linkedCoords]) {
      const key = simulationTileKey(x, y);
      const neighbor = input.tiles.get(key);
      if (!neighbor || neighbor.terrain !== "LAND" || !neighbor.ownerId) continue;
      if (neighbor.ownerId === playerId) {
        if (!depthByKey.has(key) && currentDepth + 1 < ADVANCE_MAX_RANGE_TILES) {
          depthByKey.set(key, currentDepth + 1);
          queue.push(neighbor);
        }
        continue;
      }
      if (
        (neighbor.ownershipState === "FRONTIER" || neighbor.ownershipState === "SETTLED" || neighbor.ownershipState === "BARBARIAN") &&
        !isAlliedOrTruced(actor, neighbor.ownerId) &&
        worthAttacking(current, neighbor)
      ) {
        return true;
      }
    }
  }
  return false;
};

/**
 * True when an AI flag should be struck and its manpower returned to the pool:
 * nothing hostile is left in reach, or (once it has stood
 * AI_FLAG_POOR_ODDS_GRACE_MS) every rival tile in reach is a fight it would
 * most likely lose. An idle flag would hold its manpower for MUSTER_STALE_MS;
 * in the pool it can pay for a Weapons Factory or a fort. The tiles it turned
 * down are remembered (poor-odds-memory.ts), so the planner doesn't raise the
 * same flag again. A fight already under way from the flag is left to finish.
 */
export const shouldDisbandAiFlag = (input: MusterTickInput, flag: DomainTileState, playerId: string): boolean => {
  if (!aiFlagHasTargetInReach(input, flag, playerId)) return true;
  const odds = input.attackOddsForPlayer?.(playerId);
  if (!odds || input.nowMs - (flag.muster?.setAt ?? input.nowMs) < AI_FLAG_POOR_ODDS_GRACE_MS) return false;
  const flagKey = simulationTileKey(flag.x, flag.y);
  if (locksSourcedFromMusterTile(input.locksByTile, flagKey).length > 0) return false;
  const turnedDown = new Set<string>();
  // The cost its attack would really carry (guarded land costs a battle), as the ADVANCE scan weighs it.
  const sized = withRegimentSizing(input, flag, playerId);
  const owner = input.players.get(playerId);
  const manpowerCap = owner ? input.playerManpowerCap(owner) : Number.MAX_SAFE_INTEGER;
  const hasFairFight = aiFlagHasTargetInReach(input, flag, playerId, (from, enemy) => {
    const manpower = sized.requiredMusterForTarget(enemy, playerId);
    if (!aiBattleTooStrong(input, playerId, enemy, manpower, manpowerCap) && !isPoorOddsAttack(odds, { from, enemy, manpower, flagKey })) return true;
    turnedDown.add(simulationTileKey(enemy.x, enemy.y));
    return false;
  });
  if (hasFairFight) return false;
  rememberPoorOddsTargets(input.tiles, playerId, turnedDown, input.nowMs);
  countPoorOddsFlagDisbanded();
  return true;
};
