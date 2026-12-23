import { afcAdditiveEffect, afcMultiplicativeEffect } from "@border-empires/shared";
// One AI's full read on one requester: its strength stance, its attitude
// (with the modifiers behind it), the war between them, what it charges, and
// what the requester can actually pay. Shared by the offer auto-responder
// and the trade screen's stance query so both see the same numbers.
import { ATTITUDE_MIN_SCORE, giftToReach, giftView, type AiDiplomacyPricing, type AiGiftView, type DiplomacyGoods, type ReturnableTown } from "@border-empires/shared";

import type { DiplomacyMemoryView } from "../ai-diplomacy-memory/ai-diplomacy-memory.js";
import { fealtyRealmSizes, tileLookupFor, type AllyLookup, type DominanceSizing, type LeaderboardTiles, type TileLookup } from "./ai-alliance-bloc.js";
import type { AiDiplomacyGrudges } from "./ai-diplomacy-grudges.js";
import { AT_WAR_WINDOW_MS, atWarFromMemory, computeAiOpinion, type AiOpinion } from "./ai-diplomacy-opinion.js";
import { aiDiplomacyPricing, goodwillIncomePerHour, REPARATION_HOURS_PER_TILE, TRUCE_COOLDOWN_AFTER_ATTACK_MS } from "./ai-diplomacy-pricing.js";
import { aiToRequesterStrength, computeAiDiplomacyStance, type AiDiplomacyStance } from "./ai-diplomacy-stance.js";
import { bordersAnyInTiles, buildAiDiplomacyStanceInput, type AiDiplomacySnapshot } from "./ai-diplomacy-stance-input.js";
import type { AiFrontState } from "./ai-last-front.js";
import type { FealtyRealmSizes } from "./ai-fealty-survival.js";
import { aiTemperamentForId, type AiTemperament } from "./ai-diplomacy-temperament.js";
import { pricedReturnableTowns } from "./ai-town-return-value.js";
import { aiRetaliationReadiness } from "./ai-retaliation-readiness.js";
import { aiWarOutlook, isOverrun, type AiWarOutlook } from "./ai-war-outlook.js";
import { guideTruceWelcomeApplies, welcomeGuideTruce } from "./ai-guide-truce-welcome.js";

export type AiDiplomacyEvaluation = {
  stance: AiDiplomacyStance;
  opinion: AiOpinion;
  pricing: AiDiplomacyPricing;
  /** The one-line reason the AI gives, before any offer-specific refusal. */
  reason: string;
  truceRefusal?: string;
  /** Why the AI won't be liege to the requester (it won't take the requester's fealty). */
  allianceRefusal?: string;
  /** Why the AI won't swear fealty to the requester (pricing.required.aiSworn is null). */
  aiSwornRefusal?: string;
  requesterHoldings: DiplomacyGoods;
  /** What a gift buys: coin per opinion point and the goodwill already paid. */
  gift: AiGiftView;
  temperament: AiTemperament;
  /** Whether a truce with the requester would close the AI's last open front (ai-last-front.ts). */
  front: AiFrontState;
  /** The AI's read on the next couple of hours of war (ai-war-outlook.ts). */
  outlook: AiWarOutlook;
};

/** What the gateway knows about the pair beyond the snapshots: grudges and memory. */
export type AiDiplomacyContext = AiDiplomacyGrudges & {
  memory: DiplomacyMemoryView;
  now: number;
  /** Current bonds of fealty, to size the realms an oath would join (ai-fealty-survival.ts). */
  alliesOf: AllyLookup;
  /**
   * The simulation's season leaderboard: sizes for the bloc check when the AI's
   * snapshot carries none (a live subscribe without world status, the usual case).
   */
  seasonLeaderboard?: LeaderboardTiles;
  /** The victory check's realm sizing: realms well short of Dominance aren't weighed. undefined: the AI can't weigh an oath. */
  dominance?: DominanceSizing;
  /** Towns the requester could hand back (simulation GetPlayerTradeHoldings); the AI prices the ones it lost. */
  returnableTowns?: readonly ReturnableTown[];
  /** Towns the AI could hand back (simulation GetPlayerTradeHoldings); the requester may ask for the ones taken from it. */
  aiReturnableTowns?: readonly ReturnableTown[];
  /** Names of the requester's allies the AI is at war with (requesterAlliesAtWarWithAi): it refuses an alliance. */
  requesterAlliesAtWarWithAi: readonly string[];
  /** Whether the AI is at war with a player: counts its fronts before it turns on a weak neighbour (ai-war-fronts.ts). */
  aiAtWarWith?: (playerId: string) => boolean;
  /** Whether the AI is allied or truced with a player: finds its last open front (ai-last-front.ts). */
  aiAtPeaceWith?: (playerId: string) => boolean;
  /** The requester's tutorial guide is on its truce step: the AI welcomes them with a free truce (ai-guide-truce-welcome.ts). */
  requesterOnGuideTruceStep?: boolean;
  /** Set with requesterOnGuideTruceStep: the requester already made a truce with some AI this season. */
  requesterEverTrucedAnAi?: boolean;
};

/** Builds the context for one (requester, AI) pair; async when it has to fetch the season leaderboard. */
export type AiDiplomacyContextSource = (requesterId: string, aiPlayerId: string) => AiDiplomacyContext | Promise<AiDiplomacyContext>;

/** Tile counts from the AI's own leaderboard view, or undefined when it can't vouch for the AI's size. */
export const tileLookupFromSnapshot = (snapshot: AiDiplomacySnapshot | undefined, aiPlayerId: string): TileLookup | undefined => {
  const leaderboard = snapshot?.worldStatus?.leaderboard;
  return tileLookupFor([...(leaderboard?.overall ?? []), ...(leaderboard?.selfOverall ? [leaderboard.selfOverall] : [])], aiPlayerId);
};

const requesterSpareField = (spare: number | undefined): { requesterSpareCoinPerHour?: number } =>
  spare === undefined ? {} : { requesterSpareCoinPerHour: spare };

/** What the AI could give back beyond coin and supply: its own spare Coin per hour and the requester's towns it took. */
const aiGivesField = (input: { aiSnapshot: AiDiplomacySnapshot | undefined; requesterId: string; aiReturnableTowns?: readonly ReturnableTown[] }, aiIncome: number, temperament: AiTemperament): Pick<AiDiplomacyPricing, "aiSpareCoinPerHour" | "aiTownValues"> => {
  const spare = spareCoinPerHour(input.aiSnapshot);
  const towns = pricedReturnableTowns(input.aiReturnableTowns, input.requesterId, aiIncome, temperament, REPARATION_HOURS_PER_TILE);
  return { ...(spare === undefined ? {} : { aiSpareCoinPerHour: spare }), ...(towns.length > 0 ? { aiTownValues: towns } : {}) };
};

const holdingsOf = (snapshot: AiDiplomacySnapshot | undefined): DiplomacyGoods => ({
  ...(snapshot?.player?.resourceTradeHoldings ? { resources: snapshot.player.resourceTradeHoldings } : {}),
  gold: Math.max(0, Math.floor(snapshot?.player?.gold ?? 0))
});

/**
 * The requester's earned Coin per hour not already pledged to anyone: pledges
 * share income proportionally, so the AI counts a new one only up to this.
 */
export const spareCoinPerHour = (snapshot: AiDiplomacySnapshot | undefined): number | undefined => {
  const player = snapshot?.player;
  if (!player || player.incomePerMinute === undefined) return undefined;
  const pledged = (player.resourceTradeAgreements ?? []).reduce((sum, row) =>
    sum + (row.proposerId === snapshot.playerId ? row.proposerCoinPerHour ?? 0 : row.targetId === snapshot.playerId ? row.targetCoinPerHour ?? 0 : 0), 0);
  return Math.max(0, Math.floor(player.incomePerMinute * 60 - pledged));
};

const lastFrontReason = (aiName: string): string => `Your land is the only way ${aiName} can still grow.`;

export const warReason = (aiName: string, opinion: AiOpinion, outlook: AiWarOutlook, fallback: string, closesLastFront = false): string => {
  // Don't announce when its armies reload. (Refill offsets are derivable from the
  // player id, so this is flavour, not secrecy.)
  if (opinion.war.atWar && (outlook.kind === "HOLD_FOR_REFILL" || outlook.kind === "RETAKE_NOW")) {
    return `${aiName} means to win its land back and has more armies to throw at you.`;
  }
  if (opinion.war.aiLosing && outlook.kind === "SUE_FOR_PEACE") {
    return `${aiName} is losing ground fast and can't stop you before its armies reload, so it wants the war over.`;
  }
  // Its price is the winning one here (ai-diplomacy-pricing.ts), so don't say it wants the war over.
  if (opinion.war.atWar && !opinion.war.aiWinning && closesLastFront) return lastFrontReason(aiName);
  if (opinion.war.aiLosing) {
    // Say what "losing" rests on: net ground lost to you, or being outmatched while gaining none.
    // From the rounded counts the war tally shows, so the two always agree.
    const netLost = opinion.war.tilesTakenFromAi - opinion.war.tilesTakenByAi;
    return netLost >= 2
      ? `${aiName} has lost ${netLost} more tiles to you than it has taken, and wants the war over.`
      : `${aiName} can't win this war against your strength and wants it over.`;
  }
  if (opinion.war.aiWinning) return `${aiName} feels they're winning this war.`;
  if (opinion.war.atWar) return `${aiName} is at war with you.`;
  // Past the at-war window the strength stance alone read "looking for peace:
  // their armies are spent" for an AI that had just taken the viewer's land
  // (playtest 2026-11-13: 11 tiles and a Dock overnight). Say what it did
  // first; the fading tally is the one the war tally shows.
  const took = opinion.war.tilesTakenByAi;
  if (took >= 1) return `${aiName} took ${took} of your tiles recently. ${fallback}`;
  return fallback;
};

/** The leaderboard the AI's own snapshot carries when it vouches for the AI, else the season's cached one. */
const leaderboardEntries = (snapshot: AiDiplomacySnapshot | undefined, aiPlayerId: string, seasonLeaderboard: LeaderboardTiles | undefined): LeaderboardTiles | undefined => {
  const leaderboard = snapshot?.worldStatus?.leaderboard;
  const own = [...(leaderboard?.overall ?? []), ...(leaderboard?.selfOverall ? [leaderboard.selfOverall] : [])];
  if (tileLookupFor(own, aiPlayerId)) return [...new Map(own.map((entry) => [entry.id, entry])).values()];
  return seasonLeaderboard && tileLookupFor(seasonLeaderboard, aiPlayerId) ? seasonLeaderboard : undefined;
};

/** The realms swearing to the requester would join, for the survival weighing; undefined when sizes are unknown. */
const fealtyRealmFor = (input: {
  aiPlayerId: string;
  requesterId: string;
  aiSnapshot: AiDiplomacySnapshot | undefined;
  alliesOf: AllyLookup;
  seasonLeaderboard?: LeaderboardTiles;
  dominance?: DominanceSizing;
}): FealtyRealmSizes | undefined => {
  const tiles = leaderboardEntries(input.aiSnapshot, input.aiPlayerId, input.seasonLeaderboard);
  if (!tiles) return undefined;
  return fealtyRealmSizes({
    aiPlayerId: input.aiPlayerId, requesterId: input.requesterId, alliesOf: input.alliesOf, tiles, dominance: input.dominance,
    bordersAny: (members) => bordersAnyInTiles(input.aiSnapshot?.tiles ?? [], input.aiPlayerId, members)
  });
};

/** The AI's garrisoned tiles over the requester's, from the same sizes the bloc check reads; undefined without them. */
const aiToRequesterSize = (input: { aiPlayerId: string; requesterId: string; aiSnapshot: AiDiplomacySnapshot | undefined; seasonLeaderboard?: LeaderboardTiles }): number | undefined => {
  const tilesOf =
    tileLookupFromSnapshot(input.aiSnapshot, input.aiPlayerId) ??
    (input.seasonLeaderboard ? tileLookupFor(input.seasonLeaderboard, input.aiPlayerId) : undefined);
  if (!tilesOf) return undefined;
  const ai = tilesOf(input.aiPlayerId), requester = tilesOf(input.requesterId);
  if (requester <= 0) return ai > 0 ? Number.MAX_SAFE_INTEGER : 1;
  return ai / requester;
};
const sizeField = (size: number | undefined): { aiToRequesterSize?: number } => (size === undefined ? {} : { aiToRequesterSize: size });

/** Time left in the fresh-aggression window after the player's last attack (0 when it has passed). */
const cooldownRemainingMs = (lastPlayerAttackAt: number | undefined, now: number): number =>
  lastPlayerAttackAt === undefined ? 0 : Math.max(0, TRUCE_COOLDOWN_AFTER_ATTACK_MS - (now - lastPlayerAttackAt));

const giftToPleasedField = (coin: number | undefined): { giftToPleased?: number } => (coin === undefined ? {} : { giftToPleased: coin });

/** undefined when the AI snapshot is missing: nothing to judge, so callers decline rather than guess. */
export const evaluateAiDiplomacy = (input: {
  aiPlayerId: string;
  aiName: string;
  aiSnapshot: AiDiplomacySnapshot | undefined;
  requesterId: string;
  requesterSnapshot: AiDiplomacySnapshot | undefined;
} & AiDiplomacyContext): AiDiplomacyEvaluation | undefined => {
  const stanceInput = buildAiDiplomacyStanceInput(input);
  const aiPlayer = input.aiSnapshot?.player;
  if (!stanceInput || !aiPlayer) return undefined;
  const stance = computeAiDiplomacyStance(stanceInput);
  const aiIncome = aiPlayer.incomePerMinute ?? 0;
  const temperament = aiTemperamentForId(input.aiPlayerId);
  // Gifts go further with a lower "hour of income": the trade screen's preview reads the same rate from `gift`.
  const goodwillHourCoin = goodwillIncomePerHour(aiIncome, temperament.giftValue);
  const outlook = aiWarOutlook({
    atWar: atWarFromMemory(input.memory, input.now),
    ai: stanceInput.ai,
    rival: stanceInput.requester,
    recentTilesLost: input.memory.recentTilesTakenFromAi ?? 0,
    recentTilesTaken: input.memory.recentTilesTakenByAi ?? 0,
    ...(input.memory.aiPaidForPeaceAt !== undefined ? { paidForPeaceAt: input.memory.aiPaidForPeaceAt } : {}),
    rivalAttackedLately: input.memory.lastPlayerAttackAt !== undefined && input.now - input.memory.lastPlayerAttackAt < AT_WAR_WINDOW_MS,
    now: input.now
  });
  const opinion = computeAiOpinion({
    stanceKind: stance.kind,
    memory: input.memory,
    requesterBrokeTruceWithAi: input.requesterBrokeTruceWithAi,
    requesterTruceBreaksWithOthers: input.requesterTruceBreaksWithOthers,
    requesterBrokeAllianceWithAi: input.requesterBrokeAllianceWithAi,
    bordersTouch: stanceInput.bordersTouch,
    incomePerHour: goodwillHourCoin,
    diplomaticCorpsBonus: afcAdditiveEffect(input.requesterSnapshot?.player?.domainIds, "aiOpinionBonus"),
    temperament,
    outlook,
    now: input.now
  });
  const gift = giftView(input.memory.goodwillCoin, goodwillHourCoin);
  const pricedAsUsual = aiDiplomacyPricing({
    aiName: input.aiName,
    stanceKind: stance.kind,
    opinion,
    memory: input.memory,
    bordersTouch: stanceInput.bordersTouch,
    aiIncomePerMinute: aiIncome,
    aiHoldings: holdingsOf(input.aiSnapshot),
    requesterBrokeTruceWithAi: input.requesterBrokeTruceWithAi,
    fealtyRealm: fealtyRealmFor(input),
    ...giftToPleasedField(giftToReach(gift, opinion.score, ATTITUDE_MIN_SCORE.PLEASED)),
    requesterTruceCostMult: afcMultiplicativeEffect(input.requesterSnapshot?.player?.domainIds, "truceCostMult"),
    retaliation: aiRetaliationReadiness(stanceInput.ai, cooldownRemainingMs(input.memory.lastPlayerAttackAt, input.now)),
    temperament,
    outlook,
    closesLastFront: stanceInput.front === "LAST_FRONT",
    aiPlayerId: input.aiPlayerId,
    requesterAlliesAtWarWithAi: input.requesterAlliesAtWarWithAi,
    ...(input.returnableTowns ? { returnableTowns: input.returnableTowns } : {}),
    aiToRequesterStrength: aiToRequesterStrength(stanceInput),
    ...sizeField(aiToRequesterSize(input)),
    requesterLandWorthTaking: stanceInput.requesterLandWorthTaking === true,
    ...(stanceInput.aiCanOpenFront !== undefined ? { aiCanOpenFront: stanceInput.aiCanOpenFront } : {}),
    now: input.now
  });
  const priced = guideTruceWelcomeApplies(input) ? welcomeGuideTruce(pricedAsUsual) : pricedAsUsual;
  // Only where it sets the price: not for a truce-breaker, an AI being overrun or the guide's free truce.
  const sayLastFront = stanceInput.front === "LAST_FRONT" && stance.kind !== "DISTRUSTFUL" && !isOverrun(outlook) && priced === pricedAsUsual;
  return {
    stance,
    opinion,
    pricing: { ...priced.pricing, ...requesterSpareField(spareCoinPerHour(input.requesterSnapshot)), ...aiGivesField(input, aiIncome, temperament) },
    front: stanceInput.front,
    reason: warReason(input.aiName, opinion, outlook, sayLastFront ? lastFrontReason(input.aiName) : stance.reason, sayLastFront),
    ...(priced.truceRefusal ? { truceRefusal: priced.truceRefusal } : {}),
    ...(priced.allianceRefusal ? { allianceRefusal: priced.allianceRefusal } : {}),
    ...(priced.aiSwornRefusal ? { aiSwornRefusal: priced.aiSwornRefusal } : {}),
    requesterHoldings: holdingsOf(input.requesterSnapshot),
    gift,
    temperament,
    outlook
  };
};
