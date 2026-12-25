// What an AI wants to swear fealty to the requester: the requester pressed
// "Demand fealty", so the AI would be the sworn House and the requester its
// liege (owner, 2026-11-29: every treaty is fealty). It starts from the AI's
// price for being liege (ai-diplomacy-pricing.ts) and its refusals, except
// two. Being at war with another House bound to the requester is no refusal:
// Houses sworn to one liege may fight each other (owner 2026-12-25). And an
// AI losing a war to the requester may surrender: it skips the "fought
// within the day", conquest and attitude refusals
// and asks nothing (a truce-breaker still gets no oath; owner 2026-11-30).
// Near Diplomatic Dominance it then weighs survival against ambition
// (ai-fealty-survival.ts). Last it weighs size, the garrisoned tiles fealty
// compares:
//   - an AI at least FEALTY_SIZE_RATIO times the requester's size won't swear
//     to it at any price: a much bigger House doesn't kneel to a small one;
//   - a bigger AI asks tribute, AI_SWORN_TRIBUTE_HOURS of its income for each
//     time the requester's size it holds (12h to 24h);
//   - an AI the requester's size or smaller asks what it would as liege.
import { FEALTY_SIZE_RATIO } from "@border-empires/shared";

import { fealtyRefusalLine, weighFealtySurvival, type FealtyRealmSizes } from "./ai-fealty-survival.js";

/** Hours of the AI's income, per time the requester's size, that a bigger AI asks to swear fealty. */
export const AI_SWORN_TRIBUTE_HOURS = 12;

/** Why the AI won't swear fealty to the requester, before size; undefined when it would. */
export const aiSwornRefusal = (input: {
  aiName: string;
  /** Why it won't be bound to the requester on either side: stands unless it is surrendering. */
  eitherSideRefusal: string | undefined;
  /** Losing a war to the requester, who never broke a truce with it. */
  surrendering: boolean;
  aiLosingWar: boolean;
  fealtyRealm: FealtyRealmSizes | undefined;
  aiToRequesterStrength?: number;
  /** How many times the requester's size the AI is: aiSwornPrice refuses at FEALTY_SIZE_RATIO. */
  aiToRequesterSize?: number;
}): string | undefined => {
  if (!input.surrendering && input.eitherSideRefusal) return input.eitherSideRefusal;
  // Size alone settles it: no need to weigh realms (or say it can't) for a House twice the requester's size.
  if ((input.aiToRequesterSize ?? 1) >= FEALTY_SIZE_RATIO) return undefined;
  if (!input.fealtyRealm) return `${input.aiName} can't weigh up fealty right now. Try again shortly.`;
  const verdict = weighFealtySurvival({ sizes: input.fealtyRealm, aiToRequesterStrength: input.aiToRequesterStrength, aiLosingWar: input.aiLosingWar });
  return verdict.refusal ? fealtyRefusalLine(input.aiName, verdict.refusal) : undefined;
};

export type AiSwornPrice = { price: number | null; refusal?: string };

export const aiSwornPrice = (input: {
  aiName: string;
  /** The AI's price before size, null when it refuses either side. */
  alliance: number | null;
  allianceRefusal: string | undefined;
  /** A House losing a war kneels for nothing (still never to one half its size). */
  surrendering?: boolean;
  /** How many times the requester's size the AI is. */
  aiToRequesterSize: number;
  hoursToCoin: (hours: number) => number;
}): AiSwornPrice => {
  if (input.allianceRefusal) return { price: null, refusal: input.allianceRefusal };
  if (input.alliance === null) return { price: null };
  const size = input.aiToRequesterSize > 0 ? input.aiToRequesterSize : 1;
  if (size >= FEALTY_SIZE_RATIO) {
    return { price: null, refusal: `${input.aiName} is more than twice your size and won't swear fealty to you. You could swear fealty to it instead.` };
  }
  if (size <= 1 || input.surrendering) return { price: input.alliance };
  return { price: input.alliance + input.hoursToCoin(AI_SWORN_TRIBUTE_HOURS * size) };
};
