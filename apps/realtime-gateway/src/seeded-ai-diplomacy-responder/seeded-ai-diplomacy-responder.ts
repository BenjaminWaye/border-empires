import { aiEnvoyQuotes, type AiEnvoyQuotes } from "../ai-envoy/ai-envoy-quotes.js";
import {
  aiCounterOffer,
  emptyDiplomacyTerms,
  evaluateAiOffer,
  extensionPricing,
  swapDiplomacyTerms,
  truceNeedsTownReturn,
  describeDiplomacyTermsForRecipient,
  fealtyStandingOfSender,
  hasLiege,
  type AllianceFealty,
  type DiplomacyTerms
} from "@border-empires/shared";
import { aiIsLiegeOf, evaluationForFealtySide } from "../ai-diplomacy-stance/ai-fealty-side.js";
import { fealtyAnswerLines } from "../alliance-fealty/fealty-answer-lines.js";
import type { AiDiplomacySnapshot } from "../ai-diplomacy-stance/ai-diplomacy-stance-input.js";

import { evaluateAiDiplomacy, type AiDiplomacyContextSource } from "../ai-diplomacy-stance/ai-diplomacy-evaluation.js";
import type { SocialAllianceRequest, SocialOfferOptions, SocialTruceRequest } from "../social-state/social-state-types.js";
import { aiTruceCounters, type AiTruceCounters } from "../ai-truce-counters/ai-truce-counters.js";
import { createKeyedSerialQueue } from "./keyed-serial-queue.js";
import { addAiTruceAcceptFailureNotice, aiTruceAcceptFailureIsNews } from "./ai-truce-accept-failure.js";

const extractRequestFromPayloads = <T>(payloadsByPlayerId: Map<string, unknown[]>, playerId: string, payloadType: string): T | undefined => {
  for (const payload of payloadsByPlayerId.get(playerId) ?? []) {
    if (!payload || typeof payload !== "object") continue;
    const typed = payload as { type?: unknown; request?: unknown };
    if (typed.type !== payloadType || !typed.request || typeof typed.request !== "object") continue;
    return typed.request as T;
  }
  return undefined;
};

export const extractTruceRequestFromPayloads = (payloadsByPlayerId: Map<string, unknown[]>, playerId: string): SocialTruceRequest | undefined =>
  extractRequestFromPayloads<SocialTruceRequest>(payloadsByPlayerId, playerId, "TRUCE_REQUESTED");

export const extractAllianceRequestFromPayloads = (
  payloadsByPlayerId: Map<string, unknown[]>,
  playerId: string
): SocialAllianceRequest | undefined => extractRequestFromPayloads<SocialAllianceRequest>(payloadsByPlayerId, playerId, "ALLIANCE_REQUESTED");

// Wraps an async per-key lookup with a short TTL cache, keyed by argument.
// Without this, a burst of offers targeting the same socket-less seeded AI
// (or several offers to different AI targets in a short window) each pay a
// full subscribe/unsubscribe round trip to the simulation just to read one
// snapshot -- caching the in-flight/resolved promise for a few seconds
// collapses that burst into one round trip per AI without meaningfully
// staling the reading the decision uses.
export const memoizeWithTtl = <T>(fn: (key: string) => Promise<T>, ttlMs: number): ((key: string) => Promise<T>) => {
  const cache = new Map<string, { value: Promise<T>; expiresAt: number }>();
  return (key: string): Promise<T> => {
    const now = Date.now();
    const cached = cache.get(key);
    if (cached && cached.expiresAt > now) return cached.value;
    // Expired entries are dropped as new keys arrive, so the map stays bounded
    // by the number of AIs touched within one TTL window.
    for (const [cachedKey, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(cachedKey);
    }
    const value = fn(key);
    cache.set(key, { value, expiresAt: now + ttlMs });
    return value;
  };
};

type SocialActionResult =
  | { ok: true; notifyPlayerIds: string[]; payloadsByPlayerId: Map<string, unknown[]> }
  | { ok: false; code: string; message: string };

type Announcements = Partial<Record<string, string>>;

export type SeededAiDiplomacyResponderDeps = {
  seededAiPlayerIds: ReadonlySet<string>;
  // A real-time fetch of the AI's current player state, not a cache lookup:
  // seeded AI players almost never have a live socket (see hasLiveSocket
  // below), so the gateway never has a cached subscription snapshot for
  // them -- this must pull live state straight from the simulation (e.g. via
  // playerSubscriptions.ensureSubscribed), or the decision never reflects
  // real battle losses.
  fetchPlayerSnapshot: (playerId: string) => Promise<AiDiplomacySnapshot | undefined>;
  /** The requester is online (they just sent the offer); prefer their cached snapshot. */
  requesterSnapshot: (playerId: string) => Promise<AiDiplomacySnapshot | undefined>;
  /** Grudges and memory for the pair (truce breaks, fights, past deals). */
  diplomacyContext: AiDiplomacyContextSource;
  // A seeded-AI identity that a human has actually claimed with a live
  // socket is no longer AI-controlled for social decisions -- the human
  // decides their own offers. Without this, the auto-responder can race a
  // human's own ACCEPT/REJECT and resolve the request first.
  hasLiveSocket: (playerId: string) => boolean;
  /** Pays out any terms in the simulation before recording (diplomacy-offer-acceptance.ts). */
  acceptTruce: (playerId: string, requestId: string, announcementByPlayerId?: Announcements) => Promise<SocialActionResult>;
  rejectTruce: (playerId: string, requestId: string, options?: { announcementByPlayerId?: Announcements; startCooldown?: boolean; recordDecline?: boolean }) => SocialActionResult;
  acceptAlliance: (playerId: string, requestId: string, announcementByPlayerId?: Announcements) => Promise<SocialActionResult>;
  rejectAlliance: (playerId: string, requestId: string, options?: { announcementByPlayerId?: Announcements; startCooldown?: boolean; recordDecline?: boolean }) => SocialActionResult;
  /** The AI's counter-offer goes back to the requester as a fresh offer from the AI. */
  requestTruce: (fromPlayerId: string, targetPlayerName: string, durationHours: 12 | 24, options?: SocialOfferOptions) => SocialActionResult;
  requestAlliance: (fromPlayerId: string, targetPlayerName: string, options?: SocialOfferOptions) => SocialActionResult;
  syncPlayers: (playerIds: string[]) => { payloadsByPlayerId: Map<string, unknown[]> };
  fanoutPlayerPayloads: (payloadsByPlayerId: Map<string, unknown[]>) => void;
  recordGatewayEvent: (level: "info" | "warn" | "error", event: string, payload?: Record<string, unknown>) => void;
  // The gateway's normal ACCEPT handlers sync to the simulation before
  // fanning out payloads; this auto-responder must do the same or AI truces
  // and alliances silently fail to block combat/observatory actions.
  syncTruceToSimulation: (input: { playerId: string; targetPlayerId: string; truced: boolean }) => Promise<boolean>;
  syncAllianceToSimulation: (input: { playerId: string; targetPlayerId: string; allied: boolean }) => Promise<boolean>;
  /** The prices on envoy cards, which the House stands by; defaults to the process's own (ai-envoy-quotes.ts). */
  envoyQuotes?: AiEnvoyQuotes;
  /** Defaults to the process's own (ai-truce-counters.ts). */
  truceCounters?: AiTruceCounters;
};

export type SeededAiDiplomacyResponder = {
  maybeAutoRespondToSeededAiTruce: (request: SocialTruceRequest | undefined) => Promise<void>;
  maybeAutoRespondToSeededAiAlliance: (request: SocialAllianceRequest | undefined) => Promise<void>;
};

type OfferKind = "truce" | "alliance";

// "Milo declined your truce offer. Milo fears your strength." The client
// picks the Activity feed tone (warn for a decline) off the word "declined",
// so decline wording must keep it and accept wording must not use it.
export const aiDiplomacyAnnouncements = (
  kind: OfferKind,
  accepted: boolean,
  names: { aiName: string; requesterName: string },
  reason: string,
  durationHours?: number,
  extendsTruce?: boolean,
  /** An alliance (fealty) offer: whether the AI would be liege. Omitted: liege, the one side there was before 2026-11-29. */
  aiIsLiege = true
): { toRequester: string; toAi: string } => {
  if (kind === "alliance") {
    const lines = fealtyAnswerLines({ proposerName: names.requesterName, answererName: names.aiName, answererIsLiege: aiIsLiege, accepted });
    return { toRequester: `${lines.toProposer} ${reason}`, toAi: lines.toAnswerer };
  }
  const offer = `${durationHours ? `${durationHours}h ` : ""}truce${extendsTruce ? " extension" : ""}`;
  if (accepted) {
    return {
      toRequester: `${names.aiName} accepted your ${offer}. ${reason}`,
      toAi: `You accepted ${names.requesterName}'s ${offer}.`
    };
  }
  return {
    toRequester: `${names.aiName} declined your ${offer} offer. ${reason}`,
    toAi: `You declined ${names.requesterName}'s ${offer} offer.`
  };
};

const UNAVAILABLE_REASON = (aiName: string): string => `${aiName} couldn't weigh your offer right now. Try again shortly.`;

type PendingOffer = {
  kind: OfferKind;
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  fromName?: string;
  toName?: string;
  durationHours?: 12 | 24;
  terms?: DiplomacyTerms;
  extendsTruce?: true;
  settlementPhase?: SocialTruceRequest["settlementPhase"];
  /** An alliance offer's liege on record: the AI prices the side it would take. */
  fealty?: AllianceFealty;
};

type Decision =
  | { kind: "accept"; reason: string }
  | { kind: "decline"; reason: string; startCooldown: boolean }
  | { kind: "counter"; reason: string; terms: DiplomacyTerms };

export const createSeededAiDiplomacyResponder = (deps: SeededAiDiplomacyResponderDeps): SeededAiDiplomacyResponder => {
  const decide = (offer: PendingOffer, aiName: string, evaluated: ReturnType<typeof evaluateAiDiplomacy>): Decision => {
    const evaluation = evaluated && offer.kind === "alliance" ? evaluationForFealtySide(evaluated, aiIsLiegeOf(offer.fealty, offer.toPlayerId)) : evaluated;
    if (!evaluation) return { kind: "decline", reason: UNAVAILABLE_REASON(aiName), startCooldown: false };
    const { requesterHoldings, reason } = evaluation;
    // An extension is priced like a new truce, but the AI never pays for one (extensionPricing).
    const pricing = offer.extendsTruce ? extensionPricing(evaluation.pricing) : evaluation.pricing;
    const refusal = offer.kind === "truce" ? evaluation.truceRefusal : evaluation.allianceRefusal;
    const duration = offer.durationHours ?? 12;
    // Refusing because it can still retake its land: one of its towns back buys the truce anyway.
    const townCanBuyIt = offer.kind === "truce" && truceNeedsTownReturn(pricing, duration);
    if (refusal && !townCanBuyIt) return { kind: "decline", reason: refusal, startCooldown: true };
    const terms = offer.terms ?? emptyDiplomacyTerms();
    const verdict = evaluateAiOffer(pricing, offer.kind, duration, terms);
    if (verdict.accepts) return { kind: "accept", reason };
    if (!verdict.accepts && verdict.reason === "aiWontPay") {
      return { kind: "decline", reason: `${aiName} won't pay anything to enter a bond of fealty.`, startCooldown: true };
    }
    const counter = aiCounterOffer(pricing, offer.kind, duration, terms, requesterHoldings);
    if (counter.kind === "counter") return { kind: "counter", reason, terms: counter.terms };
    if (refusal) return { kind: "decline", reason: refusal, startCooldown: true };
    if (counter.kind === "cannotAfford") {
      // Measured against the offer, not the requester's purse: the player chose what to offer, and the
      // holdings the gateway reads can lag theirs (first-15 r2 pt-diplomat: "more than you can offer" with 10 coin in hand).
      const short = verdict.reason === "shortfall" ? verdict.shortfall : counter.shortfall;
      return { kind: "decline", reason: `${reason} ${aiName} wants about ${short} coin more than you offered.`, startCooldown: true };
    }
    return { kind: "decline", reason, startCooldown: true };
  };

  const allianceAnswers = createKeyedSerialQueue();
  // Truce offers being answered right now: the send handler and the proactive tick can both pick up one offer.
  // Bounded: an id leaves as soon as its answer settles.
  const answeringTruceIds = new Set<string>();
  const respond = async (offer: PendingOffer): Promise<void> => {
    if (!deps.seededAiPlayerIds.has(offer.toPlayerId)) return;
    if (deps.hasLiveSocket(offer.toPlayerId)) return;
    const [aiSnapshot, requesterSnapshot, context] = await Promise.all([
      deps.fetchPlayerSnapshot(offer.toPlayerId),
      deps.requesterSnapshot(offer.fromPlayerId).catch(() => undefined),
      deps.diplomacyContext(offer.fromPlayerId, offer.toPlayerId)
    ]);
    // Re-check: the fetches above await real round trips to the simulation,
    // wide enough for a human to claim this identity mid-flight.
    if (deps.hasLiveSocket(offer.toPlayerId)) return;
    const aiName = offer.toName ?? offer.toPlayerId;
    const requesterName = offer.fromName ?? offer.fromPlayerId;
    const evaluation = evaluateAiDiplomacy({
      aiPlayerId: offer.toPlayerId,
      aiName,
      aiSnapshot,
      requesterId: offer.fromPlayerId,
      requesterSnapshot,
      ...context
    });
    if (!evaluation) {
      deps.recordGatewayEvent("warn", "gateway_ai_diplomacy_snapshot_failed", {
        aiPlayerId: offer.toPlayerId,
        fromPlayerId: offer.fromPlayerId,
        kind: offer.kind,
        error: "target snapshot unavailable"
      });
    }
    // Never over a reason the House now has to take no truce at all.
    const quoted = evaluation !== undefined && !evaluation.truceRefusal && offer.kind === "truce" && !offer.extendsTruce && offer.durationHours === 12 && (deps.envoyQuotes ?? aiEnvoyQuotes).honours({
      playerId: offer.fromPlayerId, aiPlayerId: offer.toPlayerId, terms: offer.terms ?? emptyDiplomacyTerms(), lastPlayerAttackAt: context.memory.lastPlayerAttackAt, now: context.now
    });
    const decision: Decision = quoted ? { kind: "accept", reason: `${aiName} keeps to its envoy's price.` } : decide(offer, aiName, evaluation);
    const names = { aiName, requesterName };
    const announce = (accepted: boolean, reason: string): Announcements => {
      const text = aiDiplomacyAnnouncements(offer.kind, accepted, names, reason, offer.durationHours, offer.extendsTruce, aiIsLiegeOf(offer.fealty, offer.toPlayerId));
      return { [offer.fromPlayerId]: text.toRequester, [offer.toPlayerId]: text.toAi };
    };
    // recordDecline false: a counter or a failed payment isn't the AI saying no (no Chronicle decline row).
    const decline = (reason: string, startCooldown: boolean, recordDecline = true): SocialActionResult => {
      const options = { announcementByPlayerId: announce(false, reason), startCooldown, recordDecline };
      return offer.kind === "truce" ? deps.rejectTruce(offer.toPlayerId, offer.id, options) : deps.rejectAlliance(offer.toPlayerId, offer.id, options);
    };

    let response: SocialActionResult;
    let outcome: Decision["kind"] | "settlement_failed" = decision.kind;
    let acceptFailure: string | undefined;
    if (decision.kind === "accept") {
      const announcementByPlayerId = announce(true, decision.reason);
      response =
        offer.kind === "truce"
          ? await deps.acceptTruce(offer.toPlayerId, offer.id, announcementByPlayerId)
          : await deps.acceptAlliance(offer.toPlayerId, offer.id, announcementByPlayerId);
      if (!response.ok && aiTruceAcceptFailureIsNews(offer, response.code)) acceptFailure = response.message;
      // The AI said yes but the payment failed (e.g. the requester spent the
      // coin meanwhile): turn it into a decline that names why, no cooldown.
      if (!response.ok && response.code === "DIPLOMACY_SETTLEMENT_FAILED") {
        outcome = "settlement_failed";
        response = decline(response.message, false, false);
      }
    } else {
      response = decline(decision.reason, decision.kind === "decline" ? decision.startCooldown : true, decision.kind !== "counter");
    }
    if (offer.kind === "truce") {
      (deps.truceCounters ?? aiTruceCounters).increment({
        outcome: response.ok ? outcome : "response_failed",
        stance: evaluation?.stance.kind ?? "UNAVAILABLE",
        front: evaluation?.front ?? "UNAVAILABLE",
        counterparty: deps.seededAiPlayerIds.has(offer.fromPlayerId) ? "ai" : "human"
      });
    }
    if (!response.ok) {
      const synced = deps.syncPlayers([offer.fromPlayerId, offer.toPlayerId]).payloadsByPlayerId;
      // The AI said yes but the truce couldn't be recorded: tell the sender why, not just re-sync.
      const notified = offer.kind === "truce" && acceptFailure !== undefined && addAiTruceAcceptFailureNotice(synced, offer, aiName, acceptFailure);
      deps.recordGatewayEvent("warn", "gateway_ai_diplomacy_response_failed", {
        aiPlayerId: offer.toPlayerId,
        fromPlayerId: offer.fromPlayerId,
        kind: offer.kind,
        outcome,
        code: response.code,
        message: response.message,
        notified
      });
      deps.fanoutPlayerPayloads(synced);
      return;
    }
    if (outcome === "accept" && offer.kind === "truce") {
      await deps.syncTruceToSimulation({ playerId: offer.toPlayerId, targetPlayerId: offer.fromPlayerId, truced: true });
    }
    if (outcome === "accept" && offer.kind === "alliance") {
      await deps.syncAllianceToSimulation({ playerId: offer.toPlayerId, targetPlayerId: offer.fromPlayerId, allied: true });
    }
    deps.recordGatewayEvent("info", "gateway_ai_diplomacy_response", {
      aiPlayerId: offer.toPlayerId,
      fromPlayerId: offer.fromPlayerId,
      kind: offer.kind,
      decision: outcome,
      stance: evaluation?.stance.kind ?? "UNAVAILABLE",
      hasTerms: Boolean(offer.terms),
      ...(offer.extendsTruce ? { extendsTruce: true } : {}),
      ...(offer.durationHours ? { durationHours: offer.durationHours } : {})
    });
    deps.fanoutPlayerPayloads(response.payloadsByPlayerId);
    if (decision.kind === "counter") sendCounterOffer(offer, decision.terms);
  };

  // The counter goes back as the AI's own offer, so the requester accepts or
  // rejects it like any incoming offer. Its terms are from the AI's side.
  const sendCounterOffer = (offer: PendingOffer, requesterTerms: DiplomacyTerms): void => {
    // A counter keeps the offer's liege: the AI is now the sender.
    const side = offer.kind === "alliance" && hasLiege(offer.fealty) ? { fealtyStanding: fealtyStandingOfSender(offer.fealty, offer.toPlayerId) } : {};
    const options: SocialOfferOptions = { targetPlayerId: offer.fromPlayerId, terms: swapDiplomacyTerms(requesterTerms), ...side };
    const counter =
      offer.kind === "truce"
        ? deps.requestTruce(offer.toPlayerId, offer.fromName ?? offer.fromPlayerId, offer.durationHours ?? 12, options)
        : deps.requestAlliance(offer.toPlayerId, offer.fromName ?? offer.fromPlayerId, options);
    deps.recordGatewayEvent(counter.ok ? "info" : "warn", "gateway_ai_diplomacy_counter_offer", {
      aiPlayerId: offer.toPlayerId,
      fromPlayerId: offer.fromPlayerId,
      kind: offer.kind,
      ok: counter.ok,
      terms: describeDiplomacyTermsForRecipient(options.terms, offer.toName ?? offer.toPlayerId),
      ...(counter.ok ? {} : { code: counter.code })
    });
    if (counter.ok) deps.fanoutPlayerPayloads(counter.payloadsByPlayerId);
  };

  return {
    maybeAutoRespondToSeededAiTruce: async (request) => {
      if (!request) return;
      if (answeringTruceIds.has(request.id)) {
        deps.recordGatewayEvent("info", "gateway_ai_truce_answer_already_running", { requestId: request.id, aiPlayerId: request.toPlayerId });
        return;
      }
      answeringTruceIds.add(request.id);
      try {
        await respond({ kind: "truce", ...request });
      } finally {
        answeringTruceIds.delete(request.id);
      }
    },
    // One at a time per requester, so the second answer sees the alliance the
    // first formed (an AI won't be liege to a friend of its enemy, ai-enemy-allies.ts).
    maybeAutoRespondToSeededAiAlliance: async (request) => {
      if (request) await allianceAnswers(request.fromPlayerId, () => respond({ kind: "alliance", ...request }));
    }
  };
};
