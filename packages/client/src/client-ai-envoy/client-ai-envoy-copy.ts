// What an AI House's envoy says on first contact (shared ai-envoy.ts). The
// owner's framing (2026-11-29): nobles fighting for one world, where
// dominance is the only way unless you go for economic victory. So the tone
// is proud, transactional or threatening, never a friendly helper. Lore:
// docs/lore/galactic-lore.md §2 (Houses, the Sector Contest) and §8 (fealty:
// the oath binds no tribute, but a House may ask a price before it accepts one).
import { aiEnvoyHash, type AiEnvoyVoice } from "@border-empires/shared";

/** Longest a line may be: the card is read on a phone. */
export const AI_ENVOY_LINE_MAX = 140;

export const AI_ENVOY_LINES: Record<AiEnvoyVoice, readonly string[]> = {
  // Warlike and Vengeful Houses: a demand. Fealty and a price, or war.
  DEMAND: [
    "Only one House leaves this world with a dukedom. Swear fealty, pay our price, and keep your foothold.",
    "We did not cross the dark to share a Sector. Kneel and pay tribute, or we take what you hold.",
    "The Court rewards dominance, not neighbours. Swear to us and pay, or watch your borders burn.",
    "Your banners are close enough to count. Swear fealty and pay, and you live. Refuse, and we come for your towns."
  ],
  // Measured and Conciliatory Houses: a truce while both sides grow.
  TRUCE: [
    "Every House here wants the dukedom, ours too. Not yet. A truce while we both grow, and we settle it later.",
    "War this early only feeds the strongest. Buy us a truce, and we both come to the fight stronger.",
    "We will not bleed for a border this young. A truce, for a price, and we each build in peace for now.",
    "The Court watches who wastes their strength early. Let us not be the fools. A truce, while we both grow."
  ],
  // Merchant Houses: trade, and Coin as the road to winning.
  TRADE: [
    "Conquest is one road to the dukedom. Ours is Coin. Trade with us and grow rich while the others bleed.",
    "Let the warlords fight over mud. Coin buys this world in the end. Trade with us and share the profit.",
    "A rich House needs no army to win. Trade us your surplus, and we will see whom the Court names Duke.",
    "We came to buy this world, not burn it. Our markets for your goods, and both our coffers fill."
  ]
};

/** The House's line for its voice, picked by House id so the same House always says the same thing. */
export const aiEnvoyLine = (voice: AiEnvoyVoice, targetPlayerId: string): string => {
  const pool = AI_ENVOY_LINES[voice];
  return pool[aiEnvoyHash(targetPlayerId) % pool.length]!;
};
