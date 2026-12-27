import { SETTLE_MANPOWER_COST } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiBuildManpowerFloor } from "./ai-build-manpower-floor.js";
import { applySettleCost, refundSettleCost, settleManpowerCostFor, settleRejectionForActor } from "./runtime-settlement-rules.js";

// Owner 2026-12-27: "a garrison should be 50 soldiers and also cost 50". Only while regiments are on.
describe("what garrisoning a tile costs", () => {
  afterEach(() => vi.unstubAllEnvs());
  const house = (manpower: number, domainIds: string[] = []) => ({ points: 1_000, manpower, techIds: new Set<string>(), domainIds: new Set(domainIds) });

  it("is 50 manpower while regiments are on: refused below it, spent and refunded in full", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    expect(settleRejectionForActor(house(49))).toEqual({ code: "INSUFFICIENT_MANPOWER", message: "need 50 manpower to garrison" });
    const actor = house(120);
    expect(settleRejectionForActor(actor)).toBeNull();
    applySettleCost(actor);
    expect(actor.manpower).toBe(70);
    refundSettleCost(actor, 0, 1_000);
    expect(actor.manpower).toBe(120);
  });

  it("is halved by Expansion Doctrine, as before", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    expect(settleManpowerCostFor(house(0, ["afc-dominion-4"]))).toBe(25);
  });

  it("raises what an AI House keeps for building with it", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "false");
    const off = aiBuildManpowerFloor();
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    expect(aiBuildManpowerFloor() - off).toBe(50 - SETTLE_MANPOWER_COST);
  });

  it("is unchanged with regiments off", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "false");
    expect(settleManpowerCostFor(house(0))).toBe(SETTLE_MANPOWER_COST);
  });
});
