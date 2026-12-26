// What an AI wants for a truce or alliance with one player, Civ-style. Prices
// are hours of the AI's own income: a poor AI asks little whoever is buying,
// so a strong economy can buy off weak neighbours cheaply. A truce costs:
//   - 2h between empires where the player hasn't attacked the AI in the last day
//   - 12h for neighbours who attacked the AI in the last day, 24h at war, 48h if the AI is winning
//   - 48h too when it would close a boxed-in AI's last open front (ai-last-front.ts), unless the AI is suing for peace
//   - plus 1h per tile the player recently took from the AI (reparations)
//   - scaled by attitude, and up 50% for every truce the player bought recently
//     while taking the AI's land (peaceful renewals aren't surcharged)
//   - minus the base price when the AI is desperate and the requester is a neighbour or at war
//   - refused while the AI could still win back land it lost (ai-war-outlook.ts
//     RETAKE_NOW / HOLD_FOR_REFILL), so a land grab can't be locked in with a truce,
//     unless the deal hands back one of the towns the player took from it:
//     that is reparations, and the usual price applies (pricing.townReturn)
//   - up 50% within 30 min of the player attacking (fresh aggression). In that
//     window the AI only refuses outright when it has a counter-attack ready
//     and the border is worth it (ai-retaliation-readiness.ts), and it never
//     pays for peace with someone who just attacked it.
// The AI's temperament (ai-diplomacy-temperament.ts) scales the base price,
// reparations and what it pays for peace.
// An AI that is losing a war will pay for peace instead (the loser pays),
// but only once per war and never more than a quarter of its coin. An AI
// suing for peace (ai-war-outlook.ts: losing ground fast with no reload that
// could stop it) pays even right after being attacked, and pays for the land
// it expects to lose -- an hour of income a tile, up to 12h and 40% of its coin. Losing
// also overrides fury: an AI that hates you still wants a war it is losing
// over -- unless you broke a truce with it, which it never deals past.
// Alliances need an AI that is at least Pleased, hasn't fought the player for
// a day, and, to be the player's liege, isn't at war with any House bound to
// the player by oath (ai-enemy-allies.ts; it may still swear to the player:
// sworn Houses of one liege may fight each other, owner 2026-12-25);
// the AI never pays to join one. An AI below Pleased that payments could still win over (the
// goodwill cap allows it) asks tribute instead of refusing: the coin that
// lifts it to Pleased -- deal payments count as goodwill once accepted.
// Past that an alliance costs nothing: it is earned, not bought.
// An alliance is a pledge to help the bloc's largest member win, so a big AI
// gladly allies a small House it can't reach. A weak *neighbour* is different:
// allying it means giving up land it could take, so an AI at least
// WEAK_NEIGHBOUR_STRENGTH_RATIO times stronger refuses while that land is worth
// taking -- a town or resource near its border that no fort covers
// (ai-conquest-worth.ts). Fortified or worthless border land: it allies as usual
// (owner rule, Playtest Run 4 follow-up).
// Every alliance is fealty (owner, 2026-11-29): one liege, one sworn House.
// The price above is for the AI as liege (the requester swears fealty): a
// House swearing to the AI never hands anyone else the crown, so realm size
// doesn't matter there. The other side, the requester demanding the AI's
// fealty, is priced by ai-fealty-sworn-pricing.ts: the same refusals (an AI
// losing a war to the requester may surrender past the fight and its
// attitude), then near Diplomatic Dominance survival against ambition
// (ai-fealty-survival.ts), then a House much bigger than the requester
// refuses outright and a somewhat bigger one asks tribute.
import { GOODWILL_POINTS_PER_INCOME_HOUR, LONG_TRUCE_PRICE_MULTIPLIER, type AiDiplomacyPricing, type TrucePriceParts, type DiplomacyGoods, type ReturnableTown } from "@border-empires/shared";

import type { DiplomacyMemoryView } from "../ai-diplomacy-memory/ai-diplomacy-memory.js";
import { ATTITUDE_RANK, type AiAttitude, type AiOpinion } from "./ai-diplomacy-opinion.js";
import type { AiDiplomacyStanceKind } from "./ai-diplomacy-stance.js";
import { AI_TEMPERAMENTS, type AiTemperament } from "./ai-diplomacy-temperament.js";
import { joinNames } from "./ai-enemy-allies.js";
import type { AiRetaliationReadiness } from "./ai-retaliation-readiness.js";
import { isOverrun, type AiWarOutlook } from "./ai-war-outlook.js";
import { pricedReturnableTowns } from "./ai-town-return-value.js";
import { aiSwornPrice, aiSwornRefusal } from "./ai-fealty-sworn-pricing.js";
import type { FealtyRealmSizes } from "./ai-fealty-survival.js";

export const TRUCE_HOURS = { apartAtPeace: 2, neighboursAtPeace: 12, atWar: 24, aiWinning: 48 } as const;
export const REPARATION_HOURS_PER_TILE = 1;
export const REPEAT_TRUCE_SURCHARGE = 0.5;
export const LONG_TRUCE_MULTIPLIER = LONG_TRUCE_PRICE_MULTIPLIER;
export const ATTITUDE_PRICE_MULTIPLIER: Record<AiAttitude, number> = { FURIOUS: 2, ANNOYED: 1.5, CAUTIOUS: 1, PLEASED: 0.75, FRIENDLY: 0.5 };
/** A desperate AI waives the base price for neighbours and opponents; reparations remain. */
export const DESPERATE_DISCOUNT = 0;
/** Most a losing AI pays for peace: hours of its own income, and share of its coin. */
export const AI_PEACE_PAYMENT_HOURS = 6;
export const AI_PEACE_PAYMENT_COIN_SHARE = 0.25;
/** The same caps for an AI suing for peace: it pays for the land it expects to lose, within these. */
export const AI_SUING_MAX_PAYMENT_HOURS = 12;
export const AI_SUING_COIN_SHARE = 0.4;
/** The "fresh aggression" window after the player attacks: surcharged, refused when the AI can strike back. */
export const TRUCE_COOLDOWN_AFTER_ATTACK_MS = 30 * 60_000;
export const FRESH_ATTACK_SURCHARGE = 0.5;
export const ALLIANCE_NO_FIGHTING_MS = 24 * 60 * 60_000;
/** How long after attacking an AI a neighbour still pays the 12h neighbour price instead of the 2h peace price. */
export const NEIGHBOUR_PRICE_WINDOW_MS = 24 * 60 * 60_000;
/** Alliances are earned, Civ VI-style: Pleased and a day without fighting, then free. Gifts lift attitude to Pleased. */
export const ALLIANCE_HOURS: Partial<Record<AiAttitude, number>> = { PLEASED: 0, FRIENDLY: 0 };
/** A neighbour this much weaker than the AI is one it could conquer, so it allies only if the land isn't worth it. */
export const WEAK_NEIGHBOUR_STRENGTH_RATIO = 1.5;

/** Income floor so prices never collapse to zero: 10 coin a day, in coin/min. */
export const MIN_INCOME_PER_MINUTE = 10 / (24 * 60);
/**
 * Least coin one goodwill point costs. A point is 10 minutes of the AI's
 * income, which on the price floor would be under a tenth of a coin: capped
 * goodwill, and so a free alliance, for 2 coin at season start.
 */
export const MIN_COIN_PER_GOODWILL_POINT = 2;

/**
 * What "an hour of income" means for goodwill: the AI's own, divided by its
 * temperament's gift value, so a point costs at least MIN_COIN_PER_GOODWILL_POINT
 * even for a Merchant.
 */
export const goodwillIncomePerHour = (aiIncomePerMinute: number, giftValue = 1): number =>
  Math.max(MIN_COIN_PER_GOODWILL_POINT * GOODWILL_POINTS_PER_INCOME_HOUR, ((Number.isFinite(aiIncomePerMinute) ? aiIncomePerMinute : 0) * 60) / giftValue);

export type AiDiplomacyPricingResult = {
  pricing: AiDiplomacyPricing;
  /** Why a truce is off the table, when it is. */
  truceRefusal?: string;
  /** Why the AI won't be liege to the requester (the requester can't swear fealty to it). */
  allianceRefusal?: string;
  /** Why the AI won't swear fealty to the requester (the requester can't demand it). */
  aiSwornRefusal?: string;
};

/** Inside the fresh-aggression window: refuse only with a counter-attack ready on a border worth fighting for. */
const strikesBack = (retaliation: AiRetaliationReadiness | undefined, aiWinning: boolean): boolean =>
  retaliation === undefined || (retaliation.ready && (retaliation.boxedIn || aiWinning));

export const aiDiplomacyPricing = (input: {
  aiName: string;
  stanceKind: AiDiplomacyStanceKind;
  opinion: AiOpinion;
  memory: DiplomacyMemoryView;
  bordersTouch: boolean;
  aiIncomePerMinute: number;
  aiHoldings: DiplomacyGoods;
  requesterBrokeTruceWithAi: boolean;
  /**
   * The realms the AI would join by swearing fealty to the requester, weighed near Diplomatic
   * Dominance (ai-fealty-survival.ts). undefined: sizes unknown right now, so it won't swear.
   */
  fealtyRealm: FealtyRealmSizes | undefined;
  /**
   * Coin of goodwill that would lift the AI to Pleased (shared giftToReach), or
   * undefined when the goodwill cap stops payments from getting there.
   */
  giftToPleased?: number;
  /** Diplomatic Corps (AFC Chancery II): multiplier on what the requester pays for a truce. */
  requesterTruceCostMult?: number;
  /** Whether the AI could hit back right now. undefined: unknown, so it refuses inside the window as before. */
  retaliation?: AiRetaliationReadiness;
  /** The AI's fixed personality (ai-diplomacy-temperament.ts); Measured when omitted. */
  temperament?: AiTemperament;
  /** The AI's read on the next couple of hours of war; STEADY when omitted. */
  outlook?: AiWarOutlook;
  /** The truce would leave a boxed-in AI with no rival to attack (ai-last-front.ts). */
  closesLastFront?: boolean;
  /** How many times stronger the AI is than the requester (ai-diplomacy-stance.ts aiToRequesterStrength); 1 when omitted. */
  aiToRequesterStrength?: number;
  /**
   * How many times the requester's garrisoned tiles the AI holds (the size
   * fealty compares, FEALTY_SIZE_RATIO); falls back to aiToRequesterStrength.
   */
  aiToRequesterSize?: number;
  /** The requester holds unfortified towns or resources near the AI's border (ai-conquest-worth.ts). */
  requesterLandWorthTaking?: boolean;
  /** False when the AI's army can't cover one more war (ai-war-fronts.ts): it allies rather than conquer. */
  aiCanOpenFront?: boolean;
  /** Towns the requester holds that it could hand back (any empire's; only this AI's are priced). */
  returnableTowns?: readonly ReturnableTown[];
  /** This AI's id, to pick its own towns out of returnableTowns. */
  aiPlayerId?: string;
  /** Names of the requester's allies this AI is at war with (ai-enemy-allies.ts); it won't be their friend's liege. */
  requesterAlliesAtWarWithAi?: readonly string[];
  now: number;
}): AiDiplomacyPricingResult => {
  const temperament = input.temperament ?? AI_TEMPERAMENTS.MEASURED;
  const finite = (value: number): number => (Number.isFinite(value) ? value : 0);
  const aiIncome = Math.max(MIN_INCOME_PER_MINUTE, finite(input.aiIncomePerMinute));
  const hoursToCoin = (hours: number, perMinute: number): number => Math.round(hours * 60 * perMinute);
  const { opinion, memory, aiName } = input;
  const { war } = opinion;
  const aiHoldings = { ...(input.aiHoldings.resources ? { resources: input.aiHoldings.resources } : {}), gold: Math.max(0, Math.floor(input.aiHoldings.gold)) };

  // --- truce ---
  let truceRefusal: string | undefined;
  const minutesSinceAttack = memory.lastPlayerAttackAt === undefined ? undefined : (input.now - memory.lastPlayerAttackAt) / 60_000;
  // Betrayal is the one grudge losing doesn't soften: no paying a truce-breaker for a truce it can break again.
  const furyHolds = !war.aiLosing || input.requesterBrokeTruceWithAi;
  const freshAttack = minutesSinceAttack !== undefined && minutesSinceAttack * 60_000 < TRUCE_COOLDOWN_AFTER_ATTACK_MS;
  // Land it can still win back isn't for sale: grabbing tiles and running dry
  // doesn't buy a truce to keep them (owner, 2026-11-19). Peace returns once
  // the AI can no longer take the land back.
  const canRetake = war.atWar && (input.outlook?.kind === "RETAKE_NOW" || input.outlook?.kind === "HOLD_FOR_REFILL");
  const townValues = input.aiPlayerId
    ? pricedReturnableTowns(input.returnableTowns, input.aiPlayerId, aiIncome, temperament, REPARATION_HOURS_PER_TILE)
    : [];
  // Set when only the retake refusal stands in the way: a town handed back lifts it.
  let retakeOnly = false;
  if (opinion.attitude === "FURIOUS" && furyHolds) truceRefusal = `${aiName} is furious with you and won't talk peace.`;
  else if (canRetake) {
    retakeOnly = true;
    truceRefusal = `${aiName} wants to see how this war goes first: it means to win its land back.` +
      (townValues.length > 0 ? ` It would make peace if you returned ${townValues.length === 1 ? "the town" : "a town"} you took from it.` : "");
  } else if (freshAttack && minutesSinceAttack !== undefined && strikesBack(input.retaliation, war.aiWinning)) {
    const minutesLeft = Math.max(1, Math.ceil(TRUCE_COOLDOWN_AFTER_ATTACK_MS / 60_000 - minutesSinceAttack));
    truceRefusal = input.retaliation
      ? `You attacked ${aiName} ${Math.max(1, Math.round(minutesSinceAttack))} min ago and they have an army ready to strike back. They won't talk peace for another ${minutesLeft} min.`
      : `You attacked ${aiName} ${Math.max(1, Math.round(minutesSinceAttack))} min ago. They won't talk peace yet.`;
  }
  const priceTruce = (): { truce12: number | null; truce24: number | null; parts?: TrucePriceParts } => {
    let truce12: number | null = null;
    let truce24: number | null = null;
    let parts: TrucePriceParts | undefined;
    const suing = input.outlook?.kind === "SUE_FOR_PEACE" ? input.outlook : undefined;
    // Keeping its last front open is worth as much to the AI as a war it is winning, unless it is being overrun.
    const lastFront = input.closesLastFront === true && !isOverrun(input.outlook);
    if (war.aiLosing && !lastFront && !memory.aiAlreadyPaidThisWar && (!freshAttack || suing)) {
      // The loser pays: offer up to a capped sum to end a war it is losing.
      // Being overrun, it pays for the land it would otherwise lose.
      const hours = suing
        ? Math.min(AI_SUING_MAX_PAYMENT_HOURS, Math.max(AI_PEACE_PAYMENT_HOURS, suing.projectedLoss * REPARATION_HOURS_PER_TILE))
        : AI_PEACE_PAYMENT_HOURS;
      const payment = Math.min(
        hoursToCoin(hours * temperament.peacePayment, aiIncome),
        Math.floor(aiHoldings.gold * (suing ? AI_SUING_COIN_SHARE : AI_PEACE_PAYMENT_COIN_SHARE) * temperament.peacePayment)
      );
      truce12 = -payment;
      truce24 = -payment;
    } else if (war.aiLosing && !lastFront) {
      // A losing AI fresh from an attack still wants the war over, but the attacker pays for the ground it took.
      const reparationHours = freshAttack ? memory.tilesTakenFromAi * REPARATION_HOURS_PER_TILE * temperament.tileGrudge * (input.requesterTruceCostMult ?? 1) : 0;
      truce12 = hoursToCoin(reparationHours, aiIncome);
      truce24 = hoursToCoin(reparationHours * LONG_TRUCE_MULTIPLIER, aiIncome);
      if (truce12 > 0) {
        parts = {
          base: 0, baseReason: "atWar", attitude: opinion.attitude, attitudeMultiplier: 1, tilesTaken: memory.tilesTakenFromAi,
          reparations: truce12, trucesBought: 0, repeat: 0, freshAttack: 0
        };
      }
    } else {
      // Meeting is how empires discover each other, so nearly every known empire
      // borders you: the neighbour price is for neighbours who attacked this AI in
      // the last day. Someone the AI raided pays the peace price.
      const attackedLately = memory.lastPlayerAttackAt !== undefined && input.now - memory.lastPlayerAttackAt < NEIGHBOUR_PRICE_WINDOW_MS;
      const baseHours = lastFront ? TRUCE_HOURS.aiWinning : war.atWar
        ? war.aiWinning ? TRUCE_HOURS.aiWinning : TRUCE_HOURS.atWar
        : input.bordersTouch && attackedLately ? TRUCE_HOURS.neighboursAtPeace : TRUCE_HOURS.apartAtPeace;
      const reparationHours = memory.tilesTakenFromAi * REPARATION_HOURS_PER_TILE * temperament.tileGrudge;
      const desperation = !lastFront && input.stanceKind === "SEEKING_PEACE" && (input.bordersTouch || war.atWar) ? DESPERATE_DISCOUNT : 1;
      // The repeat surcharge stops "take land, buy peace, repeat"; a House that
      // keeps renewing peace without taking the AI's land pays the same each time.
      const repeat = memory.tilesTakenFromAi >= 1 ? 1 + REPEAT_TRUCE_SURCHARGE * memory.truceDeals : 1;
      const fresh = freshAttack ? 1 + FRESH_ATTACK_SURCHARGE : 1;
      const hours = (baseHours * temperament.trucePrice * ATTITUDE_PRICE_MULTIPLIER[opinion.attitude] * desperation + reparationHours) * repeat * fresh;
      const corps = input.requesterTruceCostMult ?? 1;
      const minimumCoin = desperation === DESPERATE_DISCOUNT && reparationHours === 0 ? 0 : 1;
      truce12 = Math.max(minimumCoin, hoursToCoin(hours * corps, aiIncome));
      truce24 = Math.max(minimumCoin, hoursToCoin(hours * LONG_TRUCE_MULTIPLIER * corps, aiIncome));
      // The same sum in steps, each rounded as a running total so the parts add up to truce12.
      const attitudeMultiplier = ATTITUDE_PRICE_MULTIPLIER[opinion.attitude];
      const baseHoursPriced = baseHours * temperament.trucePrice * attitudeMultiplier * desperation;
      const steps = [baseHoursPriced, baseHoursPriced + reparationHours, (baseHoursPriced + reparationHours) * repeat, hours]
        .map((stepHours) => hoursToCoin(stepHours * corps, aiIncome));
      const [base = 0, withReparations = 0, withRepeat = 0] = steps;
      parts = {
        base: base + (truce12 - (steps[3] ?? truce12)),
        baseReason: war.atWar ? (war.aiWinning ? "aiWinning" : "atWar") : input.bordersTouch && attackedLately ? "attackedLately" : "peace",
        ...(lastFront ? { lastFront: true as const } : {}),
        attitude: opinion.attitude,
        attitudeMultiplier,
        tilesTaken: memory.tilesTakenFromAi,
        reparations: withReparations - base,
        trucesBought: repeat > 1 ? memory.truceDeals : 0,
        repeat: withRepeat - withReparations,
        freshAttack: (steps[3] ?? withRepeat) - withRepeat
      };
    }
    return { truce12, truce24, ...(parts ? { parts } : {}) };
  };
  const { truce12, truce24, parts: truceParts } = truceRefusal ? { truce12: null, truce24: null, parts: undefined } : priceTruce();
  // Never a payment from the AI on top of getting its town back.
  const floorAtZero = (price: number | null): number | null => (price === null ? null : Math.max(0, price));
  const retakePrices = retakeOnly && townValues.length > 0 ? priceTruce() : undefined;
  const townReturn = retakePrices ? { truce12: floorAtZero(retakePrices.truce12), truce24: floorAtZero(retakePrices.truce24) } : undefined;

  // --- alliance ---
  // Refusals that hold whichever side of the bond the AI would take.
  let eitherSideRefusal: string | undefined;
  const foughtRecently = memory.lastCombatAt !== undefined && input.now - memory.lastCombatAt < ALLIANCE_NO_FIGHTING_MS;
  // Below Pleased, tribute that wins the AI over stands in for the attitude it lacks.
  const belowPleased = ATTITUDE_RANK[opinion.attitude] < ATTITUDE_RANK.PLEASED;
  const tribute = belowPleased && input.giftToPleased !== undefined ? Math.max(0, Math.ceil(input.giftToPleased)) : undefined;
  const strength = finite(input.aiToRequesterStrength ?? 1) || 1;
  const wouldRatherConquer = input.bordersTouch && strength >= WEAK_NEIGHBOUR_STRENGTH_RATIO && input.requesterLandWorthTaking === true &&
    input.aiCanOpenFront !== false;
  const enemyAllies = input.requesterAlliesAtWarWithAi ?? [];
  // Refusals that don't depend on bloc sizes come first, so the player hears the real reason.
  if (input.requesterBrokeTruceWithAi) eitherSideRefusal = `${aiName} will never bind itself by oath to someone who broke a truce with them.`;
  else if (foughtRecently) eitherSideRefusal = `${aiName} won't bind itself by oath to an empire it fought within the last day.`;
  else if (wouldRatherConquer) eitherSideRefusal = `${aiName} would rather take your land. Fortify the towns and resources on your border with them, and they may think again.`;
  else if (belowPleased && tribute === undefined) eitherSideRefusal = `${aiName} doesn't think well enough of you for a bond of fealty.`;
  // Only as liege, and no tribute buys it: the AI won't take in its enemy's friend mid-war. Swearing to the
  // requester is fine: Houses sworn to the same liege may fight each other.
  const allianceRefusal = enemyAllies.length > 0 && !input.requesterBrokeTruceWithAi && !foughtRecently
    ? `${aiName} is at war with ${joinNames(enemyAllies)} and won't take the oath of a friend of theirs.`
    : eitherSideRefusal;
  const allianceHours = eitherSideRefusal ? undefined : tribute !== undefined ? ALLIANCE_HOURS.PLEASED : ALLIANCE_HOURS[opinion.attitude];
  const eitherSidePrice = allianceHours === undefined ? null : hoursToCoin(allianceHours, aiIncome) + (tribute ?? 0);
  const alliance = allianceRefusal ? null : eitherSidePrice;
  // Losing a war it can't turn around, the AI may kneel to the winner: a surrender past the fight and its mood.
  // Only once it has actually lost land: an outmatched AI that repelled an attack hasn't lost a war.
  const aiLosingWar = ((war.aiLosing && war.balance < 0) || input.outlook?.kind === "SUE_FOR_PEACE") && !canRetake;
  const surrendering = aiLosingWar && !input.requesterBrokeTruceWithAi;
  const aiToRequesterSize = finite(input.aiToRequesterSize ?? strength) || strength;
  const swornRefusal = aiSwornRefusal({
    aiName, eitherSideRefusal, surrendering, aiLosingWar, fealtyRealm: input.fealtyRealm, aiToRequesterSize,
    ...(input.aiToRequesterStrength !== undefined ? { aiToRequesterStrength: input.aiToRequesterStrength } : {})
  });
  const sworn = aiSwornPrice({
    aiName, alliance: surrendering ? 0 : eitherSidePrice, allianceRefusal: swornRefusal, surrendering, aiToRequesterSize,
    hoursToCoin: (hours) => hoursToCoin(hours, aiIncome)
  });

  return {
    pricing: {
      required: { truce12, truce24, alliance, aiSworn: sworn.price },
      aiHoldings,
      ...(townValues.length > 0 ? { townValues } : {}),
      ...(townReturn ? { townReturn } : {}),
      ...(truceParts ? { truceParts } : {})
    },
    ...(truceRefusal ? { truceRefusal } : {}),
    ...(allianceRefusal ? { allianceRefusal } : {}),
    ...(sworn.refusal ? { aiSwornRefusal: sworn.refusal } : {})
  };
};
