import { describe, expect, it } from "vitest";

import { HOUR, memory, NOW, price } from "./ai-diplomacy-pricing-test-helpers.js";

// Playtest day 6: a truce rose from 115 to 170 coin and nothing said why. The parts let the deal screen explain it.
describe("AI truce price parts", () => {
  it("splits the 12h price into base, reparations and the repeat surcharge, adding up to it", () => {
    const result = price({ memory: memory({ tilesTakenFromAi: 2, truceDeals: 1, lastPlayerAttackAt: NOW - 30 * HOUR }) });
    expect(result.pricing.required.truce12).toBe(450);
    expect(result.pricing.truceParts).toEqual({
      base: 180, baseReason: "peace", attitude: "ANNOYED", attitudeMultiplier: 1.5,
      tilesTaken: 2, reparations: 120, trucesBought: 1, repeat: 150, freshAttack: 0
    });
  });

  it("names war as the reason for the base price", () => {
    const parts = price({ memory: memory({ lastCombatAt: NOW - HOUR, lastPlayerAttackAt: NOW - 2 * HOUR }) }).pricing.truceParts;
    expect(parts?.baseReason).toBe("atWar");
    expect(parts?.base).toBe(24 * 1.5 * 60);
  });

  it("names a recent attack on a neighbour as the reason", () => {
    const parts = price({ memory: memory({ lastPlayerAttackAt: NOW - 3 * HOUR }) }).pricing.truceParts;
    expect(parts?.baseReason).toBe("attackedLately");
  });

  it("sends no parts when the truce is refused", () => {
    const result = price({ memory: memory({ lastPlayerAttackAt: NOW - 5 * 60_000, lastCombatAt: NOW - 5 * 60_000 }) });
    expect(result.pricing.required.truce12).toBeNull();
    expect(result.pricing.truceParts).toBeUndefined();
  });
});
