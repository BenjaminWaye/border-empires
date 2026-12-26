// The planner's odds check: which bordering rival tiles are a fight this AI
// House would most likely lose. Uses the shared combat preview with the tech,
// factory and relic terms the main thread exports per hostile neighbour
// (ai-defence-threat-view.ts). Hills, rivers, shields and dormant forts are not
// visible to the planner's worker; the flag weighs those itself before firing
// (ai-attack-odds-runtime.ts).
import {
  buildFrontierCombatPreview,
  defendingFortVariant,
  fortPerimeterSourceVariant,
  isCaptureHoldActive,
  isTownBesieged,
  isUndefendedFrontierTile,
  targetOutpostMult,
  type FrontierCombatModifiers,
  type OutpostPosition
} from "@border-empires/shared";
import { AI_MIN_PLANNED_ATTACK_ODDS } from "../ai-attack-odds/ai-attack-odds-policy.js";
import type { AutomationPlannerTile } from "./automation-command-planner-types.js";
import type { HostileNeighbour } from "./ai-defence-threat.js";
import { ownSiegeAuraPositions } from "./build/siege-aura-coverage.js";
import type { PlannerTile } from "./frontier-scoring.js";

export type PlannerAttackOdds = {
  /** Win chance against `target`, or undefined when its owner's strength wasn't exported (never held against the target). */
  oddsOf: (target: PlannerTile) => number | undefined;
  isPoor: (target: PlannerTile) => boolean;
  /** Distinct tiles turned down so far this plan. */
  poorTargetCount: () => number;
};

export const createPlannerAttackOdds = (input: {
  playerId: string;
  hostileNeighbours?: readonly HostileNeighbour[] | undefined;
  ownedTiles: readonly AutomationPlannerTile[];
  tilesByKey: ReadonlyMap<string, AutomationPlannerTile>;
  issuedAt: number;
}): PlannerAttackOdds => {
  const modifiersByOwner = new Map<string, FrontierCombatModifiers>();
  for (const neighbour of input.hostileNeighbours ?? []) {
    if (neighbour.attackModifiers) modifiersByOwner.set(neighbour.playerId, neighbour.attackModifiers);
  }
  const nowMs = input.issuedAt;
  const tileAt = (x: number, y: number): AutomationPlannerTile | undefined => input.tilesByKey.get(`${x},${y}`);
  let auras: OutpostPosition[] | undefined;
  const poorByKey = new Map<string, boolean>();

  const oddsOf = (candidate: PlannerTile): number | undefined => {
    // The frontier scan's tile type omits forts and town types; the planner's own copy has them.
    const target = tileAt(candidate.x, candidate.y);
    if (!target) return undefined;
    const ownerId = target.ownerId;
    const modifiers = ownerId ? modifiersByOwner.get(ownerId) : undefined;
    if (!ownerId || !modifiers) return undefined;
    if (isUndefendedFrontierTile(target, nowMs)) return 1;
    auras ??= ownSiegeAuraPositions(input.playerId, input.ownedTiles.filter((tile) => tile.siegeBattery?.status === "active"));
    const held = isCaptureHoldActive(target, nowMs);
    const fort = target.fort && target.fort.ownerId === ownerId && !held ? target.fort : undefined;
    return buildFrontierCombatPreview(
      {
        terrain: target.terrain,
        ownershipState: target.ownershipState,
        dockId: target.dockId,
        townType: target.town ? target.town.type ?? "MARKET" : undefined,
        fortVariant: fort ? defendingFortVariant(fort) : undefined,
        fortPerimeterVariant: target.ownershipState === "SETTLED" ? fortPerimeterSourceVariant(ownerId, target.x, target.y, tileAt, nowMs) : undefined,
        townBesieged: target.town ? isTownBesieged(target, tileAt, (id) => id === input.playerId) : false,
        captureHoldUntil: target.captureHoldUntil
      },
      { ...modifiers, attackerOutpostMult: targetOutpostMult(auras, target.x, target.y), nowMs }
    ).winChance;
  };

  const isPoor = (target: PlannerTile): boolean => {
    if (modifiersByOwner.size === 0) return false;
    const key = `${target.x},${target.y}`;
    let poor = poorByKey.get(key);
    if (poor === undefined) {
      const odds = oddsOf(target);
      poorByKey.set(key, (poor = odds !== undefined && odds < AI_MIN_PLANNED_ATTACK_ODDS));
    }
    return poor;
  };

  return {
    oddsOf,
    isPoor,
    poorTargetCount: () => {
      let count = 0;
      for (const poor of poorByKey.values()) if (poor) count += 1;
      return count;
    }
  };
};
