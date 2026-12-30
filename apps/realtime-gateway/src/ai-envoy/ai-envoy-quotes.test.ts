import { describe, expect, it } from "vitest";
import { createSeededAiDiplomacyResponder } from "../seeded-ai-diplomacy-responder/seeded-ai-diplomacy-responder.js";
import { AI_ID, HUMAN_ID, NOW, baseRequest, foughtLately, makeDeps, snapshotFor, touchingTiles } from "../seeded-ai-diplomacy-responder/seeded-ai-diplomacy-responder-test-helpers.js";
import { ENVOY_QUOTE_TTL_MS, createAiEnvoyQuotes } from "./ai-envoy-quotes.js";

const terms = (give: number, ask = 0) => ({ give: { gold: give }, ask: { gold: ask } });
const honours = (quotes: ReturnType<typeof createAiEnvoyQuotes>, give: number, extra: object = {}) =>
  quotes.honours({ playerId: "p", aiPlayerId: "ai", terms: terms(give), now: 2_000, ...extra });

describe("the price on an envoy's card", () => {
  it("holds for one offer that pays it", () => {
    const quotes = createAiEnvoyQuotes();
    quotes.keep("p", "ai", 4, 1_000);
    expect(honours(quotes, 3)).toBe(false);
    expect(honours(quotes, 4)).toBe(true);
    expect(honours(quotes, 4)).toBe(false);
  });

  it("does not hold after an attack on that House, for long, or with more than coin asked", () => {
    const quotes = createAiEnvoyQuotes();
    quotes.keep("p", "ai", 4, 1_000);
    expect(honours(quotes, 4, { lastPlayerAttackAt: 1_500 })).toBe(false);
    quotes.keep("p", "ai", 4, 1_000);
    expect(honours(quotes, 4, { now: 1_001 + ENVOY_QUOTE_TTL_MS })).toBe(false);
    quotes.keep("p", "ai", 4, 1_000);
    expect(honours(quotes, 4, { terms: { give: { gold: 4 }, ask: { gold: 0, coinPerMinute: 1 } } })).toBe(false);
    expect(honours(quotes, 4, { lastPlayerAttackAt: 500 })).toBe(true);
  });

  it("stays bounded, dropping the oldest and the spent", () => {
    const quotes = createAiEnvoyQuotes(2);
    for (const id of ["a", "b", "c"]) quotes.keep("p", id, 1, 1_000);
    expect(quotes.size()).toBe(2);
    quotes.keep("p", "d", 1, 1_001 + ENVOY_QUOTE_TTL_MS);
    expect(quotes.size()).toBe(1);
    expect(quotes.renderPrometheus()).toContain('outcome="evicted"} 1');
  });

  // Regression (fast playtest run 12, pt-explorer): "Accept 12h truce · 4 coin" was declined for a dearer counter.
  it("is what the House answers with, though it would ask more now", async () => {
    const answer = async (quoted: boolean) => {
      const { deps, acceptTruce } = makeDeps(
        snapshotFor(AI_ID, { manpower: 800, manpowerCap: 1000, score: 100, incomePerMinute: 2, tiles: touchingTiles }),
        snapshotFor(HUMAN_ID, { manpower: 800, manpowerCap: 1000, score: 100, gold: 67 }),
        foughtLately()
      );
      const envoyQuotes = createAiEnvoyQuotes();
      if (quoted) envoyQuotes.keep(HUMAN_ID, AI_ID, 4, NOW - 60_000);
      await createSeededAiDiplomacyResponder({ ...deps, envoyQuotes }).maybeAutoRespondToSeededAiTruce({ ...baseRequest, durationHours: 12, terms: terms(4) });
      return acceptTruce.mock.calls.length;
    };
    expect(await answer(false)).toBe(0);
    expect(await answer(true)).toBe(1);
  });
});
