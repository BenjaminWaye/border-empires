// Owner, 2026-11-29: every alliance is fealty, and the sender picks Swear
// (the AI would be liege) or Demand (the AI would be sworn). The AI prices
// each side: a much bigger House doesn't swear to a small one, and demanding a
// bigger House's fealty is costly.
import { pricingForFealtySide } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { memory, price } from "./ai-diplomacy-pricing-test-helpers.js";
import { AI_SWORN_TRIBUTE_HOURS, aiSwornPrice } from "./ai-fealty-sworn-pricing.js";
import { evaluationForFealtySide } from "./ai-fealty-side.js";

const pleased = { stanceKind: "OUTMATCHED" as const, bordersTouch: false, memory: memory({ goodwillCoin: 600 }), aiIncome: 1 };
const hours = (h: number): number => Math.round(h * 60);

describe("aiSwornPrice", () => {
  const base = { aiName: "Milo", alliance: 0, allianceRefusal: undefined, hoursToCoin: hours };

  it("refuses outright when the AI is at least twice the requester's size", () => {
    expect(aiSwornPrice({ ...base, aiToRequesterSize: 2 })).toEqual({ price: null, refusal: expect.stringContaining("more than twice your size") });
    expect(aiSwornPrice({ ...base, aiToRequesterSize: 40 }).price).toBeNull();
  });

  it("asks tribute that grows with how much bigger the AI is", () => {
    const small = aiSwornPrice({ ...base, aiToRequesterSize: 1.2 }).price!;
    const big = aiSwornPrice({ ...base, aiToRequesterSize: 1.9 }).price!;
    expect(small).toBe(hours(AI_SWORN_TRIBUTE_HOURS * 1.2));
    expect(big).toBeGreaterThan(small);
  });

  it("asks only its liege price when the requester is its size or bigger", () => {
    expect(aiSwornPrice({ ...base, alliance: 30, aiToRequesterSize: 1 })).toEqual({ price: 30 });
    expect(aiSwornPrice({ ...base, alliance: 30, aiToRequesterSize: 0.2 })).toEqual({ price: 30 });
  });

  it("keeps every refusal it has as liege", () => {
    expect(aiSwornPrice({ ...base, alliance: null, allianceRefusal: "Milo is furious.", aiToRequesterSize: 0.5 })).toEqual({ price: null, refusal: "Milo is furious." });
  });
});

describe("aiDiplomacyPricing prices both sides of fealty", () => {
  it("a much bigger AI takes a small House's fealty for free but won't swear its own", () => {
    const priced = price({ ...pleased, aiToRequesterSize: 10 });
    expect(priced.pricing.required.alliance).toBe(0);
    expect(priced.pricing.required.aiSworn).toBeNull();
    expect(priced.aiSwornRefusal).toContain("won't swear fealty to you");
    expect(priced).not.toHaveProperty("allianceRefusal");
  });

  it("a smaller AI swears fealty to a bigger requester for its usual price", () => {
    const priced = price({ ...pleased, aiToRequesterSize: 0.4 });
    expect(priced.pricing.required.aiSworn).toBe(priced.pricing.required.alliance);
  });

  it("falls back to military strength when sizes are unknown", () => {
    expect(price({ ...pleased, aiToRequesterStrength: 3 }).pricing.required.aiSworn).toBeNull();
    expect(price({ ...pleased, aiToRequesterStrength: 1.5 }).pricing.required.aiSworn).toBe(hours(AI_SWORN_TRIBUTE_HOURS * 1.5));
  });

  it("the side an offer names is the price and refusal every offer check reads", () => {
    const priced = price({ ...pleased, aiToRequesterSize: 10 });
    const evaluation = { pricing: priced.pricing, ...(priced.aiSwornRefusal ? { aiSwornRefusal: priced.aiSwornRefusal } : {}) };
    expect(evaluationForFealtySide(evaluation, true).pricing.required.alliance).toBe(0);
    const sworn = evaluationForFealtySide(evaluation, false);
    expect(sworn.pricing.required.alliance).toBeNull();
    expect(sworn.allianceRefusal).toContain("won't swear fealty to you");
    // A gateway older than the two-sided price: its one price stands for both sides.
    const { aiSworn: _sworn, ...oldRequired } = priced.pricing.required;
    expect(pricingForFealtySide({ ...priced.pricing, required: oldRequired }, false).required.alliance).toBe(0);
  });
});
