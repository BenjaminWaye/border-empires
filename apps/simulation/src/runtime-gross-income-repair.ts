import { STARTING_MODULE_TECH_ID } from "@border-empires/game-domain";
import type { RuntimePlayer } from "./runtime-types.js";
import { grantFreeTech, type TechGrantContext } from "./tech-grant-side-effects/tech-grant-side-effects.js";
import { DEFAULT_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import { createAiRuntimePlayer, createHumanRuntimePlayer, isAiPlayerId } from "./runtime-player-factory.js";

export type GrossIncomeRepairContext = {
  players: Map<string, RuntimePlayer>;
  hasTerritory: (playerId: string) => boolean;
  /** The season's AFC upgrade rules; a rebuilt record without them could install no upgrade at all. */
  afcUpgradeRuleset?: "afc-v1" | undefined;
  ensureGrossIncomeSettlementForPlayer: (playerId: string, commandId: string) => boolean;
  /** Gives a House already in play the Manifest every House now lands with; without it its towns could earn nothing. */
  techGrantContext?: () => TechGrantContext;
};

export type GrossIncomeRepairResult = {
  repaired: number;
  /** AI ids (see isAiPlayerId) confirmed present with isAi: true after this pass. */
  aiPlayerIds: string[];
};

// Restores player records that own territory but are missing — or were
// previously mis-repaired — from the runtime's live player map. Two distinct
// failure modes land here:
//   1. A player record is entirely missing (e.g. dropped from a recovered
//      roster) while its tiles still carry an ownerId — reconstruct it.
//   2. A player record already exists but was created by an earlier pass of
//      this same repair that (prior to this fix) always defaulted to
//      isAi: false regardless of the "ai-<n>" id convention — self-heal it
//      back to isAi: true in place, without resetting its accumulated state.
// Both cases are keyed off isAiPlayerId (the "ai-<n>" worldgen naming
// convention), so genuine human ids (Firebase uids, etc.) are never
// misclassified as AI.
export const repairZeroGrossIncomeSettlements = (
  ctx: GrossIncomeRepairContext,
  playerIds: Iterable<string>
): GrossIncomeRepairResult => {
  let repaired = 0;
  const aiPlayerIds: string[] = [];
  for (const playerId of new Set(playerIds)) {
    const isAiId = isAiPlayerId(playerId);
    let player = ctx.players.get(playerId);
    if (!player) {
      if (!ctx.hasTerritory(playerId)) continue;
      // A record rebuilt from existing territory is an established player, not a new join: keep the legacy
      // all-on behavior, and never grant the new-empire landing manpower reserve (they already had it).
      player = { ...(isAiId ? createAiRuntimePlayer(playerId) : { ...createHumanRuntimePlayer(playerId), autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS } }), landingReserveGranted: true, ...(ctx.afcUpgradeRuleset ? { afcUpgradeRuleset: ctx.afcUpgradeRuleset } : {}) };
      ctx.players.set(playerId, player);
    } else if (isAiId && !player.isAi) {
      player = { ...player, isAi: true };
      ctx.players.set(playerId, player);
    }
    if (playerId !== "barbarian-1" && !player.techIds.has(STARTING_MODULE_TECH_ID)) {
      const grant = ctx.techGrantContext?.();
      if (grant) grantFreeTech(grant, player, STARTING_MODULE_TECH_ID, `starting-manifest:${playerId}`);
    }
    if (ctx.ensureGrossIncomeSettlementForPlayer(playerId, `startup-gross-income-settlement:${playerId}`)) {
      repaired += 1;
    }
    if (isAiId && player.isAi) aiPlayerIds.push(playerId);
  }
  return { repaired, aiPlayerIds };
};
