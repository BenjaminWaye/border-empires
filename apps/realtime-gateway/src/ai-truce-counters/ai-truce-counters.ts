// How AI truces come about: gateway_ai_truce_total by outcome, the AI's
// stance, whether the deal would close its last front, and who it deals with.
// Gateway events carry the same facts but fall out of the event buffer within
// minutes (docs/ai-conquest-plan.md Phase 0).
import type { AiDiplomacyStanceKind } from "../ai-diplomacy-stance/ai-diplomacy-stance.js";
import type { AiFrontState } from "../ai-diplomacy-stance/ai-last-front.js";

/**
 * offered / withheld_last_front: the AI's own proposals (withheld: it wanted
 * peace but the truce would close its last front). The rest answer an offer.
 */
export type AiTruceOutcome = "offered" | "withheld_last_front" | "accept" | "decline" | "counter" | "settlement_failed" | "response_failed";

export type AiTruceSample = {
  outcome: AiTruceOutcome;
  stance: AiDiplomacyStanceKind | "UNAVAILABLE";
  front: AiFrontState | "UNAVAILABLE";
  counterparty: "ai" | "human";
};

export const createAiTruceCounters = () => {
  // Bounded: every label is a closed set, so at most a few hundred series.
  const totals = new Map<string, number>();
  return {
    increment: ({ outcome, stance, front, counterparty }: AiTruceSample): void => {
      const labels = `outcome="${outcome}",stance="${stance}",front="${front}",counterparty="${counterparty}"`;
      totals.set(labels, (totals.get(labels) ?? 0) + 1);
    },
    /** Starts and ends with a newline, like the other sources /metrics appends. */
    renderPrometheus: (): string =>
      "\n" + ["# TYPE gateway_ai_truce_total counter", ...[...totals].sort(([a], [b]) => a.localeCompare(b)).map(([labels, total]) => `gateway_ai_truce_total{${labels}} ${total}`)].join("\n") + "\n"
  };
};
export type AiTruceCounters = ReturnType<typeof createAiTruceCounters>;
/** The process's counters, appended to /metrics (http-routes.ts). */
export const aiTruceCounters = createAiTruceCounters();
