// What an AI House's envoy says on first contact (shared ai-envoy.ts). The
// owner's framing (2026-11-29): nobles fighting for one world, where
// dominance is the only way unless you go for economic victory. So the tone
// is proud, transactional or threatening, never a friendly helper, and since
// 2026-12-28 (owner) funny about it, in words that say plainly what is asked. Lore:
// docs/lore/galactic-lore.md §2 (Houses, the Sector Contest) and §8 (fealty:
// the oath binds no tribute, but a House may ask a price before it accepts one).
import { aiEnvoyHash, type AiEnvoyVoice } from "@border-empires/shared";

/** Longest a line may be: the card is read on a phone. */
export const AI_ENVOY_LINE_MAX = 140;

export const AI_ENVOY_LINES: Record<AiEnvoyVoice, readonly string[]> = {
  // Warlike and Vengeful Houses: support for their claim (an oath of fealty) and a gift, or else.
  DEMAND: [
    "Support our claim to this planet and send us a gift, and we shall leave your pitiful domain be. For now.",
    "What a charming little domain. Support our claim, send a gift, and it may still be yours tomorrow.",
    "This planet is ours. You are merely standing on it. Support our claim, bring a gift, and you may go on standing.",
    "We counted your soldiers. It did not take long. Support our claim, send a gift, and we shall look elsewhere. For now."
  ],
  // Measured and Conciliatory Houses: a 12h truce while both sides grow. The House may be the one paying, so no line asks for coin.
  TRUCE: [
    "We could fight today, but neither of us has finished unpacking. A truce for now. We can quarrel properly later.",
    "A war this early only helps whoever is watching. Shall we agree a truce and disappoint them?",
    "We could spend tonight fighting, or we could both sleep. Truce for twelve hours?",
    "Our generals want a war. Our accountants want a truce. Today we listen to the accountants."
  ],
  // Merchant Houses: trade, and Coin as the road to winning.
  TRADE: [
    "The others came to conquer this planet. We came to buy it. Trade with us, and we both get rich.",
    "War is terribly expensive. Sell us what you have too much of, and buy what you lack.",
    "You have goods. We have Coin. This need not be complicated. Let us trade.",
    "Let the others fight over mud. Trade with us, and we can both pay someone else to clean it up."
  ]
};

/** The House's line for its voice, picked by House id so the same House always says the same thing. */
export const aiEnvoyLine = (voice: AiEnvoyVoice, targetPlayerId: string): string => {
  const pool = AI_ENVOY_LINES[voice];
  return pool[aiEnvoyHash(targetPlayerId) % pool.length]!;
};

/** What supporting a claim means, under the speech (playtest 2026-12-28: "nothing says what fealty means"). */
export const AI_ENVOY_FEALTY_NOTE = "An oath of fealty: no attacks between you, and your land helps them win. Either side can end it.";
/** The oath button after its first tap. */
export const AI_ENVOY_OATH_CONFIRM = "Swear the oath?";
