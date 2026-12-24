import { describe, expect, it } from "vitest";
import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";

import { createAiTruceCounters } from "../ai-truce-counters/ai-truce-counters.js";
import { createSeededAiDiplomacyResponder } from "./seeded-ai-diplomacy-responder.js";
import { AI_ID, HUMAN_ID, baseRequest, makeDeps, quietContext, snapshotFor } from "./seeded-ai-diplomacy-responder-test-helpers.js";

const tiles = [
  { x: 0, y: 0, ownerId: AI_ID, terrain: "LAND" },
  { x: 1, y: 0, ownerId: HUMAN_ID, terrain: "LAND" }
] as PlayerSubscriptionSnapshot["tiles"];

const answer = async (terms?: { give: { gold: number }; ask: { gold: number } }) => {
  const truceCounters = createAiTruceCounters();
  const calls = makeDeps(
    snapshotFor(AI_ID, { manpower: 900, manpowerCap: 1000, score: 100, tiles }),
    snapshotFor(HUMAN_ID, { manpower: 900, manpowerCap: 1000, score: 100, gold: 5000, tiles }),
    quietContext({}, { aiAtPeaceWith: () => false })
  );
  const responder = createSeededAiDiplomacyResponder({ ...calls.deps, truceCounters });
  await responder.maybeAutoRespondToSeededAiTruce({ ...baseRequest, durationHours: 12, ...(terms ? { terms } : {}) });
  return { ...calls, metrics: truceCounters.renderPrometheus() };
};

describe("a truce offer that would close the AI's last front", () => {
  // Regression: the answer path never checked whether the AI was boxed in.
  it("is countered at the 48h price when offered for the 2h peace price", async () => {
    const { acceptTruce, requestTruce, metrics } = await answer({ give: { gold: 120 }, ask: { gold: 0 } });
    expect(acceptTruce).not.toHaveBeenCalled();
    expect(requestTruce).toHaveBeenCalledWith(AI_ID, "Human", 12, expect.objectContaining({ terms: { give: { gold: 0 }, ask: { gold: 2880 } } }));
    expect(metrics).toContain('gateway_ai_truce_total{outcome="counter",stance="WARY",front="LAST_FRONT",counterparty="human"} 1');
  });

  it("is still for sale at that price", async () => {
    const { acceptTruce, metrics } = await answer({ give: { gold: 2880 }, ask: { gold: 0 } });
    expect(acceptTruce).toHaveBeenCalledOnce();
    expect(metrics).toContain('outcome="accept"');
  });
});
