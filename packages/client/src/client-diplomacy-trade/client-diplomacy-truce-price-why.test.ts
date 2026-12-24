import { describe, expect, it } from "vitest";

import { trucePriceWhy } from "./client-diplomacy-truce-price-why.js";
import { tradeVerdict, type DiplomacyStanceReply } from "./client-diplomacy-trade-view.js";

const parts = {
  base: 90, baseReason: "atWar" as const, attitude: "FURIOUS" as const, attitudeMultiplier: 2,
  tilesTaken: 6, reparations: 40, trucesBought: 1, repeat: 40, freshAttack: 0
};

// Playtest day 6: the truce price rose from 115 to 170 coin and the screen never said why.
describe("trucePriceWhy", () => {
  it("lists what the 12h price is made of", () => {
    expect(trucePriceWhy(parts, 12, 170)).toBe(" Price: 90 at war (Furious ×2) · +40 for 6 tiles you took · +40 for 1 earlier truce.");
  });
  it("says when the price is for the AI's last front", () => {
    expect(trucePriceWhy({ ...parts, base: 2880, baseReason: "peace", lastFront: true, attitudeMultiplier: 1, reparations: 0, repeat: 0 }, 12, 2880)).toBe(" Price: 2880 to close their last front.");
  });
  it("scales to a 24h truce and still adds up to its price", () => {
    expect(trucePriceWhy(parts, 24, 255)).toBe(" Price: 135 at war (Furious ×2) · +60 for 6 tiles you took · +60 for 1 earlier truce.");
  });
  it("says nothing for a free or paying truce, or without parts", () => {
    expect(trucePriceWhy(parts, 12, 0)).toBe("");
    expect(trucePriceWhy(undefined, 12, 170)).toBe("");
    expect(trucePriceWhy({ ...parts, attitudeMultiplier: 1, reparations: 0, repeat: 0 }, 12, 90)).toBe(" Price: 90 at war.");
    expect(trucePriceWhy({ ...parts, base: 0, repeat: 0 }, 12, 40)).toBe(" Price: +40 for 6 tiles you took.");
  });
  // Review: the AI's memory fades, so its counts arrive as fractions.
  it("rounds faded counts, and names what has faded below one", () => {
    expect(trucePriceWhy({ ...parts, tilesTaken: 1.7303, trucesBought: 0.4 }, 12, 170)).toBe(" Price: 90 at war (Furious ×2) · +40 for 2 tiles you took · +40 for earlier truces.");
    expect(trucePriceWhy({ ...parts, tilesTaken: 0.3, repeat: 0 }, 12, 130)).toBe(" Price: 90 at war (Furious ×2) · +40 for land you took.");
  });
  it("never adds up to more than a 24h price with no base", () => {
    expect(trucePriceWhy({ ...parts, base: 0, reparations: 41, repeat: 0 }, 24, 61)).toBe(" Price: +61 for 6 tiles you took.");
  });
});

describe("truce verdict explains the price", () => {
  const reply: DiplomacyStanceReply = {
    found: true, targetPlayerName: "Lanternholt", targetPlayerId: "ai-1", ai: true,
    stance: { kind: "WARY", reason: "" },
    pricing: { required: { truce12: 170, truce24: 255, alliance: null }, aiHoldings: { gold: 500 }, truceParts: parts }
  };
  const selection = { kind: "truce" as const, durationHours: 12 as const, terms: { give: { gold: 0 }, ask: { gold: 0 } } };
  it("adds the price line under a truce it would refuse", () => {
    const text = tradeVerdict({ targetName: "Lanternholt", reply, selection, own: { gold: 79 }, cooldownRemainingMs: 0 }).text;
    expect(text).toBe("Lanternholt wants about 170 coin for this, more than you can offer. Price: 90 at war (Furious ×2) · +40 for 6 tiles you took · +40 for 1 earlier truce.");
  });
});
