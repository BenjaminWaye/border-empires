import { createResourceTradeService } from "../resource-trade/resource-trade-service.js";
import { attackPairFromSimulationEvent, type AttackPairEvent } from "../resource-trade/attack-offer-withdrawal.js";
import { handleAfcCourtMessage } from "../afc-specializations/afc-force-truce-message.js";
import { createProactiveAiDiplomacy } from "../proactive-ai-diplomacy/proactive-ai-diplomacy.js";
import { createProactiveAiResourceTrade } from "../proactive-ai-resource-trade/proactive-ai-resource-trade.js";
import { createAiEnvoyService, type AiEnvoyServiceDeps } from "../ai-envoy/ai-envoy-service.js";
// Wires the ALLIANCE_* / TRUCE_* socket handlers, the trade screen's stance
// query, deal settlement, and the seeded-AI diplomacy responder, extracted out of gateway-app.ts (well over the repo's
// 500-line file-size gate and may not grow further -- see AGENTS.md's
// file-and-type-discipline rule).
import { activeSupplyAgreementCount, nextSupplyAgreementEnd, type ClientMessage } from "@border-empires/shared";
import type { CommandEnvelope, CurrentSeasonSummary, PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import type { PlayerTradeHoldingsResult } from "../sim-client/sim-client-trade-holdings.js";
import type { WebSocket } from "ws";

import { combatFromSimulationEvent, createAiDiplomacyMemory } from "../ai-diplomacy-memory/ai-diplomacy-memory.js";
import { aiPaymentFromDeal } from "../ai-diplomacy-memory/ai-deal-payment.js";
import { atPeaceLookup } from "../ai-diplomacy-stance/ai-last-front.js";
import { atWarFromMemory } from "../ai-diplomacy-stance/ai-diplomacy-opinion.js";
import { createDiplomacyMemoryWriter, type DiplomacyMemoryPersistence } from "../ai-diplomacy-memory/ai-diplomacy-memory-writer.js";
import { dominanceSizingFor, type SeasonSizes } from "../ai-diplomacy-stance/ai-alliance-bloc.js";
import { createAiAllianceReview } from "../ai-diplomacy-stance/ai-alliance-review.js";
import { recheckAiOffer } from "../ai-diplomacy-stance/ai-offer-recheck.js";
import type { AiDiplomacyContext } from "../ai-diplomacy-stance/ai-diplomacy-evaluation.js";
import { requesterAlliesAtWarWithAi } from "../ai-diplomacy-stance/ai-enemy-allies.js";
import { aiDiplomacyGrudges } from "../ai-diplomacy-stance/ai-diplomacy-grudges.js";
import { answerDiplomacyStanceQuery, tradeHoldingsOf } from "../ai-diplomacy-stance/diplomacy-stance-query.js";
import { createHumanTradeState } from "../ai-diplomacy-stance/human-trade-state.js";
import { createSeasonLeaderboardCache, seasonSizesFromSummary } from "../ai-diplomacy-stance/season-leaderboard-cache.js";
import { fealtyLookupFromSizes } from "../alliance-fealty/alliance-fealty-lookup.js";
import { settleLegacyLiegesAtBoot } from "../alliance-fealty/settle-legacy-lieges-at-boot.js";
import { createLiveRequesterSnapshot } from "../ai-diplomacy-stance/requester-live-holdings.js";
import { createAllianceBreakFinalizer } from "../alliance-break-finalizer/alliance-break-finalizer.js";
import { handleAllianceSocketMessage, type AllianceSocketMessageDeps } from "../alliance-socket-messages/alliance-socket-messages.js";
import { rejectCounteredOffer } from "../diplomacy-counter-offer/diplomacy-counter-offer.js";
import { createDiplomacyOfferAcceptance } from "../diplomacy-settlement/diplomacy-offer-acceptance.js";
import { createDiplomacySettlement, type DiplomacySettlement } from "../diplomacy-settlement/diplomacy-settlement.js";
import { offerDiplomacyGift } from "../diplomacy-gift/diplomacy-gift-message.js";
import { createTownGiftValue } from "../diplomacy-gift/town-gift-value.js";
import { createReturnableTownsRead } from "../ai-diplomacy-stance/returnable-towns-read.js";
import { lockedForGuests } from "../guest-diplomacy-lock/guest-diplomacy-lock.js";
import { createSeededAiDiplomacyResponder, memoizeWithTtl } from "../seeded-ai-diplomacy-responder/seeded-ai-diplomacy-responder.js";
import type { SocialState } from "../social-state/social-state.js";
import { withdrawnOfferAnnouncements } from "../social-state/social-state-types.js";
import type { DiplomacyContactGateDeps } from "../diplomacy-contact-gate/diplomacy-contact-gate.js";
import { createSocketContactGate } from "../diplomacy-contact-gate/diplomacy-contact-gate-socket.js";
import { handleTruceSocketMessage, type TruceSocketMessageDeps } from "../truce-socket-messages/truce-socket-messages.js";
import { createTruceEndingEmailNotifier, type TruceEndingEmailNotifierDeps } from "../truce-ending-email/truce-ending-email.js";
import { everTrucedAnAi, onGuideTruceStep, type GuideProgressView } from "../ai-diplomacy-stance/ai-guide-truce-welcome.js";
import type { SendGameplayEmailAlert } from "../gameplay-email-alert/gameplay-email-alert.js";
import { createHouseThreadService, type HouseThreadWiring } from "../house-threads/house-thread-service.js";
import { recordTradeOfferInThread } from "../house-threads/house-thread-offers.js";
import { InMemoryHouseThreadStore } from "../house-threads/house-thread-store.js";

/** Every 10 minutes the memory's size and eviction/prune totals are logged (state-and-persistence-discipline.md). */
const AI_MEMORY_STATS_INTERVAL_MS = 10 * 60_000;

export type DiplomacySocketHandlerDeps = {
  socialState: SocialState;
  aiDiplomacyMemory: DiplomacyMemoryPersistence;
  seededAiPlayerIds: ReadonlySet<string>;
  /** Live sim snapshot for a player, subscribing if needed (playerSubscriptions.ensureSubscribed). */
  ensureSubscribed: (playerId: string) => Promise<PlayerSubscriptionSnapshot>;
  cachedSnapshotForPlayer: (playerId: string) => PlayerSubscriptionSnapshot | undefined;
  hasLiveSocket: (playerId: string) => boolean;
  sendJson: (socket: WebSocket, payload: unknown) => void;
  fanoutPlayerPayloads: (payloadsByPlayerId: Map<string, unknown[]>) => void;
  syncTruceToSimulation: TruceSocketMessageDeps["syncTruceToSimulation"];
  syncAllianceToSimulation: AllianceSocketMessageDeps["syncAllianceToSimulation"];
  recordGatewayEvent: (level: "info" | "warn" | "error", event: string, payload?: Record<string, unknown>) => void;
  sendGameplayEmailAlert: SendGameplayEmailAlert;
  sendAllianceRequestAlert: AllianceSocketMessageDeps["sendAllianceRequestAlert"];
  sendAllianceBreakAlert: AllianceSocketMessageDeps["sendAllianceBreakAlert"];
  sendTruceRequestAlert: TruceSocketMessageDeps["sendTruceRequestAlert"];
  sendTruceEndingAlert: TruceEndingEmailNotifierDeps["sendTruceEndingAlert"];
  /** The player's saved tutorial-guide progress (player profile): an AI welcomes a player on the guide's truce step. */
  guideProgressOf?: (playerId: string) => Promise<GuideProgressView | undefined>;
  /** The sender's cached profile (met set, envoy cards): offers to a House it hasn't met are refused (diplomacy-contact-gate.ts). */
  contactProfileOf?: DiplomacyContactGateDeps["profileOf"];
  onDiplomacyInteraction: (playerId: string, targetPlayerId: string | undefined, kind: "truce" | "alliance") => void;
  gatewayMetrics: { incrementGuestDiplomacyBlockedTotal: () => void };
  /** Already wrapped in the gateway's submit timeout. */
  submitSimulationCommand: (command: CommandEnvelope) => Promise<unknown>;
  /** Where the first-contact cards a player has had are recorded (ai-envoy-service.ts); without it none is sent. */
  aiEnvoyProfiles?: AiEnvoyServiceDeps["profiles"];
  /** A human House's claimed title ("Count") for its first-contact card. */
  aiEnvoyTitleOf?: AiEnvoyServiceDeps["titleOf"];
  isSimulationConnected: () => boolean;
  /** Every competitive player's tile count, from the simulation's cached season summary. */
  /** The simulation's season summary: leaderboard sizes and the world's land count, for the AI alliance-bloc check. */
  simulationReads: {
    getCurrentSeasonSummary: () => Promise<Pick<CurrentSeasonSummary, "overall" | "landTileCount" | "dominanceTilesByPlayerId" | "status" | "seasonId">>;
    /** A player's coin, spare supply and supply agreement count for the deal screen (no full subscribe). */
    getPlayerTradeHoldings: (playerId: string) => Promise<PlayerTradeHoldingsResult | undefined>;
  };
  /** Per-House message threads: the social store's thread and safety stores, and the player funnel's lastSeenAt rows. */
  houseThreads?: HouseThreadWiring;
};

export type DiplomacySocketHandler = {
  tickProactive: () => Promise<void>;
  stopProactive: () => void;
  handleMessage: (
    message: ClientMessage,
    session: { playerId?: string | undefined; isGuest?: boolean | undefined },
    socket: WebSocket
  ) => Promise<boolean>;
  /**
   * Recurring alliance upkeep (call every minute): finalizes break notices
   * whose 24h ran out, has AIs leave alliances they no longer lead
   * (self-throttled to every 5 minutes), and tells both sides of any truce
   * offer that expired or was dropped since the last run, and emails both
   * sides of any truce entering its last hour (truce-ending-email.ts).
   */
  runAllianceMaintenance: () => void;
  /** A new season: AIs forget every player (the store has cleared its rows). */
  resetAiDiplomacyMemory: () => void;
  /** Writes pending AI memory changes now (shutdown). */
  flushAiDiplomacyMemory: () => void;
  /** Routes deal-settlement verdicts and combat (for AI memory) from the simulation event stream. */
  observeSimulationEvent: (event: Parameters<DiplomacySettlement["observe"]>[0] & AttackPairEvent) => void;
};

export const buildDiplomacySocketHandler = (deps: DiplomacySocketHandlerDeps): DiplomacySocketHandler => {
  const { socialState } = deps;
  const settlement = createDiplomacySettlement({
    submitCommand: deps.submitSimulationCommand,
    isSimulationConnected: deps.isSimulationConnected,
    now: () => Date.now(),
    setTimer: (task, delayMs) => {
      const handle = setTimeout(task, delayMs);
      return { clear: () => clearTimeout(handle) };
    },
    recordGatewayEvent: deps.recordGatewayEvent
  });
  const isAi = (playerId: string): boolean => deps.seededAiPlayerIds.has(playerId);
  const threadStore = deps.houseThreads?.store ?? new InMemoryHouseThreadStore();
  const houseThreads = createHouseThreadService({
    store: threadStore, resolvePlayerById: socialState.resolvePlayerById, isAiPlayer: isAi, hasLiveSocket: deps.hasLiveSocket,
    safety: deps.houseThreads?.safety, lastSeen: deps.houseThreads?.lastSeen, isGuestHouse: deps.houseThreads?.isGuestHouse, sendJson: deps.sendJson, fanoutPlayerPayloads: deps.fanoutPlayerPayloads,
    recordGatewayEvent: deps.recordGatewayEvent, now: () => Date.now()
  });
  const truceEndingEmails = createTruceEndingEmailNotifier({
    activeTruces: () => socialState.activeTruces(),
    nameOf: (playerId) => socialState.playerNameOf(playerId),
    isAiPlayer: isAi,
    sendTruceEndingAlert: deps.sendTruceEndingAlert,
    sendGameplayEmailAlert: deps.sendGameplayEmailAlert,
    onBootSkipped: (count) => deps.recordGatewayEvent("info", "gateway_truce_ending_email_boot_skipped", { count })
  });
  const memoryWriter = createDiplomacyMemoryWriter({
    write: deps.aiDiplomacyMemory.write,
    onError: (error, pairs) => deps.recordGatewayEvent("error", "gateway_ai_diplomacy_memory_write_failed", { pairs, error: String(error) })
  });
  const memory = createAiDiplomacyMemory({ now: () => Date.now(), isAi, initial: deps.aiDiplomacyMemory.initial, sink: memoryWriter.sink });
  let memoryStatsAt = 0;
  const maintainMemory = (): void => {
    memory.prune();
    const now = Date.now();
    if (now - memoryStatsAt < AI_MEMORY_STATS_INTERVAL_MS) return;
    memoryStatsAt = now;
    deps.recordGatewayEvent("info", "gateway_ai_diplomacy_memory_stats", { ...memory.stats(), pendingWrites: memoryWriter.pendingCount() });
  };
  const acceptance = createDiplomacyOfferAcceptance({
    socialState,
    settlement,
    onProgress: request => deps.fanoutPlayerPayloads(socialState.syncPlayers([request.fromPlayerId, request.toPlayerId]).payloadsByPlayerId),
    onDiscarded: result => deps.fanoutPlayerPayloads(result.payloadsByPlayerId),
    recordGatewayEvent: deps.recordGatewayEvent,
    // AIs remember deals: repeat truce buying costs more, payments build goodwill.
    onAccepted: (kind, request) => {
      const aiId = isAi(request.toPlayerId) ? request.toPlayerId : isAi(request.fromPlayerId) ? request.fromPlayerId : undefined;
      if (!aiId) return;
      const otherId = aiId === request.toPlayerId ? request.fromPlayerId : request.toPlayerId;
      if (kind === "truce") memory.recordTruceDeal(aiId, otherId);
      if (request.terms) memory.recordPayment(aiId, otherId, aiPaymentFromDeal(aiId, request));
    },
    // An AI's counter-offer stands until accepted: it re-weighs it first.
    recheckProposer: async (kind, request) => {
      const aiId = request.fromPlayerId;
      if (!isAi(aiId) || deps.hasLiveSocket(aiId)) return undefined;
      return recheckAiOffer(
        { fetchAiSnapshot, requesterSnapshot: liveRequesterSnapshot, diplomacyContext },
        {
          aiPlayerId: aiId,
          aiName: request.fromName ?? socialState.playerNameOf(aiId),
          playerId: request.toPlayerId,
          kind,
          durationHours: "durationHours" in request ? request.durationHours : 12,
          termsFromAi: request.terms,
          extendsTruce: "extendsTruce" in request && request.extendsTruce === true,
          ...("fealty" in request && request.fealty ? { fealty: request.fealty } : {})
        }
      );
    },
    withdrawOffer: (kind, request) => {
      const line = withdrawnOfferAnnouncements(kind, request, request.fromName ?? socialState.playerNameOf(request.fromPlayerId));
      const withdrawn = kind === "truce" ? socialState.cancelTruce(request.fromPlayerId, request.id, line) : socialState.cancelAlliance(request.fromPlayerId, request.id, line);
      if (withdrawn.ok) deps.fanoutPlayerPayloads(withdrawn.payloadsByPlayerId);
    }
  });
  const fetchAiSnapshot = memoizeWithTtl((playerId) => deps.ensureSubscribed(playerId).catch(() => undefined), 3_000);
  // Towns a player could hand back (the "return a town" term); a failed read lists none.
  const returnableTownsOf = createReturnableTownsRead({ getPlayerTradeHoldings: (id) => deps.simulationReads.getPlayerTradeHoldings(id), recordGatewayEvent: deps.recordGatewayEvent });
  const requesterSnapshot = async (playerId: string): Promise<PlayerSubscriptionSnapshot | undefined> =>
    deps.cachedSnapshotForPlayer(playerId) ?? (await deps.ensureSubscribed(playerId));
  // What an AI weighs an offer against: the cached snapshot dates from login, so coin comes from the simulation now.
  const liveRequesterSnapshot = createLiveRequesterSnapshot({
    snapshot: requesterSnapshot,
    liveHoldings: (playerId) => deps.simulationReads.getPlayerTradeHoldings(playerId),
    onFallback: (playerId, reason) => deps.recordGatewayEvent("warn", "gateway_ai_diplomacy_requester_holdings_fallback", { playerId, reason })
  });
  const alliesOf = (playerId: string): readonly string[] => socialState.snapshotForPlayer(playerId).allies;
  // AI snapshots come from a live subscribe without world status, so the bloc
  // check's sizes come from the season leaderboard (cached, bounded wait).
  const fetchSeasonSizes = async (): Promise<SeasonSizes> => seasonSizesFromSummary(await deps.simulationReads.getCurrentSeasonSummary());
  const seasonLeaderboard = createSeasonLeaderboardCache({ fetch: fetchSeasonSizes, now: () => Date.now() });
  // New alliance offers record who is liege from these sizes, so later size changes don't reword them.
  socialState.setFealtyLookup(fealtyLookupFromSizes(seasonLeaderboard.latest));
  // Bonds stored before every treaty had a liege get one once, from sizes, and keep it.
  void settleLegacyLiegesAtBoot({ socialState, leaderboard: seasonLeaderboard, recordGatewayEvent: deps.recordGatewayEvent, syncAlliance: deps.syncAllianceToSimulation });
  const diplomacyContext = async (requesterId: string, aiPlayerId: string): Promise<AiDiplomacyContext> => {
    // Both reads are bounded; run them side by side so the waits don't add up.
    const [sizes, returnableTowns, aiReturnableTowns, guide] = await Promise.all([
      seasonLeaderboard(),
      returnableTownsOf(requesterId),
      returnableTownsOf(aiPlayerId),
      deps.guideProgressOf?.(requesterId).catch(() => undefined)
    ]);
    const dominance = dominanceSizingFor(sizes);
    const now = Date.now();
    return {
      ...aiDiplomacyGrudges(socialState.snapshotForPlayer(requesterId), requesterId, aiPlayerId, now),
      memory: memory.view(aiPlayerId, requesterId),
      now,
      aiAtWarWith: (playerId) => atWarFromMemory(memory.view(aiPlayerId, playerId), now),
      aiAtPeaceWith: atPeaceLookup(socialState.snapshotForPlayer(aiPlayerId)),
      returnableTowns,
      aiReturnableTowns,
      alliesOf,
      requesterAlliesAtWarWithAi: requesterAlliesAtWarWithAi({
        requesterId, aiPlayerId, alliesOf, warMemory: memory.view, nameOf: socialState.playerNameOf, now
      }),
      ...(sizes ? { seasonLeaderboard: sizes.tiles } : {}),
      ...(dominance ? { dominance } : {}),
      ...(onGuideTruceStep(guide)
        ? { requesterOnGuideTruceStep: true, requesterEverTrucedAnAi: everTrucedAnAi(deps.seededAiPlayerIds, requesterId, memory.view) }
        : {})
    };
  };
  const reviewAiAlliances = createAiAllianceReview({
    seededAiPlayerIds: deps.seededAiPlayerIds,
    hasLiveSocket: deps.hasLiveSocket,
    alliesOf,
    isLiegeOf: (playerId, allyId) => socialState.snapshotForPlayer(playerId).allianceFealty[allyId]?.liegePlayerId === allyId,
    pendingBreaksOf: (playerId) => socialState.snapshotForPlayer(playerId).activeAllianceBreaks.map((notice) => notice.otherPlayerId),
    fetchLeaderboard: fetchSeasonSizes,
    playerName: socialState.playerNameOf,
    breakAlliance: socialState.breakAlliance,
    fanoutPlayerPayloads: deps.fanoutPlayerPayloads,
    recordGatewayEvent: deps.recordGatewayEvent,
    now: () => Date.now(),
    fetchAiView: fetchAiSnapshot,
    atWarWith: (aiId, playerId) => atWarFromMemory(memory.view(aiId, playerId), Date.now())
  });
  const responder = createSeededAiDiplomacyResponder({
    seededAiPlayerIds: deps.seededAiPlayerIds,
    fetchPlayerSnapshot: fetchAiSnapshot,
    requesterSnapshot: liveRequesterSnapshot,
    diplomacyContext,
    hasLiveSocket: deps.hasLiveSocket,
    acceptTruce: acceptance.acceptTruce,
    rejectTruce: socialState.rejectTruce,
    acceptAlliance: acceptance.acceptAlliance,
    rejectAlliance: socialState.rejectAlliance,
    requestTruce: socialState.requestTruce,
    requestAlliance: socialState.requestAlliance,
    syncPlayers: socialState.syncPlayers,
    fanoutPlayerPayloads: deps.fanoutPlayerPayloads,
    recordGatewayEvent: deps.recordGatewayEvent,
    syncTruceToSimulation: deps.syncTruceToSimulation,
    syncAllianceToSimulation: deps.syncAllianceToSimulation
  });

  // Counts every offer the re-offer cooldown blocks (social-offer-cooldowns.ts),
  // so the guard's firing rate is visible in gateway events.
  const withCooldownEvent = <Args extends [string, ...unknown[]]>(
    kind: "truce" | "alliance",
    action: (...args: Args) => ReturnType<SocialState["requestTruce"]>
  ): ((...args: Args) => ReturnType<SocialState["requestTruce"]>) =>
    (...args) => {
      const result = action(...args);
      if (!result.ok && result.code.endsWith("_OFFER_COOLDOWN")) {
        deps.recordGatewayEvent("info", "gateway_diplomacy_offer_cooldown_blocked", { kind, playerId: args[0] });
      }
      return result;
    };
  const requestTruce = withCooldownEvent("truce", socialState.requestTruce);
  const requestAlliance = withCooldownEvent("alliance", socialState.requestAlliance);

  const proactive = createProactiveAiDiplomacy({ socialState, aiPlayerIds: deps.seededAiPlayerIds,
    syncForcedTruce: async (playerId, targetPlayerId) => { await deps.syncTruceToSimulation({ playerId, targetPlayerId, truced: true }); },
    fetchSnapshot: requesterSnapshot, hasLiveSocket: deps.hasLiveSocket, responder,
    fanout: deps.fanoutPlayerPayloads, recordEvent: deps.recordGatewayEvent,
    nameForPlayerId: async id => socialState.playerNameOf(id), diplomacyContext,
    seasonEnded: async () => (await deps.simulationReads.getCurrentSeasonSummary()).status === "ended" });

  // Live snapshots only (an AI's is memoized): an offline human's is unknown and never fetched, so a
  // refused request can't make the gateway pay for a full simulation snapshot. The simulation still enforces the limit.
  const supplyPlayer = async (id: string) => (deps.cachedSnapshotForPlayer(id) ?? (isAi(id) ? await fetchAiSnapshot(id) : undefined))?.player;
  const supplyAgreementCount = async (id: string): Promise<number | undefined> => {
    const player = await supplyPlayer(id);
    return player ? activeSupplyAgreementCount(player.resourceTradeAgreements, id, Date.now()) : undefined;
  };
  const supplyAgreementFreesAt = async (id: string) => nextSupplyAgreementEnd((await supplyPlayer(id))?.resourceTradeAgreements, id, Date.now());
  const resourceTrades = createResourceTradeService({ social:socialState,settlement,now:()=>Date.now(),
    isAutoRespondingAi:id=>isAi(id)&&!deps.hasLiveSocket(id),
    aiHoldings:async id=>{const player=(await deps.ensureSubscribed(id)).player;return player?tradeHoldingsOf(player):undefined;},
    supplyAgreementCount,
    send:deps.sendJson,fanout:deps.fanoutPlayerPayloads,record:deps.recordGatewayEvent,
    onOffered:row=>recordTradeOfferInThread(threadStore,row) });
  const aiFoodTrades = createProactiveAiResourceTrade({ aiPlayerIds: deps.seededAiPlayerIds, hasLiveSocket: deps.hasLiveSocket,
    fetchAiSnapshot: requesterSnapshot, playerState: async id => (await deps.ensureSubscribed(id)).player,
    trades: resourceTrades, cancelSupply: (id, agreementId) => settlement.cancel(id, agreementId),
    recentlyFought: (aiId, targetId, withinMs) => {
      const at = memory.view(aiId, targetId).lastCombatAt;
      return at !== undefined && Date.now() - at < withinMs;
    },
    recordEvent: deps.recordGatewayEvent, now: () => Date.now(),
    seasonEnded: async () => (await deps.simulationReads.getCurrentSeasonSummary()).status === "ended" });
  const isAutoRespondingAi = (targetId: string): boolean => deps.seededAiPlayerIds.has(targetId) && !deps.hasLiveSocket(targetId);
  const giftsInFlight = new Set<string>();
  const humanTradeState = createHumanTradeState((id) => deps.simulationReads.getPlayerTradeHoldings(id));
  const answerStance = (requesterId: string, targetPlayerName: string, targetPlayerId: string | undefined) =>
    answerDiplomacyStanceQuery(
      {
        resolvePlayerByName: socialState.resolvePlayerByName,
        truceLockoutUntil: socialState.truceLockoutUntil,
        resolvePlayerById: socialState.resolvePlayerById,
        isAutoRespondingAi,
        fetchAiSnapshot,
        requesterSnapshot: liveRequesterSnapshot,
        diplomacyContext,
        supplyAgreementCount,
        supplyAgreementFreesAt,
        humanTradeState,
        returnableTowns: returnableTownsOf
      },
      requesterId,
      targetPlayerName,
      targetPlayerId
    );

  const aiEnvoys = deps.aiEnvoyProfiles ? createAiEnvoyService({
    isAutoRespondingAi,
    resolvePlayer: socialState.resolvePlayerById,
    ...(deps.aiEnvoyTitleOf ? { titleOf: deps.aiEnvoyTitleOf } : {}),
    recordDemandRefused: memory.recordDemandRefused,
    currentSeasonId: async () => {
      const season = await deps.simulationReads.getCurrentSeasonSummary();
      return season.status === "ended" ? undefined : season.seasonId;
    },
    profiles: deps.aiEnvoyProfiles,
    answerStance: (requesterId, targetName, targetId) => answerStance(requesterId, targetName, targetId),
    submitSimulationCommand: deps.submitSimulationCommand,
    isSimulationConnected: deps.isSimulationConnected,
    sendJson: deps.sendJson,
    recordGatewayEvent: deps.recordGatewayEvent,
    now: () => Date.now()
  }) : undefined;

  const contactGate = createSocketContactGate({
    resolvePlayerById: socialState.resolvePlayerById, resolvePlayerByName: socialState.resolvePlayerByName, socialSnapshot: socialState.snapshotForPlayer,
    profileOf: deps.contactProfileOf, currentSeason: deps.simulationReads.getCurrentSeasonSummary, isAi, memory, recordGatewayEvent: deps.recordGatewayEvent
  });
  const handleMessage: DiplomacySocketHandler["handleMessage"] = async (message, session, socket) => {
    const playerId = session.playerId;
    if (!playerId) return false;
    if (aiEnvoys && (await aiEnvoys.handle(message, playerId, socket))) return true;
    if (await handleAfcCourtMessage(deps, message, session, socket)) return true;
    if (await houseThreads.handle(message, playerId, session.isGuest === true, socket)) return true;
    if (message.type === "DIPLOMACY_STANCE_REQUEST") {
      deps.sendJson(socket, await answerStance(playerId, message.targetPlayerName, message.targetPlayerId));
      return true;
    }
    if (message.type === "DIPLOMACY_GIFT") {
      if (session.isGuest === true) deps.gatewayMetrics.incrementGuestDiplomacyBlockedTotal();
      const result = await offerDiplomacyGift(
        {
          resolvePlayerByName: socialState.resolvePlayerByName,
          resolvePlayerById: socialState.resolvePlayerById,
          isAutoRespondingAi,
          settle: settlement.settle,
          recordPayment: memory.recordPayment,
          recordGatewayEvent: deps.recordGatewayEvent,
          giftsInFlight,
          townGiftValue: createTownGiftValue({ returnableTownsOf, aiIncomePerMinute: async (id) => (await fetchAiSnapshot(id))?.player?.incomePerMinute })
        },
        playerId,
        message,
        { isGuest: session.isGuest === true }
      );
      deps.sendJson(socket, result);
      // The trade screen shows the AI's new opinion straight away.
      if (result.ok) {
        // The gift is paid either way; a stance that can't be read now is fetched again when the screen reopens.
        const stance = await answerStance(playerId, result.targetPlayerName, result.targetPlayerId).catch(() => undefined);
        if (stance) deps.sendJson(socket, stance);
      }
      return true;
    }
    // Deals need contact (guests are refused by the guest lock below instead).
    const notMet = await contactGate(message, playerId, session.isGuest === true);
    if (notMet) { deps.sendJson(socket, notMet); return true; }
    if (await resourceTrades.handle(message, playerId, socket, session.isGuest === true)) return true;
    const guestSession = { isGuest: session.isGuest === true };
    // Guests can't send offers, so a counter from one must not reject anything.
    // An alliance offer records the side its button showed; one from an older client, which sends none
    // (or "ALLIANCE"), gets its liege from fresh sizes (bounded wait; a stale or missing board still records one).
    if (message.type === "ALLIANCE_REQUEST" && (!message.fealtyStanding || message.fealtyStanding === "ALLIANCE") && !guestSession.isGuest) await seasonLeaderboard();
    if (!guestSession.isGuest) rejectCounteredOffer({ rejectTruce: socialState.rejectTruce, rejectAlliance: socialState.rejectAlliance, fanoutPlayerPayloads: deps.fanoutPlayerPayloads }, message, playerId);
    if (
      await handleAllianceSocketMessage(
        {
          requestAlliance: lockedForGuests(guestSession, requestAlliance, deps.gatewayMetrics),
          acceptAlliance: lockedForGuests(guestSession, acceptance.acceptAlliance, deps.gatewayMetrics),
          rejectAlliance: socialState.rejectAlliance,
          cancelAlliance: socialState.cancelAlliance,
          breakAlliance: socialState.breakAlliance,
          sendJson: deps.sendJson,
          fanoutPlayerPayloads: deps.fanoutPlayerPayloads,
          syncAllianceToSimulation: deps.syncAllianceToSimulation,
          maybeAutoRespondToSeededAiAlliance: responder.maybeAutoRespondToSeededAiAlliance,
          sendGameplayEmailAlert: deps.sendGameplayEmailAlert,
          sendAllianceRequestAlert: deps.sendAllianceRequestAlert,
          sendAllianceBreakAlert: deps.sendAllianceBreakAlert,
          onDiplomacyInteraction: (actorId, targetPlayerId) => deps.onDiplomacyInteraction(actorId, targetPlayerId, "alliance")
        },
        message,
        playerId,
        socket
      )
    ) {
      return true;
    }
    return handleTruceSocketMessage(
      {
        requestTruce: lockedForGuests(guestSession, requestTruce, deps.gatewayMetrics),
        acceptTruce: lockedForGuests(guestSession, acceptance.acceptTruce, deps.gatewayMetrics),
        rejectTruce: socialState.rejectTruce,
        cancelTruce: socialState.cancelTruce,
        breakTruce: socialState.breakTruce,
        syncPlayers: socialState.syncPlayers,
        takeStaleOfferSync: socialState.takeStaleOfferSync,
        sendJson: deps.sendJson,
        fanoutPlayerPayloads: deps.fanoutPlayerPayloads,
        syncTruceToSimulation: deps.syncTruceToSimulation,
        maybeAutoRespondToSeededAiTruce: responder.maybeAutoRespondToSeededAiTruce,
        sendGameplayEmailAlert: deps.sendGameplayEmailAlert,
        sendTruceRequestAlert: deps.sendTruceRequestAlert,
        onDiplomacyInteraction: (actorId, targetPlayerId) => deps.onDiplomacyInteraction(actorId, targetPlayerId, "truce")
      },
      message,
      playerId,
      socket
    );
  };
  const finalizeExpiredAllianceBreaks = createAllianceBreakFinalizer({
    socialState,
    syncAllianceToSimulation: deps.syncAllianceToSimulation,
    fanoutPlayerPayloads: deps.fanoutPlayerPayloads
  });
  return {
    tickProactive: async () => { await proactive.tick(); await aiFoodTrades.tick(); },
    stopProactive: proactive.stop,
    handleMessage,
    runAllianceMaintenance: () => {
      void finalizeExpiredAllianceBreaks();
      void reviewAiAlliances();
      maintainMemory();
      const staleOffers = socialState.takeStaleOfferSync();
      if (staleOffers) deps.fanoutPlayerPayloads(staleOffers.payloadsByPlayerId);
      truceEndingEmails.tick(Date.now());
      houseThreads.maintain();
    },
    resetAiDiplomacyMemory: () => { memoryWriter.discard(); memory.reset(); },
    flushAiDiplomacyMemory: memoryWriter.flush,
    observeSimulationEvent: (event) => {
      settlement.observe(event);
      const attack = attackPairFromSimulationEvent(event);
      if (attack) resourceTrades.withdrawOffersBetween(attack.attackerId, attack.defenderId);
      const combat = combatFromSimulationEvent(event);
      if (!combat) return;
      memory.observeCombat(combat);
      const withdrawn = socialState.withdrawTruceOffersOnCombat(combat.attackerId, combat.defenderId);
      if (withdrawn) deps.fanoutPlayerPayloads(withdrawn.payloadsByPlayerId);
    }
  };
};
