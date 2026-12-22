import { createSocialState } from "../social-state/social-state.js";
// Builds the SocialStateSink adapter over a GatewaySocialStore, extracted
// out of gateway-app.ts (already well over the repo's 500-line file-size gate
// and may not grow further -- see AGENTS.md's file-and-type-discipline rule).
import type { GatewaySocialStore } from "../social-store/social-store.js";
import type { SocialStateSink } from "../social-state/social-state.js";
import type { SocialStoreSnapshot } from "../social-store/social-store.js";
import type { DiplomacyMemoryPersistence } from "../ai-diplomacy-memory/ai-diplomacy-memory-writer.js";
import { recordTreatyOfferInThread } from "../house-threads/house-thread-offers.js";

export const buildSocialStateSink = (socialStore: GatewaySocialStore): SocialStateSink => ({
  ...(socialStore.commitAcceptedAlliance ? { commitAcceptedAlliance: socialStore.commitAcceptedAlliance.bind(socialStore) } : {}),
  ...(socialStore.commitAcceptedTruce ? { commitAcceptedTruce: socialStore.commitAcceptedTruce.bind(socialStore) } : {}),
  upsertPlayer: (playerId, name) => socialStore.upsertPlayer(playerId, name),
  saveAllianceRequest: (request) => socialStore.saveAllianceRequest(request),
  deleteAllianceRequest: (requestId) => socialStore.deleteAllianceRequest(requestId),
  saveTruceRequest: (request) => socialStore.saveTruceRequest(request),
  deleteTruceRequest: (requestId) => socialStore.deleteTruceRequest(requestId),
  addAlliance: (playerAId, playerBId, createdAt, fealty) => socialStore.addAlliance(playerAId, playerBId, createdAt, fealty),
  ...(socialStore.setAllianceFealty ? { setAllianceFealty: socialStore.setAllianceFealty.bind(socialStore) } : {}),
  removeAlliance: (playerAId, playerBId) => socialStore.removeAlliance(playerAId, playerBId),
  saveAllianceBreak: (notice) => socialStore.saveAllianceBreak(notice),
  removeAllianceBreak: (playerAId, playerBId) => socialStore.removeAllianceBreak(playerAId, playerBId),
  saveCompletedAllianceBreak: (notice) => socialStore.saveCompletedAllianceBreak(notice),
  removeCompletedAllianceBreak: (playerAId, playerBId) => socialStore.removeCompletedAllianceBreak(playerAId, playerBId),
  saveForcedTruce: (truce, cooldownUntil) => socialStore.saveForcedTruce(truce, cooldownUntil),
  saveActiveTruce: (truce) => socialStore.saveActiveTruce(truce),
  removeActiveTruce: (playerAId, playerBId) => socialStore.removeActiveTruce(playerAId, playerBId),
  saveTruceLockout: (playerId, lockoutUntil) => socialStore.saveTruceLockout(playerId, lockoutUntil),
  saveTruceBreak: (playerId, record) => socialStore.saveTruceBreak(playerId, record),
  saveOfferCooldown: (cooldown) => socialStore.saveOfferCooldown(cooldown),
  // A truce or alliance offer also lands in the two Houses' message thread (house-thread-offers.ts).
  saveDiplomacyHistory: (playerId, entry) => {
    socialStore.saveDiplomacyHistory(playerId, entry);
    recordTreatyOfferInThread(socialStore.houseThreads, playerId, entry);
  },
  pruneExpired: (now) => socialStore.pruneExpired(now)
});

export const buildGatewaySocialState = (store: GatewaySocialStore, initial: import("../social-store/social-store.js").SocialStoreSnapshot,
  players: Array<{id:string;name:string}>, now?:()=>number,
  recordGatewayEvent?: (level: "info", event: string, payload: Record<string, unknown>) => void): ReturnType<typeof createSocialState> => createSocialState({
  players, initial, sink: buildSocialStateSink(store), ...(now ? {now} : {}),
  // Counter for the sweep withdrawing a truce offer whose truce changed (social-stale-truce-offers.ts).
  ...(recordGatewayEvent ? { onStaleTruceOfferDropped: (drop) => recordGatewayEvent("info", "gateway_stale_truce_offer_dropped", drop) } : {}),
  ...(store.resourceTrades ? {resourceTradeOffers:store.resourceTrades} : {})
});

/** The AI diplomacy memory's slice of the store: the pairs loaded at boot and the batched writer's target. */
export const buildAiDiplomacyMemoryPersistence = (store: GatewaySocialStore, initial: SocialStoreSnapshot): DiplomacyMemoryPersistence => ({
  initial: initial.aiDiplomacyMemory ?? [],
  write: (upserts, removals) => store.writeAiDiplomacyMemory(upserts, removals)
});
