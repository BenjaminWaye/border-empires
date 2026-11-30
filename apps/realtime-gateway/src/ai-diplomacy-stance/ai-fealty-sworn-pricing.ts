// What an AI wants to swear fealty to the requester: the requester pressed
// "Demand fealty", so the AI would be the sworn House and the requester its
// liege (owner, 2026-11-29: every treaty is fealty). It starts from the AI's
// price for being liege (ai-diplomacy-pricing.ts) and its refusals, then
// weighs size, the garrisoned tiles fealty compares:
//   - an AI at least FEALTY_SIZE_RATIO times the requester's size won't swear
//     to it at any price: a much bigger House doesn't kneel to a small one;
//   - a bigger AI asks tribute, AI_SWORN_TRIBUTE_HOURS of its income for each
//     time the requester's size it holds (12h to 24h);
//   - an AI the requester's size or smaller asks what it would as liege.
import { FEALTY_SIZE_RATIO } from "@border-empires/shared";

/** Hours of the AI's income, per time the requester's size, that a bigger AI asks to swear fealty. */
export const AI_SWORN_TRIBUTE_HOURS = 12;

export type AiSwornPrice = { price: number | null; refusal?: string };

export const aiSwornPrice = (input: {
  aiName: string;
  /** The AI's price as liege, null when it refuses. */
  alliance: number | null;
  allianceRefusal: string | undefined;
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
  if (size <= 1) return { price: input.alliance };
  return { price: input.alliance + input.hoursToCoin(AI_SWORN_TRIBUTE_HOURS * size) };
};
