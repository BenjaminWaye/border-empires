// Owner, 2026-11-29: every treaty is fealty with one liege; nothing new is recorded as equals.
import { describe, expect, it } from "vitest";

import { ClientMessageSchema } from "../messages/messages.js";
import { allianceFealtyFromStanding, allianceFealtyFromTiles, fealtyStandingOfSender, hasLiege } from "./alliance-fealty.js";
import { pricingForFealtySide } from "./fealty-pricing.js";

describe("alliance fealty records", () => {
  it("records the target as liege for Swear and the sender for Demand, and reads the side back", () => {
    expect(allianceFealtyFromStanding("SWEAR", "me", "them")).toEqual({ liegePlayerId: "them" });
    expect(allianceFealtyFromStanding("DEMAND", "me", "them")).toEqual({ liegePlayerId: "me" });
    expect(fealtyStandingOfSender({ liegePlayerId: "them" }, "me")).toBe("SWEAR");
    expect(fealtyStandingOfSender({ liegePlayerId: "me" }, "me")).toBe("DEMAND");
  });

  it("always names one of the two Houses from sizes, whichever way round", () => {
    expect(allianceFealtyFromTiles({ id: "a", tiles: 41 }, { id: "b", tiles: 42 })).toEqual({ liegePlayerId: "b" });
    expect(allianceFealtyFromTiles({ id: "b", tiles: 7 }, { id: "a", tiles: 7 })).toEqual({ liegePlayerId: "a" });
    expect(allianceFealtyFromTiles({ id: "a", tiles: 7 }, { id: "b", tiles: 7 })).toEqual({ liegePlayerId: "a" });
    expect(allianceFealtyFromTiles({ id: "z", tiles: undefined }, { id: "y", tiles: undefined })).toEqual({ liegePlayerId: "y" });
  });

  it("tells a legacy record with no liege apart", () => {
    expect(hasLiege({ liegePlayerId: "a" })).toBe(true);
    expect(hasLiege({ liegePlayerId: null })).toBe(false);
    expect(hasLiege(undefined)).toBe(false);
  });

  it("still parses an older client's \"ALLIANCE\" standing, which the gateway treats as no side", () => {
    expect(ClientMessageSchema.safeParse({ type: "ALLIANCE_REQUEST", targetPlayerName: "X", fealtyStanding: "ALLIANCE" }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: "ALLIANCE_REQUEST", targetPlayerName: "X", fealtyStanding: "EQUAL" }).success).toBe(false);
  });
});

describe("pricingForFealtySide", () => {
  const pricing = { required: { truce12: 1, truce24: 2, alliance: 5, aiSworn: null }, aiHoldings: { gold: 0 } };
  it("puts the sworn side's price where offer checks read it", () => {
    expect(pricingForFealtySide(pricing, true).required.alliance).toBe(5);
    expect(pricingForFealtySide(pricing, false).required.alliance).toBeNull();
  });
});
