/** A defence threat (ai-defence-threat.ts) and its effect on BUILD_DEFENSE / BUILD_ECONOMY scores. */
import { describe, expect, it } from "vitest";

import { type DecisionInputs, scoreDecision } from "./decisions.js";

const BASE: DecisionInputs = {
  points: 80, manpower: 1_000, canAttack: true, canExpand: true,
  frontierNeutralCount: 0, frontierEnemyCount: 0, frontierOpportunityEconomic: 0, expansionOpportunityCount: 0,
  hasActionableNonWasteExpand: false, hasExpansionObjective: false, hasOnlyScoutExpand: false, hasWeakEnemyBorder: false,
  hasBarbTarget: false, hasAnyExpandCandidate: false, hasAnyAttackCandidate: false, devSlotAvailable: true,
  attackReady: false, musterReady: false, frontPosture: "CONTAIN", pressureAttackScore: 0,
  pressureThreatensCore: false, underThreat: false, needsEconomy: false, needsFood: false,
  hasEconomicBuild: true, hasFortBuild: false, hasSiegeBattery: false, hasRelayBeaconBuild: false, relayBeaconSiteValue: 0,
  beaconBoostActive: false, foodSlotsExhausted: false, hasFoodSlotReliefCandidate: false, hasFoodSlotReenableCandidate: false,
  techAffordable: false, momentumTicks: {}, cooldown: {}, stalemated: false, victoryFocusWeight: 0
};

describe("defence threat scoring", () => {
  it("does not hold back economy when there is nothing to fortify", () => {
    expect(scoreDecision("BUILD_ECONOMY", { ...BASE, defenceThreatened: true })).toBe(scoreDecision("BUILD_ECONOMY", BASE));
  });

  it("holds back economy and outranks it with defence when a defence build exists", () => {
    const threatened = { ...BASE, defenceThreatened: true, hasFortBuild: true };
    expect(scoreDecision("BUILD_ECONOMY", threatened)).toBeLessThan(scoreDecision("BUILD_ECONOMY", { ...BASE, hasFortBuild: true }));
    expect(scoreDecision("BUILD_DEFENSE", threatened)).toBeGreaterThan(scoreDecision("BUILD_ECONOMY", threatened));
  });

  it("scores no defence for a calm AI with no enemy on its frontier", () => {
    expect(scoreDecision("BUILD_DEFENSE", { ...BASE, hasFortBuild: true })).toBe(0);
  });
});
