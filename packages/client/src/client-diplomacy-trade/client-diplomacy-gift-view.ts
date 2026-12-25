// Pure view logic for a gift on the diplomacy trade screen: coin given
// to an AI for goodwill alone. Says what the gift does before it is sent
// ("+20 opinion · Cautious → Pleased"), using the same shared arithmetic the
// gateway's opinion uses (@border-empires/shared diplomacy-gift.ts).
import {
  ATTITUDE_MIN_SCORE,
  attitudeForScore,
  giftCoinToCap,
  giftOpinionGain,
  giftToReach,
  netValueToAi,
  spendableCoin,
  townsValueToAi,
  type DiplomacyGoods,
  type DiplomacyTerms,
  type AiGiftView
} from "@border-empires/shared";

import { ATTITUDE_LABEL, type DiplomacyStanceReply, type TradeSelection, type TradeVerdict } from "./client-diplomacy-trade-view.js";

const SEND_LABEL = "Offer gift";
const FADE_NOTE = "Gifts count for up to +25 in all and lose half their effect each day.";

/** The next attitude worth paying for: Pleased (enough for an alliance), then Friendly. */
const nextTargetScore = (score: number): number | undefined =>
  score < ATTITUDE_MIN_SCORE.PLEASED ? ATTITUDE_MIN_SCORE.PLEASED : score < ATTITUDE_MIN_SCORE.FRIENDLY ? ATTITUDE_MIN_SCORE.FRIENDLY : undefined;

/** What a gift does for the AI's own oath to the player, when it won't be their liege; undefined when it won't swear either. */
const swornOathHint = (price: number | null | undefined, gift: AiGiftView, score: number, reachesPleased: boolean, more: number | undefined): string | undefined => {
  if (typeof price !== "number") return undefined;
  // Losing a war to the player it kneels for nothing, whatever its opinion: a gift buys no oath.
  if (price <= 0) return " They would swear fealty to you already, without a gift.";
  // A bigger AI asks more than its goodwill: that part is still due once it is Pleased.
  const rest = Math.max(0, price - (giftToReach(gift, score, ATTITUDE_MIN_SCORE.PLEASED) ?? price));
  const oath = `enough for them to swear fealty to you${rest > 0 ? ` for ${rest} more coin` : ""}.`;
  return reachesPleased ? ` Pleased is ${oath}` : ` About ${more} more coin would make them Pleased, ${oath}`;
};

export const giftVerdict = (input: { targetName: string; reply: DiplomacyStanceReply | undefined; selection: TradeSelection; own: DiplomacyGoods }): TradeVerdict => {
  const { targetName, reply, own } = input;
  const give = input.selection.terms.give;
  if (give.gold > own.gold) {
    return { tone: "bad", text: `You only have ${spendableCoin(own.gold)} coin.`, canSend: false, sendLabel: SEND_LABEL };
  }
  if (reply && !reply.found) return { tone: "bad", text: `No empire named ${targetName}.`, canSend: false, sendLabel: SEND_LABEL };
  if (reply?.found && !reply.ai) return { tone: "bad", text: "Only AI empires take gifts.", canSend: false, sendLabel: SEND_LABEL };
  // A town handed back counts as the AI values getting it back (its priced towns).
  const townValue = reply?.found && reply.ai ? townsValueToAi(reply.pricing?.townValues, give.towns) : 0;
  const value = netValueToAi({ give: { gold: give.gold }, ask: { gold: 0 } }) + townValue;
  if (value <= 0 && !give.towns?.length) {
    return { tone: "neutral", text: `Set what you give. A gift raises ${targetName}'s opinion of you. ${FADE_NOTE}`, canSend: false, sendLabel: SEND_LABEL };
  }
  if (!reply?.found || !reply.ai || !reply.gift || !reply.attitude) {
    return { tone: "neutral", text: `${targetName} would welcome the gift. ${FADE_NOTE}`, canSend: Boolean(reply), sendLabel: SEND_LABEL };
  }
  const { gift, attitude } = reply;
  const gain = giftOpinionGain(gift, value);
  if (gain <= 0) {
    const atCap = Math.round(gift.goodwillPoints) >= gift.maxPoints;
    return {
      tone: "bad",
      text: atCap
        ? `${targetName}'s opinion can't be raised further with gifts right now. ${FADE_NOTE}`
        : `Too small to change ${targetName}'s opinion: +1 costs about ${Math.ceil(gift.coinPerPoint)} coin.`,
      canSend: false,
      sendLabel: SEND_LABEL
    };
  }
  // Coin past the goodwill cap buys nothing: say how much counts instead of taking it.
  // A town is worth more than the cap on its own, so only its coin is held back.
  const useful = giftCoinToCap(gift);
  if (value > useful && give.gold > 0) {
    const coinUseful = Math.max(0, useful - townValue);
    const capNote = `gifts add up to +${gift.maxPoints} opinion in all.`;
    return {
      tone: "bad",
      text: townValue <= 0
        ? `Only about ${useful} coin of this would count: ${capNote} Give ${useful} coin or less.`
        : coinUseful > 0
          ? `Only about ${coinUseful} coin would count on top of the town: ${capNote} Give ${coinUseful} coin or less with it.`
          : `The town alone fills ${targetName}'s opinion as far as gifts go: ${capNote} Give it without coin.`,
      canSend: false,
      sendLabel: SEND_LABEL
    };
  }
  const after = attitude.score + gain;
  const from = ATTITUDE_LABEL[attitude.level];
  const to = ATTITUDE_LABEL[attitudeForScore(after)];
  const change = from === to ? `still ${to}` : `${from} → ${to}`;
  const reachesPleased = attitude.score < ATTITUDE_MIN_SCORE.PLEASED && after >= ATTITUDE_MIN_SCORE.PLEASED;
  const target = nextTargetScore(after);
  const more = target === undefined ? undefined : giftToReach({ ...gift, goodwillPoints: Math.min(gift.maxPoints, gift.goodwillPoints + value / gift.coinPerPoint) }, after, target);
  const allianceHint = reachesPleased
    ? " Pleased is enough for an oath of fealty."
    : target === ATTITUDE_MIN_SCORE.PLEASED && more !== undefined
      ? ` About ${more} more coin would make them Pleased, enough for an oath of fealty.`
      : "";
  // An alliance refusal opinion can't fix (bloc size, a recent fight, a broken truce) outranks the promise.
  // An AI that refuses only as liege may still swear to the player (it is at war with one of their Houses): say that side.
  const next = allianceHint && reply.allianceRefusal
    ? swornOathHint(reply.pricing?.required.aiSworn, gift, attitude.score, reachesPleased, more) ?? ` Gifts won't win their oath right now: ${reply.allianceRefusal}`
    : allianceHint;
  return { tone: "good", text: `${targetName}'s opinion of you: +${gain} (${change}).${next} ${FADE_NOTE}`, canSend: true, sendLabel: SEND_LABEL };
};

/** The least coin that lifts the AI to its next attitude, if the player can afford it and gifts can get there. */
export const suggestedGift = (reply: DiplomacyStanceReply | undefined, own: DiplomacyGoods): DiplomacyTerms | undefined => {
  if (!reply?.found || !reply.ai || !reply.gift || !reply.attitude) return undefined;
  const target = nextTargetScore(reply.attitude.score);
  const coin = target === undefined ? undefined : giftToReach(reply.gift, reply.attitude.score, target);
  if (coin === undefined || coin <= 0 || coin > own.gold) return undefined;
  return { give: { gold: coin }, ask: { gold: 0 } };
};
