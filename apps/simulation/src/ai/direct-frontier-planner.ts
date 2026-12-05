import type { DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { ATTACK_MANPOWER_MIN, EXPAND_MANPOWER_COST, FRONTIER_CLAIM_COST, type ExpandPriceAnchor } from "@border-empires/shared";
import type { ExpandPricingPlayer } from "../expand-manpower-price/expand-manpower-price.js";
import { createAiExpandPricing } from "./ai-expand-pricing.js";
import { chooseNextOwnedFrontierCommandFromLookup } from "./frontier-command-planner.js";
import type { LockRecord } from "../runtime-types.js";

export function planDirectFrontierCommand(input: {
  tiles: ReadonlyMap<string, DomainTileState>; ownedTiles: readonly DomainTileState[];
  locks: Iterable<Pick<LockRecord, "playerId">>; dockLinks: ReadonlyMap<string, readonly string[]>;
  playerId: string; points: number; manpower: number; expandPriceAnchors: readonly ExpandPriceAnchor[]; pricing: ExpandPricingPlayer; clientSeq: number; issuedAt: number;
  sessionPrefix: "ai-runtime" | "system-runtime";
}): CommandEnvelope | undefined {
  for (const lock of input.locks) if (lock.playerId === input.playerId) return undefined;
  return chooseNextOwnedFrontierCommandFromLookup(input.tiles, input.ownedTiles, input.playerId, input.clientSeq, input.issuedAt, input.sessionPrefix, {
    canAttack: input.points >= FRONTIER_CLAIM_COST && input.manpower >= ATTACK_MANPOWER_MIN,
    // Gated on the cheapest claim; each candidate is then priced by distance and dropped if unaffordable.
    canExpand: input.points >= FRONTIER_CLAIM_COST && input.manpower >= EXPAND_MANPOWER_COST,
    expandPricing: createAiExpandPricing(input.pricing, input.expandPriceAnchors, input.manpower),
    dockLinksByDockTileKey: input.dockLinks
  });
}
