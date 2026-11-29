// @vitest-environment happy-dom
// Owner, 2026-11-29: every treaty is fealty with one liege and one sworn House.
// The deal screen offers both sides toward any House, and the AI prices each
// side separately (gateway ai-fealty-sworn-pricing.ts): its price and refusal
// for being sworn come as pricing.required.aiSworn and aiSwornRefusal.
import { describe, expect, it } from "vitest";

import { suggestedDeal, tradeVerdict, type DiplomacyStanceReply, type TradeSelection } from "../client-diplomacy-trade/client-diplomacy-trade-view.js";
import { profileHtml, type ProfileInput } from "../client-hud-v2/client-hud-v2-profile.js";

type AiReply = Extract<DiplomacyStanceReply, { found: true; ai: true }>;
const reply: AiReply = {
  targetPlayerName: "Milo",
  found: true,
  targetPlayerId: "ai-1",
  ai: true,
  aiSwornRefusal: "Milo is more than twice your size and won't swear fealty to you. You could swear fealty to it instead.",
  pricing: { required: { truce12: 10, truce24: 15, alliance: 0, aiSworn: null }, aiHoldings: { gold: 0 } }
};
const selection = (fealty: "SWEAR" | "DEMAND"): TradeSelection => ({ kind: "alliance", durationHours: 12, terms: { give: { gold: 0 }, ask: { gold: 0 } }, fealty });

describe("the deal screen prices the side you pick", () => {
  it("a big AI would take your fealty, but refuses to swear its own", () => {
    expect(tradeVerdict({ targetName: "Milo", reply, selection: selection("SWEAR"), own: { gold: 0 }, cooldownRemainingMs: 0 })).toMatchObject({
      tone: "good", sendLabel: "Swear fealty", text: expect.stringContaining("Milo would accept your fealty")
    });
    expect(tradeVerdict({ targetName: "Milo", reply, selection: selection("DEMAND"), own: { gold: 0 }, cooldownRemainingMs: 0 })).toMatchObject({
      tone: "bad", sendLabel: "Demand fealty", text: expect.stringContaining("won't swear fealty to you")
    });
    expect(suggestedDeal(reply, selection("DEMAND"), { gold: 1_000 })).toBeUndefined();
  });

  it("asks the tribute a bigger AI wants to swear fealty", () => {
    const { aiSwornRefusal: _refusal, ...rest } = reply;
    const tribute: AiReply = { ...rest, pricing: { ...reply.pricing!, required: { ...reply.pricing!.required, aiSworn: 300 } } };
    expect(tradeVerdict({ targetName: "Milo", reply: tribute, selection: selection("DEMAND"), own: { gold: 1_000 }, cooldownRemainingMs: 0 }).text)
      .toContain("wants about 300 more coin");
    expect(suggestedDeal(tribute, selection("DEMAND"), { gold: 1_000 })).toEqual({ give: { gold: 300 }, ask: { gold: 0 } });
  });
});

describe("profile pacts", () => {
  const input = (allianceFealty: Record<string, { liegePlayerId: string | null }>): ProfileInput => ({
    id: "p2", name: "Vasker", color: "#6a8f3a", relation: { kind: "none" }, entry: undefined,
    career: "loading", holdings: "loading", truceBreaks: [],
    pacts: { allies: ["p3", "p4", "p5"], activeTruces: [], allianceFealty },
    nameOf: (id) => id, nowMs: 0
  });

  it("tags each bond from the profile House's side: its liege, a House sworn to it, or a legacy oath", () => {
    const host = document.createElement("div");
    host.innerHTML = profileHtml(input({ p3: { liegePlayerId: "p3" }, p4: { liegePlayerId: "p2" }, p5: { liegePlayerId: null } }));
    const tags = Array.from(host.querySelectorAll(".v2p-tag-ally")).map((tag) => tag.textContent);
    expect(tags).toEqual(["Liege", "Sworn", "Oath"]);
    expect(host.textContent).not.toMatch(/\bAlly\b/);
  });
});
