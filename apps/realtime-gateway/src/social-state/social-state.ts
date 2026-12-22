import { createSocialOfferSettlementState } from "./social-offer-settlement-state.js";
import { bondedTruceError, createBondedTruceDropper } from "./social-bonded-truce.js";
import { InMemoryResourceTradeOfferStore, type ResourceTradeOfferStore } from "../resource-trade/resource-trade-store.js";
import { createForcedTruces } from "./social-forced-truce.js";
import { createSocialSweep } from "./social-state-sweep.js";
import { createStaleTruceOfferDropper, pendingTruceOfferBetween, type StaleTruceOfferDrop } from "./social-stale-truce-offers.js";
import crypto from "node:crypto";
import { TRUCE_BREAK_LOCKOUT_MS, TRUCE_REQUEST_TTL_MS } from "@border-empires/game-domain";
import {
  acceptedAllianceAnnouncements,
  activeTruceBetween,
  declinedOfferAnnouncements,
  findAllianceRequestBetweenPlayers,
  pairKey,
  playerIsTruceLockedOut,
  type SocialActionResult,
  type SocialActiveTruce,
  type SocialAllianceBreak,
  type SocialAllianceRequest,
  type SocialCompletedAllianceBreak,
  type SocialFealtyLookup,
  type SocialPlayerRecord,
  type SocialSnapshot,
  type SocialState,
  type SocialStateInitial,
  type SocialStateSink,
  type SocialSyncResult,
  type SocialTruceBreakRecord,
  type SocialTruceRequest
} from "./social-state-types.js";
import { allianceFealtyFromStanding, allianceFealtyFromTiles, diplomacyTermsAreEmpty, hasLiege, type AllianceFealty, type DiplomacyTerms } from "@border-empires/shared";
import { settleLegacyLieges } from "./social-state-legacy-lieges.js";
import { loadSocialStateInitial } from "./social-state-initial.js";

import { buildUpdatePayloads } from "./social-state-payloads.js";
import { extendTruce, formatTruceTimeLeft, offeredTruceEndsAt, STALE_TRUCE_OFFER, truceExtensionRequestError, truceOfferExpiresAt, truceOfferIsStale } from "./social-truce-extension.js";
import { resolveSocialPlayerByName } from "./social-player-lookup.js";
import { createCombatOfferWithdrawal } from "./social-combat-offer-withdrawal.js";
import { buildSocialSnapshot } from "./social-state-snapshot.js";
import { createSocialAllianceBreaks } from "./social-state-alliance-breaks.js";
import { createDiplomacyHistory, diplomacyActivityCards } from "./social-diplomacy-history.js";
import {
  createSocialOfferCooldowns,
  formatCooldownRemaining,
  OFFER_REJECTED_COOLDOWN_MS,
  type SocialOfferKind
} from "./social-offer-cooldowns.js";

export type {
  SocialActiveTruce,
  SocialAllianceBreak,
  SocialAllianceRequest,
  SocialCompletedAllianceBreak,
  SocialSnapshot,
  SocialState,
  SocialStateInitial,
  SocialStateSink,
  SocialTruceBreakRecord,
  SocialTruceRequest
} from "./social-state-types.js";

export { ALLIANCE_BREAK_NOTICE_MS, COMPLETED_ALLIANCE_BREAK_NOTIFICATION_TTL_MS } from "./social-state-alliance-breaks.js";
// Bounds the per-player truceBreaksByPlayerId list (a season-long, otherwise
// unbounded growable array -- see docs/agents/state-and-persistence-discipline.md).
// A player realistically breaks a handful of truces per season; this caps the
// list to the most recent breaks rather than growing forever.
export const MAX_TRUCE_BREAKS_PER_PLAYER = 20;

export const createSocialState = (options: {
  now?: () => number;
  players?: Array<{ id: string; name: string }>;
  initial?: SocialStateInitial;
  sink?: SocialStateSink;
  resourceTradeOffers?: ResourceTradeOfferStore;
  /** Counter hook: a sweep withdrew a truce offer whose truce changed (social-stale-truce-offers.ts). */
  onStaleTruceOfferDropped?: (drop: StaleTruceOfferDrop) => void;
} = {}): SocialState => {
  const resourceTradeOffers = options.resourceTradeOffers ?? new InMemoryResourceTradeOfferStore();
  const now = options.now ?? (() => Date.now());
  const sink = options.sink;
  const playersById = new Map<string, SocialPlayerRecord>();
  const allianceRequests = new Map<string, SocialAllianceRequest>();
  // Each alliance's recorded fealty by pair (alliance-fealty.ts): bounded by the alliances, dropped when one ends.
  const allianceFealtyByPair = new Map<string, AllianceFealty>();
  let fealtyLookup: SocialFealtyLookup = (a, b) => allianceFealtyFromTiles({ id: a, tiles: undefined }, { id: b, tiles: undefined });
  const allianceBreaksByPair = new Map<string, SocialAllianceBreak>();
  const completedAllianceBreaks = new Map<string, SocialCompletedAllianceBreak>();
  const truceRequests = new Map<string, SocialTruceRequest>();
  const trucesByPair = new Map<string, SocialActiveTruce>();
  const truceLockoutUntilByPlayerId = new Map<string, number>();
  const truceBreaksByPlayerId = new Map<string, SocialTruceBreakRecord[]>();
  const offerCooldowns = createSocialOfferCooldowns(now, options.initial?.offerCooldowns);
  const diplomacyHistory = createDiplomacyHistory(now, { initial: options.initial?.diplomacyHistory, save: sink?.saveDiplomacyHistory, nameOf: (playerId) => playersById.get(playerId)?.name });
  // Offers whose terms the simulation is paying out right now (beginSettlement).
  const settlingRequestIds = new Set<string>();
  // Players still showing a truce offer the server dropped on its own (see
  // takeStaleOfferSync). Holds player ids only and is emptied on every flush.
  const staleOfferPlayerIds = new Set<string>();
  // The line each such sender gets with that flush; one per player, emptied with it.
  const staleOfferNoticeByPlayerId = new Map<string, string>();
  const settlingError: SocialActionResult = { ok: false, code: "OFFER_SETTLING", message: "That offer is being settled right now." };
  const fealtyField = (fealty: AllianceFealty | undefined): { fealty?: AllianceFealty } => (fealty ? { fealty } : {});
  const termsField = (terms: DiplomacyTerms | undefined): { terms?: DiplomacyTerms } => (terms && !diplomacyTermsAreEmpty(terms) ? { terms } : {});
  const startOfferCooldown = (kind: SocialOfferKind, fromPlayerId: string, toPlayerId: string, durationMs: number): void => {
    const cooldown = offerCooldowns.start(kind, fromPlayerId, toPlayerId, durationMs);
    sink?.saveOfferCooldown(cooldown);
  };
  const offerCooldownError = (kind: SocialOfferKind, fromPlayerId: string, target: SocialPlayerRecord): SocialActionResult | undefined => {
    const remainingMs = offerCooldowns.remainingMs(kind, fromPlayerId, target.id);
    if (remainingMs <= 0) return undefined;
    const code = kind === "truce" ? "TRUCE_OFFER_COOLDOWN" : "ALLIANCE_OFFER_COOLDOWN";
    return { ok: false, code, message: `You can offer ${target.name} ${kind === "truce" ? "a truce" : "fealty"} again in ${formatCooldownRemaining(remainingMs)}.` };
  };

  const ensurePlayer = (playerId: string, fallbackName?: string): SocialPlayerRecord => {
    const existing = playersById.get(playerId);
    if (existing) return existing;
    const created: SocialPlayerRecord = {
      id: playerId,
      name: fallbackName ?? playerId,
      allies: new Set<string>()
    };
    playersById.set(playerId, created);
    return created;
  };

  const resolveByName = (playerName: string): SocialPlayerRecord | undefined => resolveSocialPlayerByName(playersById, playerName);

  // Houses bound by fealty keep no truce or truce offer between them (social-bonded-truce.ts).
  const dropBondedTrucesNow = createBondedTruceDropper({
    playersById,
    truceRequests,
    trucesByPair,
    settlingRequestIds,
    sink,
    stalePlayerIds: staleOfferPlayerIds,
    onTruceEnded: (truce) => diplomacyHistory.recordPair(truce.playerAId, truce.playerBId, "TRUCE_ENDED", now())
  });

  const dropStaleTruceOffers = createStaleTruceOfferDropper({
    now, truceRequests, trucesByPair, settlingRequestIds, sink, stalePlayerIds: staleOfferPlayerIds,
    noticeByPlayerId: staleOfferNoticeByPlayerId, onDropped: options.onStaleTruceOfferDropped
  });
  const sweepExpired = createSocialSweep({
    now, sink, truceRequests, trucesByPair, completedAllianceBreaks, truceLockoutUntilByPlayerId, settlingRequestIds, staleOfferPlayerIds,
    startExpiredOfferCooldown: (fromPlayerId, toPlayerId, durationMs) => startOfferCooldown("truce", fromPlayerId, toPlayerId, durationMs),
    onTruceOfferExpired: (request) => diplomacyHistory.recordPair(request.fromPlayerId, request.toPlayerId, "TRUCE_OFFER_EXPIRED", request.expiresAt, { durationHours: request.durationHours, byPlayerId: request.fromPlayerId }),
    onTruceEnded: (truce) => diplomacyHistory.recordPair(truce.playerAId, truce.playerBId, "TRUCE_ENDED", truce.endsAt),
    extraSweeps: [() => offerCooldowns.sweep(), () => dropBondedTrucesNow() > 0, () => dropStaleTruceOffers() > 0]
  });

  const forcedTruces = createForcedTruces({ now, playersById, trucesByPair, ...(options.initial?.forcedTruceCooldowns ? { initial: options.initial.forcedTruceCooldowns } : {}), sink, ok: (ids, announcement) => ok(ids, announcement), onForced: (actorId, targetId, truce) => diplomacyHistory.recordPair(actorId, targetId, "TRUCE_STARTED", truce.startedAt, { durationHours: Math.round((truce.endsAt - truce.startedAt) / 3_600_000), endsAt: truce.endsAt, court: true }) });

  const snapshotForPlayer = (playerId: string): SocialSnapshot => {
    sweepExpired();
    const snapshot = buildSocialSnapshot(
      { forcedTruceCooldownUntil: forcedTruces.cooldownUntil(playerId), now, playersById, allianceRequests, allianceFealtyByPair, allianceBreaksByPair, completedAllianceBreaks, truceRequests, trucesByPair, truceBreaksByPlayerId, offerCooldowns },
      ensurePlayer(playerId)
    );
    const offers = resourceTradeOffers.rows(now()).filter(row => row.fromPlayerId === playerId || row.toPlayerId === playerId);
    return offers.length ? { ...snapshot, resourceTradeOffers: offers } : snapshot;
  };

  const updatePayloadsFor = (
    playerIds: string[],
    truceAnnouncementByPlayerId?: Partial<Record<string, string>>,
    allianceAnnouncementByPlayerId?: Partial<Record<string, string>>
  ): Map<string, unknown[]> => buildUpdatePayloads(playerIds, snapshotForPlayer, truceAnnouncementByPlayerId, allianceAnnouncementByPlayerId);

  const ok = (playerIds: string[], announcementByPlayerId?: Partial<Record<string, string>>): SocialSyncResult => ({
    ok: true,
    notifyPlayerIds: playerIds,
    payloadsByPlayerId: updatePayloadsFor(playerIds, announcementByPlayerId)
  });

  const allianceBreaks = createSocialAllianceBreaks({
    now, sink, playersById, ensurePlayer, allianceBreaksByPair, completedAllianceBreaks, allianceFealtyByPair, sweepExpired, updatePayloadsFor
  });

  for (const player of options.players ?? []) ensurePlayer(player.id, player.name);

  if (options.initial) {
    loadSocialStateInitial(options.initial, {
      ensurePlayer, allianceRequests, allianceFealtyByPair, allianceBreaksByPair, completedAllianceBreaks, truceRequests,
      trucesByPair, truceLockoutUntilByPlayerId, truceBreaksByPlayerId, maxTruceBreaksPerPlayer: MAX_TRUCE_BREAKS_PER_PLAYER
    });
  }

  return {
    registerPlayer(playerId, name) {
      ensurePlayer(playerId, name).name = name;
      sink?.upsertPlayer(playerId, name);
    },
    renamePlayer(playerId, name) {
      ensurePlayer(playerId, name).name = name;
      sink?.upsertPlayer(playerId, name);
      for (const request of allianceRequests.values()) {
        if (request.fromPlayerId === playerId) request.fromName = name;
        if (request.toPlayerId === playerId) request.toName = name;
        if (request.fromPlayerId === playerId || request.toPlayerId === playerId) {
          sink?.saveAllianceRequest(request);
        }
      }
      for (const request of truceRequests.values()) {
        if (request.fromPlayerId === playerId) request.fromName = name;
        if (request.toPlayerId === playerId) request.toName = name;
        if (request.fromPlayerId === playerId || request.toPlayerId === playerId) {
          sink?.saveTruceRequest(request);
        }
      }
    },
    resourceTradeOffers,
    snapshotForPlayer,
    syncPlayers(playerIds, announcementByPlayerId) {
      return ok(playerIds, announcementByPlayerId);
    },
    requestAlliance(fromPlayerId, targetPlayerName, offerOptions) {
      sweepExpired();
      const actor = ensurePlayer(fromPlayerId);
      const target = offerOptions?.targetPlayerId ? playersById.get(offerOptions.targetPlayerId) : resolveByName(targetPlayerName);
      if (!target || target.id === fromPlayerId) return { ok: false, code: "ALLIANCE_TARGET", message: "target not found" };
      if (actor.allies.has(target.id)) return { ok: false, code: "ALLIANCE_EXISTS", message: "already allied" };
      const existingRequest = findAllianceRequestBetweenPlayers(allianceRequests.values(), actor.id, target.id);
      if (existingRequest) {
        const message =
          existingRequest.fromPlayerId === actor.id ? "fealty offer already pending" : "that player already sent you a fealty offer";
        return { ok: false, code: "ALLIANCE_REQUEST_PENDING", message };
      }
      const allianceCooldownError = offerCooldownError("alliance", actor.id, target);
      if (allianceCooldownError) return allianceCooldownError;
      const request: SocialAllianceRequest = {
        id: crypto.randomUUID(),
        fromPlayerId: actor.id,
        toPlayerId: target.id,
        createdAt: now(),
        fromName: actor.name,
        toName: target.name,
        ...termsField(offerOptions?.terms),
        ...(offerOptions?.note ? { note: offerOptions.note } : {}),
        // The side the sender's button showed; an offer naming none gets its liege from sizes. Never equals.
        fealty: offerOptions?.fealtyStanding ? allianceFealtyFromStanding(offerOptions.fealtyStanding, actor.id, target.id) : fealtyLookup(actor.id, target.id)
      };
      allianceRequests.set(request.id, request);
      sink?.saveAllianceRequest(request);
      diplomacyHistory.recordPair(actor.id, target.id, "ALLIANCE_OFFERED", request.createdAt, { byPlayerId: actor.id, ...fealtyField(request.fealty), ...(request.note ? { note: request.note } : {}) });
      const payloads = updatePayloadsFor([actor.id, target.id]);
      payloads.get(actor.id)?.push({ type: "ALLIANCE_REQUESTED", request, targetName: target.name });
      payloads.get(target.id)?.push({ type: "ALLIANCE_REQUEST_INCOMING", request, fromName: actor.name });
      return { ok: true, notifyPlayerIds: [actor.id, target.id], payloadsByPlayerId: payloads };
    },
    acceptAlliance(playerId, requestId, announcementByPlayerId) {
      sweepExpired();
      const request = allianceRequests.get(requestId);
      if (!request || request.toPlayerId !== playerId) return { ok: false, code: "ALLIANCE_REQUEST_INVALID", message: "request invalid" };
      const actor = ensurePlayer(playerId);
      const from = playersById.get(request.fromPlayerId);
      if (!from) {
        allianceRequests.delete(requestId);
        sink?.deleteAllianceRequest(requestId);
        return { ok: false, code: "ALLIANCE_REQUEST_INVALID", message: "request sender offline/unknown" };
      }
      // The bond keeps the liege its offer was sent with; an offer stored without one gets one now, for good.
      const fealty = hasLiege(request.fealty) ? request.fealty : fealtyLookup(from.id, actor.id);
      if (sink?.commitAcceptedAlliance) sink.commitAcceptedAlliance(requestId, actor.id, from.id, now(), fealty);
      else { sink?.addAlliance(actor.id, from.id, now(), fealty); sink?.deleteAllianceRequest(requestId); sink?.removeCompletedAllianceBreak(actor.id, from.id); }
      actor.allies.add(from.id);
      from.allies.add(actor.id);
      allianceFealtyByPair.set(pairKey(actor.id, from.id), { ...fealty });
      diplomacyHistory.recordPair(actor.id, from.id, "ALLIANCE_FORMED", now(), { byPlayerId: actor.id, ...fealtyField(fealty) });
      allianceRequests.delete(requestId);
      completedAllianceBreaks.delete(pairKey(actor.id, from.id));
      settlingRequestIds.delete(requestId);
      dropBondedTrucesNow();
      const notifyPlayerIds = [actor.id, from.id];
      return { ok: true, notifyPlayerIds, payloadsByPlayerId: updatePayloadsFor(notifyPlayerIds, undefined, acceptedAllianceAnnouncements(from, actor, announcementByPlayerId, fealty)) };
    },
    rejectAlliance(playerId, requestId, options) {
      sweepExpired();
      const request = allianceRequests.get(requestId);
      if (!request || request.toPlayerId !== playerId) return { ok: false, code: "ALLIANCE_REQUEST_INVALID", message: "request invalid" };
      if (request.settlementPhase || settlingRequestIds.has(requestId)) return settlingError;
      allianceRequests.delete(requestId);
      sink?.deleteAllianceRequest(requestId);
      if (options?.recordDecline !== false) diplomacyHistory.recordPair(playerId, request.fromPlayerId, "ALLIANCE_DECLINED", now(), { byPlayerId: playerId, ...fealtyField(request.fealty) });
      if (options?.startCooldown !== false) startOfferCooldown("alliance", request.fromPlayerId, request.toPlayerId, OFFER_REJECTED_COOLDOWN_MS);
      if (options?.waiveOwnCooldown) startOfferCooldown(options.waiveOwnCooldown, playerId, request.fromPlayerId, 0);
      const notifyPlayerIds = [playerId, request.fromPlayerId];
      return { ok: true, notifyPlayerIds, payloadsByPlayerId: updatePayloadsFor(notifyPlayerIds, undefined, declinedOfferAnnouncements(request, playersById.get(playerId)?.name ?? playerId, options?.announcementByPlayerId)) };
    },
    cancelAlliance(playerId, requestId, announcementByPlayerId) {
      sweepExpired();
      const request = allianceRequests.get(requestId);
      if (!request || request.fromPlayerId !== playerId) return { ok: false, code: "ALLIANCE_REQUEST_INVALID", message: "request invalid" };
      if (request.settlementPhase || settlingRequestIds.has(requestId)) return settlingError;
      allianceRequests.delete(requestId);
      sink?.deleteAllianceRequest(requestId);
      startOfferCooldown("alliance", request.fromPlayerId, request.toPlayerId, OFFER_REJECTED_COOLDOWN_MS);
      const notifyPlayerIds = [playerId, request.toPlayerId];
      return { ok: true, notifyPlayerIds, payloadsByPlayerId: updatePayloadsFor(notifyPlayerIds, undefined, announcementByPlayerId) };
    },
    ...allianceBreaks,
    resetAfcCampaign: () => { resourceTradeOffers.clear(); diplomacyHistory.reset(); return forcedTruces.reset(); },
    forceTruce: (playerId, targetPlayerId) => { sweepExpired(); return forcedTruces.force(playerId, targetPlayerId); },
    requestTruce(fromPlayerId, targetPlayerName, durationHours, offerOptions) {
      sweepExpired();
      const actor = ensurePlayer(fromPlayerId);
      const target = offerOptions?.targetPlayerId ? playersById.get(offerOptions.targetPlayerId) : resolveByName(targetPlayerName);
      if (!target || target.id === fromPlayerId || target.id.startsWith("barbarian")) {
        return { ok: false, code: "TRUCE_TARGET", message: "target not found" };
      }
      const bondedError = bondedTruceError(playersById, actor.id, target.id);
      if (bondedError) return bondedError;
      if (playerIsTruceLockedOut(actor.id, truceLockoutUntilByPlayerId, now())) {
        return { ok: false, code: "TRUCE_LOCKED_OUT", message: "you broke a truce recently and cannot request a new truce yet" };
      }
      // During a truce the offer extends it, within the cap on how far ahead a truce may run.
      const runningTruce = activeTruceBetween(actor.id, target.id, trucesByPair, now());
      const extensionError = truceExtensionRequestError(runningTruce, durationHours, now());
      if (extensionError) return extensionError;
      // A stale offer was withdrawn by the sweep above; one being refunded doesn't block (social-stale-truce-offers.ts).
      if (pendingTruceOfferBetween(truceRequests.values(), actor.id, target.id)) {
        return { ok: false, code: "TRUCE_REQUEST_PENDING", message: "a truce offer is already pending" };
      }
      const truceCooldownError = offerCooldownError("truce", actor.id, target);
      if (truceCooldownError) return truceCooldownError;
      const request: SocialTruceRequest = {
        id: crypto.randomUUID(),
        fromPlayerId: actor.id,
        toPlayerId: target.id,
        createdAt: now(),
        expiresAt: truceOfferExpiresAt({ createdAt: now(), durationHours, extendsTruce: Boolean(runningTruce) }, now() + TRUCE_REQUEST_TTL_MS),
        durationHours,
        fromName: actor.name,
        toName: target.name,
        ...termsField(offerOptions?.terms),
        ...(offerOptions?.note ? { note: offerOptions.note } : {}),
        ...(runningTruce ? { extendsTruce: true as const } : {})
      };
      truceRequests.set(request.id, request);
      sink?.saveTruceRequest(request);
      diplomacyHistory.recordPair(actor.id, target.id, "TRUCE_OFFERED", request.createdAt, { durationHours, byPlayerId: actor.id, ...(request.note ? { note: request.note } : {}) });
      const payloads = updatePayloadsFor([actor.id, target.id]);
      payloads.get(actor.id)?.push({ type: "TRUCE_REQUESTED", request, targetName: target.name });
      payloads.get(target.id)?.push({ type: "TRUCE_REQUEST_INCOMING", request, fromName: actor.name });
      return { ok: true, notifyPlayerIds: [actor.id, target.id], payloadsByPlayerId: payloads };
    },
    acceptTruce(playerId, requestId, announcementByPlayerId) {
      sweepExpired();
      const request = truceRequests.get(requestId);
      // A settling offer may pass its stored expiry while the simulation pays out; it still completes.
      // A new truce whose window closed is refused even then, so a paid accept is refunded.
      const windowClosed = request && !request.extendsTruce && offeredTruceEndsAt(request) <= now();
      if (!request || request.toPlayerId !== playerId || windowClosed || (request.expiresAt < now() && !settlingRequestIds.has(requestId))) {
        return { ok: false, code: "TRUCE_REQUEST_INVALID", message: "request invalid or expired" };
      }
      settlingRequestIds.delete(requestId);
      const actor = ensurePlayer(playerId);
      const from = playersById.get(request.fromPlayerId);
      if (!from) {
        if (!request.settlementPhase) {
          truceRequests.delete(requestId);
          sink?.deleteTruceRequest(requestId);
        }
        return { ok: false, code: "TRUCE_REQUEST_INVALID", message: "request sender offline/unknown" };
      }
      // An offer paid for before the Houses swore fealty is refused here, so its payment is refunded.
      const bondedError = bondedTruceError(playersById, actor.id, from.id);
      if (bondedError) return bondedError;
      if (
        playerIsTruceLockedOut(actor.id, truceLockoutUntilByPlayerId, now()) ||
        playerIsTruceLockedOut(from.id, truceLockoutUntilByPlayerId, now())
      ) {
        if (!request.settlementPhase) {
          truceRequests.delete(requestId);
          sink?.deleteTruceRequest(requestId);
        }
        staleOfferPlayerIds.add(from.id);
        return { ok: false, code: "TRUCE_LOCKED_OUT", message: "one player broke a truce recently and is locked out" };
      }
      // An extension extends the running truce (capped); an offer whose truce changed since is refused.
      const running = activeTruceBetween(actor.id, from.id, trucesByPair, now());
      if (truceOfferIsStale(request, running)) {
        if (!request.settlementPhase) {
          truceRequests.delete(requestId);
          sink?.deleteTruceRequest(requestId);
        }

        staleOfferPlayerIds.add(from.id);
        return STALE_TRUCE_OFFER;
      }
      const truce: SocialActiveTruce = running
        ? extendTruce(running, request.durationHours, now())
        : {
            playerAId: actor.id < from.id ? actor.id : from.id,
            playerBId: actor.id < from.id ? from.id : actor.id,
            // The clock started when the truce was offered (offeredTruceEndsAt).
            startedAt: request.createdAt,
            endsAt: offeredTruceEndsAt(request),
            createdByPlayerId: from.id
          };
      if (sink?.commitAcceptedTruce) sink.commitAcceptedTruce(requestId, truce);
      else { sink?.saveActiveTruce(truce); sink?.deleteTruceRequest(requestId); }
      truceRequests.delete(requestId);
      trucesByPair.set(pairKey(actor.id, from.id), truce);
      // Logs the hours actually added: extendTruce caps the total; a new truce runs from its offer.
      const addedHours = running ? Math.round((truce.endsAt - running.endsAt) / 3_600_000) : Math.max(1, Math.round((truce.endsAt - now()) / 3_600_000));
      if (addedHours > 0) diplomacyHistory.recordPair(actor.id, from.id, running ? "TRUCE_EXTENDED" : "TRUCE_STARTED", now(), { durationHours: addedHours, endsAt: truce.endsAt, byPlayerId: actor.id });
      const announcement = running
        ? `${actor.name} and ${from.name} extended their truce by ${request.durationHours}h.`
        : `${actor.name} and ${from.name} agreed to a ${request.durationHours}h truce, counted from the offer: ${formatTruceTimeLeft(truce.endsAt - now())} left.`;
      return ok([actor.id, from.id], announcementByPlayerId ?? { [actor.id]: announcement, [from.id]: announcement });
    },
    rejectTruce(playerId, requestId, options) {
      sweepExpired();
      const request = truceRequests.get(requestId);
      if (!request || request.toPlayerId !== playerId || request.expiresAt < now()) {
        return { ok: false, code: "TRUCE_REQUEST_INVALID", message: "request invalid or expired" };
      }
      if (request.settlementPhase || settlingRequestIds.has(requestId)) return settlingError;
      truceRequests.delete(requestId);
      sink?.deleteTruceRequest(requestId);
      if (options?.recordDecline !== false) diplomacyHistory.recordPair(playerId, request.fromPlayerId, "TRUCE_DECLINED", now(), { byPlayerId: playerId, durationHours: request.durationHours });
      if (options?.startCooldown !== false) startOfferCooldown("truce", request.fromPlayerId, request.toPlayerId, OFFER_REJECTED_COOLDOWN_MS);
      if (options?.waiveOwnCooldown) startOfferCooldown(options.waiveOwnCooldown, playerId, request.fromPlayerId, 0);
      return ok([playerId, request.fromPlayerId], declinedOfferAnnouncements(request, playersById.get(playerId)?.name ?? playerId, options?.announcementByPlayerId));
    },
    cancelTruce(playerId, requestId, announcementByPlayerId) {
      sweepExpired();
      const request = truceRequests.get(requestId);
      if (!request || request.fromPlayerId !== playerId || request.expiresAt < now()) {
        return { ok: false, code: "TRUCE_REQUEST_INVALID", message: "request invalid or expired" };
      }
      if (request.settlementPhase || settlingRequestIds.has(requestId)) return settlingError;
      truceRequests.delete(requestId);
      sink?.deleteTruceRequest(requestId);
      startOfferCooldown("truce", request.fromPlayerId, request.toPlayerId, OFFER_REJECTED_COOLDOWN_MS);
      return ok([playerId, request.toPlayerId], announcementByPlayerId);
    },
    breakTruce(playerId, targetPlayerId) {
      sweepExpired();
      const actor = ensurePlayer(playerId);
      const target = playersById.get(targetPlayerId);
      const truce = target ? activeTruceBetween(actor.id, target.id, trucesByPair, now()) : undefined;
      if (!target || !truce) return { ok: false, code: "TRUCE_BREAK_INVALID", message: "no active truce with target" };
      if (truce.origin === "court") return { ok: false, code: "COURT_TRUCE_BINDING", message: "a Court armistice cannot be broken before it expires" };
      trucesByPair.delete(pairKey(actor.id, target.id));
      sink?.removeActiveTruce(actor.id, target.id);
      const lockoutUntil = now() + TRUCE_BREAK_LOCKOUT_MS;
      truceLockoutUntilByPlayerId.set(actor.id, lockoutUntil); sink?.saveTruceLockout(actor.id, lockoutUntil);
      const breakRecord: SocialTruceBreakRecord = { targetPlayerId: target.id, targetPlayerName: target.name, brokenAt: now() };
      const breaks = truceBreaksByPlayerId.get(actor.id) ?? [];
      breaks.push(breakRecord);
      if (breaks.length > MAX_TRUCE_BREAKS_PER_PLAYER) breaks.splice(0, breaks.length - MAX_TRUCE_BREAKS_PER_PLAYER);
      truceBreaksByPlayerId.set(actor.id, breaks);
      sink?.saveTruceBreak(actor.id, breakRecord);
      diplomacyHistory.recordPair(actor.id, target.id, "TRUCE_BROKEN", breakRecord.brokenAt, { byPlayerId: actor.id });
      const announcement = `${actor.name} broke the truce with ${target.name} early and is locked out of new truces for 24h.`;
      return ok([actor.id, target.id], { [actor.id]: announcement, [target.id]: `${actor.name} broke the truce with ${target.name}.` });
    },
    ...createSocialOfferSettlementState({ allianceRequests, truceRequests, settlingRequestIds, now, sweepExpired, sink, updates: ids => ok(ids),
      validateTruceOffer: request => bondedTruceError(playersById, request.fromPlayerId, request.toPlayerId)
        ?? (truceOfferIsStale(request, activeTruceBetween(request.fromPlayerId, request.toPlayerId, trucesByPair, now())) ? STALE_TRUCE_OFFER : undefined) }),
    playerNameOf: (playerId) => playersById.get(playerId)?.name ?? playerId,
    truceLockoutUntil: (playerId) => playerIsTruceLockedOut(playerId, truceLockoutUntilByPlayerId, now()) ? (truceLockoutUntilByPlayerId.get(playerId) ?? 0) : 0,
    resolvePlayerByName: (playerName) => {
      const player = resolveByName(playerName);
      return player ? { id: player.id, name: player.name } : undefined;
    },
    resolvePlayerById: (playerId) => {
      const player = playersById.get(playerId);
      return player ? { id: player.id, name: player.name } : undefined;
    },
    takeStaleOfferSync() {
      sweepExpired();
      if (staleOfferPlayerIds.size === 0) return undefined;
      const playerIds = [...staleOfferPlayerIds];
      const notices = Object.fromEntries(staleOfferNoticeByPlayerId);
      staleOfferPlayerIds.clear();
      staleOfferNoticeByPlayerId.clear();
      return ok(playerIds, notices);
    },
    diplomacyActivityCards: (playerId, from, to) => (sweepExpired(), diplomacyActivityCards(diplomacyHistory.cardsFor(playerId, from, to), completedAllianceBreaks.values(), playerId, playersById, from, to)),
    withdrawTruceOffersOnCombat: createCombatOfferWithdrawal({ truceRequests, settlingRequestIds, sink, playersById, ok }),
    activeTruceEndsAt: (playerAId, playerBId) => activeTruceBetween(playerAId, playerBId, trucesByPair, now())?.endsAt,
    activeTrucePairs: () => (sweepExpired(), [...trucesByPair.values()].map((truce): [string, string] => [truce.playerAId, truce.playerBId])),
    activeTruces: () => (sweepExpired(), [...trucesByPair.values()].map((truce) => ({ ...truce }))),
    setFealtyLookup: (lookup) => { fealtyLookup = lookup; },
    settleLegacyLieges: (lookup) => settleLegacyLieges({ playersById, allianceFealtyByPair, allianceRequests, sink }, lookup),
    allianceLiege: (a, b) => (playersById.get(a)?.allies.has(b) ? (allianceFealtyByPair.get(pairKey(a, b))?.liegePlayerId ?? undefined) : undefined),
    alliancePairs: () => [...playersById.values()].flatMap((player) => [...player.allies].filter((allyId) => player.id < allyId).map((allyId): [string, string] => [player.id, allyId]))
  };
};
