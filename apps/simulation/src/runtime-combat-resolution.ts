// Stage 6 of the runtime.ts god-class breakup: the small amount of genuinely
// inline combat/lock resolution logic that survived Stages 1-5. Nearly the
// entire combat/lock resolution subsystem (resolveLock, buildLockedCombatResolution,
// encirclement, plunder, muster-source resolution, respawn, barbarian walk,
// resource steal) was already extracted in earlier stages into
// runtime-lock-resolution.ts, runtime-combat-support.ts,
// runtime-encirclement-application.ts, runtime-muster-source.ts,
// runtime-resource-steal.ts, and runtime-respawn-helpers.ts. This module
// extracts the two remaining inline methods: requiredMusterForTarget
// (pure), and consumeOriginMuster (a thin tile-state mutation threaded
// through a small context).
import { flagRegimentsAfterSpend, flagRegimentsSent, withBattleWon } from "@border-empires/shared";
import { multiplicativeEffectForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  FRONTIER_ATTACK_MUSTER_COST,
  defendingFortVariant,
  requiredMusterForFort
} from "@border-empires/shared";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { SimulationTileWireDelta } from "./runtime-types.js";

/**
 * Manpower an attacker must have mustered to strike this target: a flat
 * per-fort-tier floor (structure-costs.ts's ATTACK_MANPOWER_LOSS_RANGE max —
 * you can never lose more than you brought), lowered for FRONTIER targets (forts only defend once SETTLED).
 *
 * Pure function of the target tile - no runtime dependencies.
 */
export function requiredMusterForTarget(target: DomainTileState, attacker?: DomainPlayer, defender?: DomainPlayer): number {
  if (target.ownershipState === "FRONTIER") return FRONTIER_ATTACK_MUSTER_COST;
  const fort = defendingFortVariant(target.fort);
  const multiplier = fort ? (attacker ? multiplicativeEffectForPlayer(attacker, "fortAttackManpowerCostMult") : 1) *
    (defender ? multiplicativeEffectForPlayer(defender, "fortAttackerCommitmentMult") : 1) : 1;
  return Math.max(1, Math.ceil(requiredMusterForFort(fort) * multiplier));
}

export interface RuntimeCombatResolutionContext {
  tiles: Map<string, DomainTileState>;
  now: () => number;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  emitEvent: (event: SimulationEvent) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
}

/**
 * Spend mustered manpower from the origin tile after a resolved attack under
 * the muster system. The pool is untouched (it was already drained into the
 * muster during accumulation). A flag's regiments (MusterState.regiments) take the loss: the ones the attack sent,
 * `committed` being what it sent (shared regiments/flag-regiments.ts).
 */
export function consumeOriginMuster(context: RuntimeCombatResolutionContext, originKey: string, playerId: string, amount: number, committed?: number, won = false): void {
  const tile = context.tiles.get(originKey);
  if (!tile?.muster || tile.muster.ownerId !== playerId) return;
  const nextAmount = Math.max(0, tile.muster.amount - amount);
  // The ones it sent count a won battle (regiment-tactics.ts), before the losses.
  const { amount: held, regiments: standing } = tile.muster;
  const credited = standing && won ? withBattleWon(standing, new Set(flagRegimentsSent(standing, held, committed ?? amount).map((r) => r.id))) : standing;
  const regiments = credited ? flagRegimentsAfterSpend(credited, held, amount, committed ?? amount) : undefined;
  const updatedTile: DomainTileState = {
    ...tile,
    muster: { ...tile.muster, amount: nextAmount, regiments: regiments?.length ? regiments : undefined, updatedAt: context.now() }
  };
  context.replaceTileState(originKey, updatedTile);
  context.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: `muster-spend:${originKey}:${context.now()}`,
    playerId,
    tileDeltas: [context.tileDeltaFromState(updatedTile)]
  });
}
