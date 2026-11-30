import { describe, expect, it } from "vitest";
import type { ClientMessage } from "@border-empires/shared";
import type { SocialSnapshot } from "../social-state/social-state-types.js";
import { createDiplomacyContactCounters, createDiplomacyContactGate, type DiplomacyContactGateDeps } from "./diplomacy-contact-gate.js";

const emptySocial = (): SocialSnapshot => ({
  allies: [], allianceFealty: {}, activeAllianceBreaks: [], recentAllianceBreaks: [], incomingAllianceRequests: [], outgoingAllianceRequests: [],
  incomingTruceRequests: [], outgoingTruceRequests: [], activeTruces: [], truceBreaksThisSeason: [], offerCooldowns: []
});

const truce = (target = "b"): ClientMessage => ({ type: "TRUCE_REQUEST", targetPlayerName: target.toUpperCase(), targetPlayerId: target, durationHours: 12 });

const gate = (overrides: Partial<DiplomacyContactGateDeps> = {}) => {
  const counters = createDiplomacyContactCounters();
  const check = createDiplomacyContactGate({
    resolvePlayerById: (id) => (["a", "b", "ai-1"].includes(id) ? { id } : undefined),
    resolvePlayerByName: (name) => (["A", "B"].includes(name) ? { id: name.toLowerCase() } : undefined),
    socialSnapshot: emptySocial,
    profileOf: async () => undefined,
    currentSeasonId: async () => "s2",
    foughtWith: () => false,
    counters,
    ...overrides
  });
  return { check, counters };
};

describe("diplomacy contact gate", () => {
  it("refuses truce, fealty and trade offers to a House never met, counting each kind", async () => {
    const { check, counters } = gate();
    expect(await check(truce(), "a")).toEqual({ type: "ERROR", code: "DIPLOMACY_NOT_MET", message: "Meet them first." });
    expect(await check({ type: "ALLIANCE_REQUEST", targetPlayerName: "B" }, "a")).toMatchObject({ code: "DIPLOMACY_NOT_MET" });
    expect(await check({ type: "RESOURCE_TRADE_REQUEST", targetPlayerName: "B", terms: { give: { gold: 0, resources: { FOOD: 1 } }, ask: { gold: 2 } } }, "a")).toMatchObject({ code: "DIPLOMACY_NOT_MET" });
    expect(counters.snapshot()).toMatchObject({ refused_truce: 1, refused_alliance: 1, refused_trade: 1 });
    expect(counters.renderPrometheus()).toContain('gateway_diplomacy_contact_total{outcome="refused_truce"} 1');
  });

  it("never gates answers to a received offer or other messages", async () => {
    const { check } = gate();
    expect(await check({ type: "TRUCE_ACCEPT", requestId: "r1" }, "a")).toBeUndefined();
    expect(await check({ type: "ALLIANCE_REJECT", requestId: "r1" }, "a")).toBeUndefined();
    expect(await check({ type: "RESOURCE_TRADE_ACCEPT", offerId: "o1" }, "a")).toBeUndefined();
  });

  it("lets an offer through to a House in this season's stored met set, but not last season's", async () => {
    expect(await gate({ profileOf: async () => ({ metPlayerIds: ["b"], metPlayersSeasonId: "s2" }) }).check(truce(), "a")).toBeUndefined();
    expect(await gate({ profileOf: async () => ({ metPlayerIds: ["b"], metPlayersSeasonId: "s1" }) }).check(truce(), "a")).toMatchObject({ code: "DIPLOMACY_NOT_MET" });
  });

  it("trusts the stored set when the season can't be read, and counts that", async () => {
    const { check, counters } = gate({ profileOf: async () => ({ metPlayerIds: ["b"], metPlayersSeasonId: "s1" }), currentSeasonId: async () => { throw new Error("down"); } });
    expect(await check(truce(), "a")).toBeUndefined();
    expect(counters.snapshot().season_unknown).toBe(1);
  });

  it("counts pacts, pending offers either way, envoy cards and remembered AI combat as contact", async () => {
    const withSocial = (patch: Partial<SocialSnapshot>) => gate({ socialSnapshot: () => ({ ...emptySocial(), ...patch }) }).check(truce(), "a");
    expect(await withSocial({ allies: ["b"] })).toBeUndefined();
    expect(await withSocial({ incomingTruceRequests: [{ id: "r", fromPlayerId: "b", toPlayerId: "a", createdAt: 0, expiresAt: 1, durationHours: 12 }] })).toBeUndefined();
    expect(await withSocial({ truceBreaksThisSeason: [{ targetPlayerId: "b", targetPlayerName: "B", brokenAt: 0 }] })).toBeUndefined();
    expect(await gate({ profileOf: async () => ({ aiEnvoyShownIds: ["ai-1"], aiEnvoyShownSeasonId: "s2" }) }).check(truce("ai-1"), "a")).toBeUndefined();
    expect(await gate({ foughtWith: (a, b) => a === "a" && b === "ai-1" }).check(truce("ai-1"), "a")).toBeUndefined();
  });

  it("leaves an unknown target to the offer path's own refusal", async () => {
    expect(await gate().check({ type: "TRUCE_REQUEST", targetPlayerName: "Nobody", durationHours: 12 }, "a")).toBeUndefined();
  });
});
