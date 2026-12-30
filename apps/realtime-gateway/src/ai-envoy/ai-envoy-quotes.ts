// The price on an envoy's card, kept so the House stands by it. The answer used to price the truce again: a card
// saying "Accept 12h truce · 4 coin" was met with "declined" and a counter for every coin the player had (fast
// playtest run 12, pt-explorer). One answer per card, for a while, and not once the player has attacked that House.
import type { DiplomacyTerms } from "@border-empires/shared";

export const ENVOY_QUOTE_TTL_MS = 30 * 60_000;
/** Far more cards than are ever open at once; the oldest quote goes first, counted as evicted. */
export const ENVOY_QUOTE_MAX = 2_000;

export type AiEnvoyQuoteOutcome = "kept" | "honoured" | "void_attacked" | "expired" | "evicted";

const coinOnly = (side: DiplomacyTerms["give"]): boolean => Object.entries(side).every(([key, value]) => key === "gold" || value === undefined);

export const createAiEnvoyQuotes = (max = ENVOY_QUOTE_MAX) => {
  const quotes = new Map<string, { price: number; at: number }>();
  const totals = new Map<AiEnvoyQuoteOutcome, number>();
  const count = (outcome: AiEnvoyQuoteOutcome): void => { totals.set(outcome, (totals.get(outcome) ?? 0) + 1); };
  const keyOf = (playerId: string, aiPlayerId: string): string => `${playerId}|${aiPlayerId}`;
  return {
    /** The 12h truce price a card shows; below 0 the House pays. */
    keep: (playerId: string, aiPlayerId: string, price: number, at: number): void => {
      const key = keyOf(playerId, aiPlayerId);
      quotes.delete(key);
      quotes.set(key, { price, at });
      count("kept");
      // Insertion order is age order, so the front of the map is where the old ones are.
      for (const [old, quote] of quotes) {
        if (at - quote.at > ENVOY_QUOTE_TTL_MS) count("expired");
        else if (quotes.size > max) count("evicted");
        else break;
        quotes.delete(old);
      }
    },
    /** Whether these terms are the card's: takes the quote, so it answers one offer. */
    honours: (input: { playerId: string; aiPlayerId: string; terms: DiplomacyTerms; lastPlayerAttackAt?: number | undefined; now: number }): boolean => {
      const key = keyOf(input.playerId, input.aiPlayerId);
      const quote = quotes.get(key);
      const { give, ask } = input.terms;
      if (!quote || !coinOnly(give) || !coinOnly(ask) || give.gold - ask.gold < quote.price) return false;
      quotes.delete(key);
      if (input.now - quote.at > ENVOY_QUOTE_TTL_MS) return count("expired"), false;
      if (input.lastPlayerAttackAt !== undefined && input.lastPlayerAttackAt >= quote.at) return count("void_attacked"), false;
      count("honoured");
      return true;
    },
    /** The player refused the card: its price goes with it. */
    drop: (playerId: string, aiPlayerId: string): void => { quotes.delete(keyOf(playerId, aiPlayerId)); },
    size: (): number => quotes.size,
    renderPrometheus: (): string =>
      "\n" + ["# TYPE gateway_ai_envoy_quote_total counter", ...[...totals].map(([outcome, total]) => `gateway_ai_envoy_quote_total{outcome="${outcome}"} ${total}`),
        "# TYPE gateway_ai_envoy_quotes gauge", `gateway_ai_envoy_quotes ${quotes.size}`].join("\n") + "\n"
  };
};
export type AiEnvoyQuotes = ReturnType<typeof createAiEnvoyQuotes>;
/** The process's quotes: written by the envoy card, read by the AI's answer. A restart forgets them, and the offer is priced afresh. */
export const aiEnvoyQuotes = createAiEnvoyQuotes();
