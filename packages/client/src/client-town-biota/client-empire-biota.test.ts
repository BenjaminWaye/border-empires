import { describe, expect, it } from "vitest";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";
import { empireBiota, empireBiotaStatusText, hasEmpireBiota } from "./client-empire-biota.js";

const town = (tileKey: string, received: number, needed: number, local?: number): BiotaTownStatus =>
  ({ tileKey, received, needed, manpowerTier: "CITY", ...(local ? { local } : {}) });

describe("empire sedative biota", () => {
  it("counts slots held, used and spare, and how many Cities could become Great Cities", () => {
    // 3 sites = 6 slots; two Cities draw 1 each.
    const biota = empireBiota([town("1,1", 1, 1), town("2,2", 1, 1)], 3);
    expect(biota).toEqual({ slots: 6, needed: 2, used: 2, spare: 4, short: 0 });
    expect(empireBiotaStatusText(biota)).toBe("4 spare · room for 2 Great Cities");
  });

  it("reports a shortfall when towns need more than the sites give", () => {
    const biota = empireBiota([town("1,1", 2, 3), town("2,2", 0, 1)], 1);
    expect(biota).toMatchObject({ slots: 2, needed: 4, used: 2, spare: 0, short: 2 });
    expect(empireBiotaStatusText(biota)).toBe("Short 2 slots");
  });

  it("leaves Vivarium slots out: they cover only their own town", () => {
    const biota = empireBiota([town("1,1", 3, 3, 1)], 1);
    expect(biota).toMatchObject({ slots: 2, needed: 2, used: 2, spare: 0, short: 0 });
    expect(empireBiotaStatusText(biota)).toBe("All in use");
  });

  it("shows nothing with no biota held or needed", () => {
    expect(hasEmpireBiota(empireBiota(undefined, 0))).toBe(false);
    expect(empireBiotaStatusText(empireBiota(undefined, 1))).toBe("2 spare · room for 1 Great City");
  });
});
