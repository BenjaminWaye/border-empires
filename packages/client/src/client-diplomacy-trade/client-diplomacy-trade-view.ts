import { pricingForFealtySide, truceNeedsTownReturn, type DiplomacyTownRef, type ReturnableTown } from "@border-empires/shared";
import { RESOURCE_SUPPLY_TRADE_DAYS, spendableCoin, hasRecurringCoin, TRADABLE_SUPPLY_RESOURCES, supplyResourceLabel, evaluateResourceTradeOffer, hasResourceSupplyOffer, supplyAgreementLimitMessage } from "@border-empires/shared";
// Pure view logic for the diplomacy trade screen: what the verdict line says
// and whether the offer can be sent. Uses the same shared pricing rules the
// gateway decides with, so "would accept" here means the AI really accepts.
import {
  aiCounterOffer,
  ATTITUDE_MIN_SCORE,
  emptyDiplomacyTerms,
  giftToReach,
  evaluateAiOffer,
  extensionPricing,
  requiredForOffer,
  aiValueOfTerms,
  recurringCoinTermHours,
  type AiDiplomacyPricing,
  type AiGiftView,
  type DiplomacyGoods,
  type DiplomacyOfferKind,
  type DiplomacyTerms
} from "@border-empires/shared";

import { serverClock } from "../client-server-clock/client-server-clock.js";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import { giftVerdict, suggestedGift } from "./client-diplomacy-gift-view.js";
import { ownSupplyLimitReason } from "./client-supply-agreement-limit.js";
import { trucePriceWhy } from "./client-diplomacy-truce-price-why.js";
import { allianceActionLabel, allianceOfferPhrase, type FealtyStanding } from "../client-fealty/client-fealty.js";

export type DiplomacyStanceKind = "DISTRUSTFUL" | "SEEKING_PEACE" | "OUTMATCHED" | "WINNING" | "INDIFFERENT" | "WARY";

/** The gateway's DIPLOMACY_STANCE reply (apps/realtime-gateway diplomacy-stance-query.ts). */
export type DiplomacyStanceReply = {
  truceLockout?: { until: number; reason: string };
  /** The target is at its supply agreement limit (known only for live or AI targets). */
  supplyAgreementsFull?: true;
  /** With supplyAgreementsFull (AI targets only): when their soonest supply agreement ends, on the server's clock. */
  supplyAgreementFreesAt?: number;
  /** Your towns taken from this target lately that you could hand back (client-diplomacy-town-return.ts). */
  returnableTowns?: ReturnableTown[];
  /** Their towns taken from you lately that you could ask back. */
  askableTowns?: ReturnableTown[];
} & (
  | { found: false; targetPlayerName: string }
  /** holdings: the human's coin and spare supply, absent when they're offline or the gateway predates it. */
  | { found: true; targetPlayerName: string; targetPlayerId: string; ai: false; holdings?: DiplomacyGoods }
  | {
      found: true;
      targetPlayerName: string;
      targetPlayerId: string;
      ai: true;
      stance?: { kind: DiplomacyStanceKind; reason: string };
      attitude?: { level: DiplomacyAttitude; score: number; modifiers: Array<{ label: string; value: number }> };
      /** The tile counts are absent from a gateway older than the war tally. */
      war?: { atWar: boolean; aiWinning: boolean; aiLosing: boolean; tilesTakenFromAi?: number; tilesTakenByAi?: number };
      truceRefusal?: string;
      /** Why you can't swear fealty to it (it won't be your liege). */
      allianceRefusal?: string;
      /** Why you can't demand its fealty; absent from a gateway older than two-sided fealty prices. */
      aiSwornRefusal?: string;
      pricing?: AiDiplomacyPricing;
      /** Absent from a gateway older than gifts. */
      gift?: AiGiftView;
      /** Absent from a gateway older than temperaments. */
      temperament?: { label: string; traits: string };
    }
);

export type DiplomacyAttitude = "FURIOUS" | "ANNOYED" | "CAUTIOUS" | "PLEASED" | "FRIENDLY";

/** What an oath of fealty obliges both sides to (game-mechanics.md Fealty; the break notice and realm rules). */
export const ALLIANCE_OBLIGATIONS = "A liege and its sworn House can't attack each other. Their land counts as one realm toward Diplomatic Dominance, won by its top liege. Breaking the oath takes 24 hours' notice.";

export const ATTITUDE_LABEL: Record<DiplomacyAttitude, string> = {
  FURIOUS: "Furious",
  ANNOYED: "Annoyed",
  CAUTIOUS: "Cautious",
  PLEASED: "Pleased",
  FRIENDLY: "Friendly"
};

/** "Annoyed · At war (winning)" for the trade screen's header line. */
export const attitudeSummary = (reply: DiplomacyStanceReply | undefined): string => {
  if (!reply?.found || !reply.ai || !reply.attitude) return "";
  const war = reply.war?.atWar ? ` · At war${reply.war.aiWinning ? " (they're winning)" : reply.war.aiLosing ? " (they're losing)" : ""}` : "";
  return `${ATTITUDE_LABEL[reply.attitude.level]}${war}`;
};

/** "Merchant · Cheaper truces, gifts go further" under the trade screen's header line. */
export const temperamentLine = (reply: DiplomacyStanceReply | undefined): string =>
  reply?.found && reply.ai && reply.temperament ? `${reply.temperament.label} · ${reply.temperament.traits}` : "";

/**
 * The tiles each side has taken in this war, as the AI counts them (recent
 * captures weigh most; old ones fade). Being 2+ tiles behind makes the AI
 * call itself losing, and 2+ ahead winning, but strength counts too: an
 * outmatched or desperate AI can be losing while level, and one that feels
 * stronger can be winning. undefined when not at war.
 */
export const warTally = (reply: DiplomacyStanceReply | undefined): { youTook: number; theyTook: number } | undefined => {
  if (!reply?.found || !reply.ai || !reply.war?.atWar) return undefined;
  const { tilesTakenFromAi, tilesTakenByAi } = reply.war;
  if (tilesTakenFromAi === undefined || tilesTakenByAi === undefined) return undefined;
  return { youTook: tilesTakenFromAi, theyTook: tilesTakenByAi };
};

/** This empire's head-to-head row in your Chronicle (PersonalActivityRival): distinct tiles over the last 36 hours. */
export type ChronicleWarCounts = { tilesTaken: number; tilesLost: number };

const tilesWord = (count: number): string => (count === 1 ? "tile" : "tiles");

const escapeText = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

/**
 * The war tally block. With a Chronicle row for this empire, the tile counts
 * are the Chronicle's own (the same territory flip log, last 36 hours), so the
 * two screens cannot disagree, and the AI's fading weighting is a separate,
 * labelled line. Without one it shows the AI's weighting, labelled as such.
 * "" when not at war with an AI.
 */
export const warTallyHtml = (reply: DiplomacyStanceReply | undefined, targetName: string, chronicle: ChronicleWarCounts | undefined): string => {
  const tally = warTally(reply);
  if (!tally) return "";
  const name = escapeText(targetName);
  const rows = (youTook: number, theyTook: number): string =>
    `<ul><li><span>${youTook}</span> ${tilesWord(youTook)} you took from ${name}</li><li><span>${theyTook}</span> ${tilesWord(theyTook)} ${name} took from you</li></ul>`;
  if (!chronicle) {
    return `<span class="diplomacy-trade-war-head">War tally · as ${name} weighs it, recent captures count most</span>${rows(tally.youTook, tally.theyTook)}`;
  }
  return `<span class="diplomacy-trade-war-head">War tally · last 36 hours, as in your Chronicle</span>${rows(chronicle.tilesTaken, chronicle.tilesLost)}
    <p class="diplomacy-trade-war-weight">${name} weighs recent captures most: ${tally.youTook} taken by you, ${tally.theyTook} by them.</p>`;
};

/** "gift": coin for goodwill alone (client-diplomacy-gift-view.ts). "trade": an independent resource supply trade.
 * extendsTruce: a truce with this empire is running, so a truce offer extends it. */
export type TradeKind = DiplomacyOfferKind | "trade" | "gift";
/** `fealty`: a fealty offer's side (Swear: the AI would be liege; Demand: it would be sworn), which the AI prices separately. */
export type TradeSelection = { kind: TradeKind; durationHours: 12 | 24; terms: DiplomacyTerms; extendsTruce?: boolean; fealty?: FealtyStanding };

const extendsTruce = (selection: TradeSelection): boolean => selection.kind === "truce" && selection.extendsTruce === true;

/**
 * The AI's prices for this offer: an extension never has the AI pay (shared
 * extensionPricing, as the gateway decides), and Demand fealty is the AI's
 * price to swear to you (shared pricingForFealtySide).
 */
export const pricingFor = (pricing: AiDiplomacyPricing, selection: TradeSelection): AiDiplomacyPricing =>
  extendsTruce(selection) ? extensionPricing(pricing)
    : selection.kind === "alliance" ? pricingForFealtySide(pricing, selection.fealty !== "DEMAND") : pricing;

/** Why the AI refuses this fealty offer's side: as liege (you swear), or as sworn (you demand). */
const fealtyRefusal = (reply: { allianceRefusal?: string; aiSwornRefusal?: string }, selection: TradeSelection): string | undefined =>
  selection.fealty === "DEMAND" ? reply.aiSwornRefusal : reply.allianceRefusal;

export type TradeVerdict = {
  tone: "good" | "bad" | "neutral";
  text: string;
  canSend: boolean;
  sendLabel: string;
};

const offerLabel = (selection: TradeSelection, fealty: FealtyStanding): string =>
  selection.kind === "trade" ? "a resource trade" : selection.kind === "alliance" ? allianceOfferPhrase(fealty) : `a ${selection.durationHours}h truce${extendsTruce(selection) ? " extension" : ""}`;

/**
 * An AI below Pleased asks tribute for an alliance (the gateway's
 * ai-diplomacy-pricing.ts): coin that wins it over -- deal payments count as
 * goodwill. Alliances themselves are free at Pleased, so this is normally the
 * whole price; any remainder is shown too. "" when no tribute is involved.
 */
export const allianceTributeNote = (reply: DiplomacyStanceReply | undefined, selection: TradeSelection): string => {
  if (selection.kind !== "alliance" || !reply?.found || !reply.ai || !reply.attitude || !reply.gift) return "";
  const required = reply.pricing ? requiredForOffer(pricingFor(reply.pricing, selection), "alliance", selection.durationHours) : null;
  if (required === null || reply.attitude.score >= ATTITUDE_MIN_SCORE.PLEASED) return "";
  const winOver = giftToReach(reply.gift, reply.attitude.score, ATTITUDE_MIN_SCORE.PLEASED);
  if (winOver === undefined) return "";
  const rest = Math.max(0, required - winOver);
  return ` Its price is tribute: about ${winOver} coin to win it over${rest > 0 ? `, plus ${rest} for the oath` : ""}.`;
};

export const formatOfferCooldown = (remainingMs: number): string => `${Math.max(1, Math.ceil(remainingMs / 60_000))}m`;

export const activeTruceLockoutReason = (reply: DiplomacyStanceReply | undefined, nowMs = Date.now()): string | undefined => {
  const lockout = reply?.truceLockout;
  return lockout && serverClock.toLocal(lockout.until) > nowMs ? lockout.reason : undefined;
};

/**
 * Why you can't pay `give` from `own` right now, or undefined. Shared by the
 * deal screen's verdict and the offer dock's Accept (paying an offer's ask).
 */
export const ownGoodsShortfall = (give: DiplomacyGoods, own: DiplomacyGoods): string | undefined => {
  if (give.gold > own.gold) return `You only have ${spendableCoin(own.gold)} coin.`;
  const missing = TRADABLE_SUPPLY_RESOURCES.find(resource => (give.resources?.[resource] ?? 0) > (own.resources?.[resource] ?? 0));
  return missing ? `You only have ${own.resources?.[missing] ?? 0} spare ${supplyResourceLabel(missing)} slots.` : undefined;
};

/** Why an AI can't give what was asked: towns it never took, more Coin per day than it earns spare, or more than it holds. */
const cannotPayText = (missing: DiplomacyGoods, aiSpareCoinPerHour: number | undefined): string =>
  missing.towns?.length ? "can't hand back a town it didn't take from you in the last day."
    : missing.coinPerHour ? `can pledge at most ${Math.max(0, Math.floor(aiSpareCoinPerHour ?? 0)) * 24} Coin per day.`
    : "doesn't have that much to give.";

export const tradeVerdict = (input: {
  targetName: string;
  reply: DiplomacyStanceReply | undefined;
  selection: TradeSelection;
  own: DiplomacyGoods;
  cooldownRemainingMs: number;
  nowMs?: number;
  /** Your active supply agreements; at the limit, a deal with resource supply can't be sent. */
  ownSupplyAgreements?: number;
  /** Whether your own attack is on an asked-for town (client-diplomacy-trade-deps.ts). */
  attackingTown?: ((town: DiplomacyTownRef) => boolean) | undefined;
  /** The fealty offer's side: Swear or Demand fealty (client-fealty.ts); else the selection's. */
  fealty?: FealtyStanding;
}): TradeVerdict => {
  const { targetName, reply, selection, own } = input;
  const fealty = input.fealty ?? selection.fealty ?? "SWEAR";
  const kind = selection.kind;
  if (kind === "gift") return giftVerdict(input);
  // What an oath of fealty binds you to, said plainly (Playtest Run 4: Henrik couldn't tell what he had signed up for).
  const binds = kind === "alliance" ? ` ${ALLIANCE_OBLIGATIONS}` : "";
  const sendLabel =
    kind === "trade" ? "Offer resource trade" : kind === "alliance" ? allianceActionLabel(fealty) : extendsTruce(selection) ? `Offer ${selection.durationHours}h extension` : `Offer ${selection.durationHours}h truce`;
  const lockoutReason = kind === "truce" ? activeTruceLockoutReason(reply, input.nowMs) : undefined;
  if (lockoutReason) return { tone: "bad", text: lockoutReason, canSend: false, sendLabel };
  if (input.cooldownRemainingMs > 0) {
    return { tone: "bad", text: `You recently made ${targetName} this kind of offer.`, canSend: false, sendLabel: `Can offer again in ${formatOfferCooldown(input.cooldownRemainingMs)}` };
  }
  const hasSupply = hasResourceSupplyOffer(selection.terms.give.resources) || hasResourceSupplyOffer(selection.terms.ask.resources);
  // Before the shortfall: finding more goods won't help while you're at the agreement limit.
  const limitReason = hasSupply && input.ownSupplyAgreements !== undefined ? ownSupplyLimitReason(input.ownSupplyAgreements) : undefined;
  if (limitReason) return { tone: "bad", text: limitReason, canSend: false, sendLabel };
  const shortfall = ownGoodsShortfall(selection.terms.give, own);
  if (shortfall) return { tone: "bad", text: shortfall, canSend: false, sendLabel };
  // Advisory only: the flag is from when the screen opened, and one of theirs may end before you send.
  if (hasSupply && reply?.supplyAgreementsFull) {
    const freesAt = reply.supplyAgreementFreesAt === undefined ? undefined : serverClock.toLocal(reply.supplyAgreementFreesAt);
    const when = freesAt !== undefined && freesAt > Date.now() ? ` Their next one ends in ${socialRemainingLabel(freesAt, Date.now())}.` : " The offer will be refused unless one of theirs ends first.";
    return { tone: "bad", text: `${supplyAgreementLimitMessage(targetName)}${when}`, canSend: true, sendLabel };
  }
  if (hasRecurringCoin(selection.terms)) {
    // An AI pledges or takes Coin per day only for a truce: say so before pointing at a slot that wouldn't help.
    if (reply?.found && reply.ai && kind !== "truce")
      return { tone: "bad", text: "AI Houses trade Coin per day only for a truce.", canSend: false, sendLabel };
    if (recurringCoinTermHours(kind, selection.durationHours, selection.terms) === null)
      return { tone: "neutral", text: "Add a resource slot to pledge Coin per day outside a truce.", canSend: false, sendLabel };
  }
  if (hasSupply && !own.resources) return {tone:"bad",text:"Reconnect before negotiating resource supply.",canSend:false,sendLabel};
  if (kind === "trade") {
    if (!hasSupply) return {tone:"neutral",text:"Add a resource supply slot to make an independent trade offer.",canSend:false,sendLabel};
    if (reply && !reply.found) return {tone:"bad",text:`No empire named ${targetName}.`,canSend:false,sendLabel};
    if (reply?.found && reply.ai && reply.pricing) {
      const answer = evaluateResourceTradeOffer(selection.terms,reply.pricing.aiHoldings);
      if (answer.accepts) return {tone:"good",text:`${targetName} would accept this resource trade.`,canSend:true,sendLabel};
      const why = answer.reason === "shortfall" ? `wants about ${answer.shortfall} more coin's worth. Press a good on your side to add just enough.`
        : answer.reason === "aiCannotPay" ? "doesn't have that much spare to give." : "won't take these resource terms.";
      return {tone:"bad",text:`${targetName} would decline: ${why}`,canSend:true,sendLabel};
    }
    return {tone:"neutral",text:`Supply lasts ${RESOURCE_SUPPLY_TRADE_DAYS} days from acceptance and is binding: only war between you ends it early. ${targetName} will decide on the offer.`,canSend:true,sendLabel};
  }
  if (reply && !reply.found) return { tone: "bad", text: `No empire named ${targetName}.`, canSend: false, sendLabel };
  if (!reply) return { tone: "neutral", text: `Reading ${targetName}'s mood…`, canSend: true, sendLabel };
  if (!reply.ai) return { tone: "neutral", text: `${targetName} will decide for themselves.${binds}`, canSend: true, sendLabel };
  if (!reply.pricing) return { tone: "neutral", text: `${targetName} can't be read right now. You can still send the offer.`, canSend: true, sendLabel };

  const pricing = pricingFor(reply.pricing, selection);
  const verdict = evaluateAiOffer(pricing, kind, selection.durationHours, selection.terms);
  // An AI counts Coin per day only up to your spare income (shared pledgeAsCounted); say so when the pledge is above it.
  const pledged = selection.terms.give.coinPerHour ?? 0, spare = reply.pricing.requesterSpareCoinPerHour ?? 0;
  const tribute = allianceTributeNote(reply, selection) + (pledged > spare ? ` It counts Coin per day only up to your spare income (${spare * 24}/day).` : "");
  // Accepted on paper, then refused twice: your own attack was on the town asked for (fast playtest run 14, pt-grandparent).
  if (verdict.accepts && selection.terms.ask.towns?.some((town) => input.attackingTown?.(town)))
    return { tone: "bad", text: `${targetName} would accept, but your attack on the town has to end first.`, canSend: true, sendLabel };
  if (verdict.accepts) return { tone: "good", text: `${targetName} would accept ${offerLabel(selection, fealty)} on these terms.${tribute}${binds}`, canSend: true, sendLabel };
  if (verdict.reason === "refuses") {
    const refusal = kind === "alliance" ? fealtyRefusal(reply, { ...selection, fealty }) : reply.truceRefusal;
    return { tone: "bad", text: refusal ?? `${targetName} won't agree to ${offerLabel(selection, fealty)} at any price right now.`, canSend: true, sendLabel };
  }
  if (verdict.reason === "aiWontPay") return { tone: "bad", text: `${targetName} won't give anything to enter a bond of fealty.`, canSend: true, sendLabel };
  if (verdict.reason === "aiCannotPay") return { tone: "bad", text: `${targetName} ${cannotPayText(verdict.missing, reply.pricing.aiSpareCoinPerHour)}`, canSend: true, sendLabel };
  const required = requiredForOffer(pricing, kind, selection.durationHours, selection.terms) ?? 0;
  // An extension costs a content AI nothing, and it never pays for one: the shortfall is only what was asked of it.
  if (extendsTruce(selection) && required === 0) return { tone: "bad", text: `${targetName} won't pay anything to extend a truce.`, canSend: true, sendLabel };
  const spareCoin = Math.max(0, own.gold - selection.terms.give.gold);
  const affordable = spareCoin >= verdict.shortfall;
  const offered = aiValueOfTerms(pricing, kind, selection.durationHours, selection.terms);
  const why = kind === "truce" ? trucePriceWhy(pricing.truceParts, selection.durationHours, pricing.required[selection.durationHours === 24 ? "truce24" : "truce12"]) : "";
  return {
    tone: "bad",
    text: (affordable
      ? `${targetName} would refuse: wants about ${verdict.shortfall} more coin.`
      : `${targetName} wants about ${Math.max(0, Math.ceil(required - offered))} coin for this, more than you can offer.`) + why + tribute,
    canSend: true,
    sendLabel
  };
};

/**
 * Civ's "what would make this deal work?": the best terms for the player that
 * the AI still accepts. An AI that wants peace badly enough to pay is asked
 * for all it would pay; otherwise it is offered the least of the player's
 * coin that covers its price. undefined when no deal is
 * possible: a human target, an unread AI, a refusal, or a price the player
 * can't meet.
 */
export const suggestedDeal = (reply: DiplomacyStanceReply | undefined, selection: TradeSelection, own: DiplomacyGoods): DiplomacyTerms | undefined => {
  const kind = selection.kind;
  if (kind === "gift") return suggestedGift(reply, own);
  if (kind === "trade" || !reply?.found || !reply.ai || !reply.pricing) return undefined;
  const pricing = pricingFor(reply.pricing, selection);
  const required = requiredForOffer(pricing, kind, selection.durationHours);
  // A truce it refuses until one of its towns comes back: the counter names the town.
  if (required === null && !(kind === "truce" && truceNeedsTownReturn(pricing, selection.durationHours))) return undefined;
  if (required !== null && required < 0) return { give: { gold: 0 }, ask: { gold: Math.min(-required, pricing.aiHoldings.gold) } };
  const counter = aiCounterOffer(pricing, kind, selection.durationHours, emptyDiplomacyTerms(), own);
  return counter.kind === "counter" ? counter.terms : undefined;
};
