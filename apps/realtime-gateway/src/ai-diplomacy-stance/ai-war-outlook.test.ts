import { NO_DOMINANCE_RISK } from "./ai-fealty-survival.js";
import { describe, expect, it } from "vitest";

import type { DiplomacyMemoryView } from "../ai-diplomacy-memory/ai-diplomacy-memory.js";
import { computeAiOpinion } from "./ai-diplomacy-opinion.js";
import { aiDiplomacyPricing } from "./ai-diplomacy-pricing.js";
import { aiWarOutlook, type AiWarOutlook } from "./ai-war-outlook.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
// An AI with its army spent (50 of 1000) facing a rival with 600 ready.
const spent = { manpower: 50, manpowerCap: 1000, musterManpower: 0 };
const rival = { fightingStrength: 600, manpowerCap: 1000 };
const outlook = (overrides: Partial<Parameters<typeof aiWarOutlook>[0]> = {}) =>
  aiWarOutlook({ atWar: true, ai: { ...spent, nextRefillInMs: 3 * HOUR, nextRefillManpower: 700 }, rival, recentTilesLost: 5, recentTilesTaken: 0, rivalAttackedLately: true, ...overrides });

describe("aiWarOutlook", () => {
  it("sues for peace when losing ground fast with no reload in reach", () => {
    // 5 tiles in the last hour and a half is ~3.5 an hour: ~7 more by the 2h horizon.
    expect(outlook()).toEqual({ kind: "SUE_FOR_PEACE", projectedLoss: 7 });
  });

  it("holds out when its reload lands soon and out-muscles the rival", () => {
    expect(outlook({ ai: { ...spent, nextRefillInMs: 20 * MIN, nextRefillManpower: 700 } })).toEqual({ kind: "HOLD_FOR_REFILL", refillInMs: 20 * MIN });
  });

  it("counts the rival's reload when it lands first", () => {
    const ai = { ...spent, nextRefillInMs: 20 * MIN, nextRefillManpower: 700 };
    expect(outlook({ ai, rival: { ...rival, nextRefillInMs: 10 * MIN, nextRefillManpower: 400 } }).kind).toBe("SUE_FOR_PEACE");
    expect(outlook({ ai, rival: { ...rival, nextRefillInMs: 30 * MIN, nextRefillManpower: 400 } }).kind).toBe("HOLD_FOR_REFILL");
  });

  it("doesn't count a reload too small to fight back with", () => {
    expect(outlook({ ai: { ...spent, nextRefillInMs: 20 * MIN, nextRefillManpower: 100 } }).kind).toBe("SUE_FOR_PEACE");
  });

  // HOLD used to fire for any AI with a reload due, spent or not, so a level war read as "expects to win its land back"
  // and the tally's "lost 2+ more tiles" no longer counted as losing.
  it("only holds out for a reload when it is spent now", () => {
    const fit = { manpower: 600, manpowerCap: 1000, musterManpower: 0, nextRefillInMs: 90 * MIN, nextRefillManpower: 400 };
    // Fit enough to win the land back now: it fights on rather than waiting for a reload.
    expect(outlook({ ai: fit, rival: { fightingStrength: 550, manpowerCap: 1000 }, recentTilesLost: 2.5 }).kind).toBe("RETAKE_NOW");
    // A fading count left over from hours ago is no recent loss.
    expect(outlook({ ai: { ...spent, nextRefillInMs: 20 * MIN, nextRefillManpower: 700 }, recentTilesLost: 0.6 }).kind).toBe("STEADY");
  });

  // "Truce ends, take 3 tiles, get paid" could repeat every 12h and drain the AI.
  it("doesn't sue the same rival again within a day of paying it", () => {
    const now = 100 * HOUR;
    expect(outlook({ paidForPeaceAt: now - 23 * HOUR, now }).kind).toBe("STEADY");
    expect(outlook({ paidForPeaceAt: now - 25 * HOUR, now }).kind).toBe("SUE_FOR_PEACE");
  });

  it("stays steady when not losing ground lately or losing it slowly", () => {
    expect(outlook({ recentTilesLost: 2, recentTilesTaken: 2 }).kind).toBe("STEADY");
    expect(outlook({ recentTilesLost: 2 }).kind).toBe("STEADY");
    expect(outlook({ atWar: false }).kind).toBe("STEADY");
  });
});

// A losing AI never paid for peace with someone who had just attacked it, so the player overrunning it was never paid.
describe("an AI suing for peace", () => {
  const NOW = 100 * HOUR;
  const memory: DiplomacyMemoryView = {
    tilesTakenFromAi: 5, tilesTakenByAi: 0, recentTilesTakenFromAi: 5, recentTilesTakenByAi: 0, battles: 5, truceDeals: 0, goodwillCoin: 0,
    lastPlayerAttackAt: NOW - 5 * MIN, lastCombatAt: NOW - 5 * MIN, aiAlreadyPaidThisWar: false
  };
  const priced = (warOutlook: AiWarOutlook) => {
    const opinion = computeAiOpinion({ stanceKind: "SEEKING_PEACE", memory, requesterBrokeTruceWithAi: false, requesterTruceBreaksWithOthers: 0,
      requesterBrokeAllianceWithAi: false, bordersTouch: true, incomePerHour: 60, outlook: warOutlook, now: NOW });
    return aiDiplomacyPricing({ aiName: "Milo", stanceKind: "SEEKING_PEACE", opinion, memory, bordersTouch: true, aiIncomePerMinute: 1,
      aiHoldings: { gold: 10_000 }, requesterBrokeTruceWithAi: false, fealtyRealm: NO_DOMINANCE_RISK,
      retaliation: { readiness: 0.05, ready: false, boxedIn: false }, outlook: warOutlook, now: NOW });
  };

  it("pays right after being attacked, for the land it expects to lose", () => {
    // 7 tiles projected at an hour of income (60 coin) each.
    expect(priced({ kind: "SUE_FOR_PEACE", projectedLoss: 7 }).pricing.required.truce12).toBe(-420);
    // Steady, the attacker pays reparations instead.
    expect(priced({ kind: "STEADY" }).pricing.required.truce12).toBeGreaterThan(0);
    // Review of #3264: that price is all reparations, and the deal screen says so.
    const steady = priced({ kind: "STEADY" }).pricing;
    expect(steady.truceParts).toMatchObject({ base: 0, tilesTaken: 5, reparations: steady.required.truce12 });
  });

  it("pays at least the usual 6h and at most 12h of income", () => {
    expect(priced({ kind: "SUE_FOR_PEACE", projectedLoss: 1 }).pricing.required.truce12).toBe(-360);
    expect(priced({ kind: "SUE_FOR_PEACE", projectedLoss: 40 }).pricing.required.truce12).toBe(-720);
  });

  it("isn't losing while it expects its reload to win the land back", () => {
    const hold = computeAiOpinion({ stanceKind: "SEEKING_PEACE", memory, requesterBrokeTruceWithAi: false, requesterTruceBreaksWithOthers: 0,
      requesterBrokeAllianceWithAi: false, bordersTouch: true, incomePerHour: 60, outlook: { kind: "HOLD_FOR_REFILL", refillInMs: 20 * MIN }, now: NOW });
    expect(hold.war.aiLosing).toBe(false);
  });
});

// Owner, 2026-11-19: the AI shouldn't sell a truce to a player who grabbed its land and ran
// low on manpower while it can still take the land back.
describe("an AI that can win its land back", () => {
  it("reads as RETAKE_NOW when it lost ground but is strong enough right now", () => {
    expect(outlook({ ai: { ...spent, manpower: 700 } })).toEqual({ kind: "RETAKE_NOW" });
  });

  // Review of #2885: tiles an AI lost through its own failed attacks blocked its victim's truce.
  it("isn't RETAKE_NOW when the rival didn't attack it lately", () => {
    expect(outlook({ ai: { ...spent, manpower: 700 }, rivalAttackedLately: false }).kind).toBe("STEADY");
  });

  // Review of #2885: two spent empires (10 vs 5 of a 1000 cap) read as "can retake" and refused peace.
  it("needs a real army, not just more than a spent rival", () => {
    expect(outlook({ ai: { ...spent, manpower: 10 }, rival: { fightingStrength: 5, manpowerCap: 1000 } }).kind).toBe("STEADY");
  });

  const NOW = 100 * HOUR;
  const grabbed: DiplomacyMemoryView = {
    tilesTakenFromAi: 4, tilesTakenByAi: 0, recentTilesTakenFromAi: 4, recentTilesTakenByAi: 0, battles: 4, truceDeals: 0, goodwillCoin: 0,
    lastPlayerAttackAt: NOW - 2 * HOUR, lastCombatAt: NOW - 2 * HOUR, aiAlreadyPaidThisWar: false
  };
  const priced = (warOutlook: AiWarOutlook) => {
    const opinion = computeAiOpinion({ stanceKind: "WARY", memory: grabbed, requesterBrokeTruceWithAi: false, requesterTruceBreaksWithOthers: 0,
      requesterBrokeAllianceWithAi: false, bordersTouch: true, incomePerHour: 60, outlook: warOutlook, now: NOW });
    return aiDiplomacyPricing({ aiName: "Milo", stanceKind: "WARY", opinion, memory: grabbed, bordersTouch: true, aiIncomePerMinute: 1,
      aiHoldings: { gold: 10_000 }, requesterBrokeTruceWithAi: false, fealtyRealm: NO_DOMINANCE_RISK, outlook: warOutlook, now: NOW });
  };

  it("refuses a truce while it can retake the land, now or after a reload", () => {
    for (const warOutlook of [{ kind: "RETAKE_NOW" } as const, { kind: "HOLD_FOR_REFILL", refillInMs: 20 * MIN } as const]) {
      const result = priced(warOutlook);
      expect(result.pricing.required.truce12).toBeNull();
      expect(result.truceRefusal).toBe("Milo wants to see how this war goes first: it means to win its land back.");
    }
  });

  it("deals once it can no longer win the land back", () => {
    expect(priced({ kind: "STEADY" }).pricing.required.truce12).not.toBeNull();
  });
});
