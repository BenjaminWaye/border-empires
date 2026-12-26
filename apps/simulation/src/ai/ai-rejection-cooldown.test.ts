import { describe, expect, it } from "vitest";

import {
  activeCooldownsForPlayer,
  activeActionAdmissionsForPlayer,
  ATTACK_TARGET_INVALID_COOLDOWN_MS,
  createActionAdmissionState,
  createRejectionCooldownState,
  recordRejectionCooldown,
  recordActionAdmission,
  REJECTION_COOLDOWN_MS
} from "./ai-rejection-cooldown.js";
import { type DecisionInputs, scoreDecision } from "./utility/decisions.js";
import { evaluateUtilityPolicy } from "./utility/utility-policy.js";

// A neutral starting state mirroring utility-policy.test.ts's BASE, scoped
// down to just the fields BUILD_DEFENSE's considerations touch.
const BASE: DecisionInputs = {
  points: 80,
  manpower: 10,
  canAttack: false,
  canExpand: false,
  frontierNeutralCount: 0,
  frontierEnemyCount: 0,
  frontierOpportunityEconomic: 0,
  expansionOpportunityCount: 0,
  hasActionableNonWasteExpand: false,
  hasExpansionObjective: false,
  hasOnlyScoutExpand: false,
  hasWeakEnemyBorder: false,
  hasBarbTarget: false,
  hasAnyExpandCandidate: false,
  hasAnyAttackCandidate: false,
  devSlotAvailable: true,
  attackReady: false,
  musterReady: false,
  frontPosture: "TRUCE",
  pressureAttackScore: 0,
  pressureThreatensCore: false,
  underThreat: false,
  needsEconomy: false,
  needsFood: false,
  hasEconomicBuild: false,
  hasFortBuild: false,
  hasSiegeBattery: false,
  hasRelayBeaconBuild: false,
  relayBeaconSiteValue: 0,
  beaconBoostActive: false,
  foodSlotsExhausted: false,
  hasFoodSlotReliefCandidate: false,
  hasFoodSlotReenableCandidate: false,
  techAffordable: false,
  momentumTicks: {},
  cooldown: {},
  stalemated: false,
  victoryFocusWeight: 0
};

describe("rejection cooldown", () => {
  it("admits a rejected target again only after the world revision changes", () => {
    const state = createActionAdmissionState();
    const command = { type: "BUILD_ECONOMIC_STRUCTURE" as const, payloadJson: JSON.stringify({ x: 2, y: 3, structureType: "INCUBATION_ENGINE" }) };
    recordActionAdmission(state, "p1", command, 7, "INSUFFICIENT_SLOT");
    expect(activeActionAdmissionsForPlayer(state, "p1", 7)?.get("BUILD_ECONOMIC_STRUCTURE:2,3:INCUBATION_ENGINE")?.rejectionCode).toBe("INSUFFICIENT_SLOT");
    expect(activeActionAdmissionsForPlayer(state, "p1", 8)).toBeUndefined();
  });

  it("bounds rejected action admissions per player", () => {
    const state = createActionAdmissionState();
    for (let x = 0; x < 40; x += 1) {
      recordActionAdmission(state, "p1", { type: "EXPAND", payloadJson: JSON.stringify({ x, y: 0 }) }, 1, "BAD");
    }
    expect(activeActionAdmissionsForPlayer(state, "p1", 1)?.size).toBeLessThanOrEqual(32);
  });

  const BUILD_DEFENSE_READY: DecisionInputs = {
    ...BASE,
    hasFortBuild: true,
    frontierEnemyCount: 1,
    devSlotAvailable: true,
    pressureAttackScore: 200
  };

  it("BUILD_DEFENSE scores > 0 without cooldown", () => {
    const s = scoreDecision("BUILD_DEFENSE", BUILD_DEFENSE_READY);
    expect(s).toBeGreaterThan(0);
  });

  it("BUILD_DEFENSE scores 0 when on cooldown", () => {
    const s = scoreDecision("BUILD_DEFENSE", {
      ...BUILD_DEFENSE_READY,
      cooldown: { BUILD_DEFENSE: true }
    });
    expect(s).toBe(0);
  });

  it("cooldown forces WAIT to win over BUILD_DEFENSE", () => {
    const withoutCooldown = evaluateUtilityPolicy(BUILD_DEFENSE_READY);
    const withCooldown = evaluateUtilityPolicy({
      ...BUILD_DEFENSE_READY,
      cooldown: { BUILD_DEFENSE: true }
    });
    expect(withoutCooldown.winner).toBe("BUILD_DEFENSE");
    expect(withCooldown.winner).toBe("WAIT");
  });

  it("recordRejectionCooldown maps BUILD_FORT to BUILD_DEFENSE", () => {
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "BUILD_FORT", payloadJson: "{}" }, 1000);
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1);
    expect(cooldowns).toEqual({ BUILD_DEFENSE: true });
  });

  it("recordRejectionCooldown maps a plain BUILD_ECONOMIC_STRUCTURE to BUILD_ECONOMY", () => {
    const state = createRejectionCooldownState();
    recordRejectionCooldown(
      state,
      "p1",
      { type: "BUILD_ECONOMIC_STRUCTURE", payloadJson: JSON.stringify({ x: 1, y: 1, structureType: "HYDROGARDEN" }) },
      1000
    );
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1);
    expect(cooldowns).toEqual({ BUILD_ECONOMY: true });
  });

  it("recordRejectionCooldown maps a RELAY_BEACON BUILD_ECONOMIC_STRUCTURE to BUILD_BEACON, not BUILD_ECONOMY", () => {
    // Regression: BUILD_ECONOMIC_STRUCTURE is the command TYPE for both a
    // plain economic structure (BUILD_ECONOMY) and a relay beacon
    // (BUILD_BEACON, its own decision class — reach infrastructure, not
    // economy, see decisions.ts's scoreBuildBeacon). The type alone can't
    // distinguish them; only the payload's structureType can. Without this,
    // a rejected beacon build cooled down the WRONG class and BUILD_BEACON
    // was free to re-propose the exact same doomed build every tick.
    const state = createRejectionCooldownState();
    recordRejectionCooldown(
      state,
      "p1",
      { type: "BUILD_ECONOMIC_STRUCTURE", payloadJson: JSON.stringify({ x: 1, y: 1, structureType: "RELAY_BEACON" }) },
      1000
    );
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1);
    expect(cooldowns).toEqual({ BUILD_BEACON: true });
  });

  it("recordRejectionCooldown maps a PALISADE BUILD_ECONOMIC_STRUCTURE to BUILD_DEFENSE", () => {
    // A Palisade is chosen by BUILD_DEFENSE (build/defence-build-planner.ts); cooling BUILD_ECONOMY would let it re-propose every tick.
    const state = createRejectionCooldownState();
    recordRejectionCooldown(
      state,
      "p1",
      { type: "BUILD_ECONOMIC_STRUCTURE", payloadJson: JSON.stringify({ x: 1, y: 1, structureType: "PALISADE" }) },
      1000
    );
    expect(activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1)).toEqual({ BUILD_DEFENSE: true });
  });

  it.each(["TITANIUM_WEAPONS_FACTORY", "UMBRITE_WEAPONS_FACTORY"])("recordRejectionCooldown maps a rejected %s to BUILD_DEFENSE, which chose it", (structureType) => {
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "BUILD_ECONOMIC_STRUCTURE", payloadJson: JSON.stringify({ x: 1, y: 1, structureType }) }, 1000);
    expect(activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1)).toEqual({ BUILD_DEFENSE: true });
  });

  it("recordRejectionCooldown maps ATTACK to ATTACK", () => {
    // Regression: ATTACK was missing from COMMAND_TO_DECISION_CLASS, so a
    // rejected ATTACK (e.g. ATTACK_COOLDOWN/LOCKED while the previous attack
    // from the same origin was still resolving) never went on cooldown — the
    // utility policy re-picked ATTACK on the very next tick and re-submitted
    // the same doomed command until the lock cleared ~11 ticks later,
    // inflating rejected-command metrics with wasted resubmissions.
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "ATTACK", payloadJson: "{}" }, 1000);
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1);
    expect(cooldowns).toEqual({ ATTACK: true });
  });

  it("recordRejectionCooldown still cools down ATTACK on a LOCKED rejection", () => {
    // Confirms the ATTACK_TARGET_INVALID exception below doesn't accidentally
    // widen to every ATTACK rejection -- LOCKED (same origin/target still
    // resolving a prior attack) is exactly the case the ATTACK mapping above
    // exists for and must keep cooling down.
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "ATTACK", payloadJson: "{}" }, 1000, "LOCKED");
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1);
    expect(cooldowns).toEqual({ ATTACK: true });
  });

  it("recordRejectionCooldown cools ATTACK down only briefly on an ATTACK_TARGET_INVALID rejection", () => {
    // Regression (2026-09-14, Sigrid Storm incident): the target changing
    // hands between planning and command execution (routine on a fast-moving
    // barbarian frontier) put the whole ATTACK class on the full 10s cooldown
    // even though every other gate stayed green, producing a self-sustaining
    // reject -> cooldown -> stale-retarget -> reject loop that left the AI
    // stuck at WAIT on 40/52 sampled ticks. Unlike LOCKED, a fresh planner
    // tick naturally picks a different, currently-valid target, so this code
    // uses the much shorter ATTACK_TARGET_INVALID_COOLDOWN_MS instead of the
    // full REJECTION_COOLDOWN_MS.
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "ATTACK", payloadJson: "{}" }, 1000, "ATTACK_TARGET_INVALID");
    expect(activeCooldownsForPlayer(state, "p1", 1000 + ATTACK_TARGET_INVALID_COOLDOWN_MS - 1)).toEqual({
      ATTACK: true
    });
    expect(activeCooldownsForPlayer(state, "p1", 1000 + ATTACK_TARGET_INVALID_COOLDOWN_MS + 1)).toBeUndefined();
  });

  it("recordRejectionCooldown does NOT let ATTACK_TARGET_INVALID rejections retry with zero throttle", () => {
    // Regression: a PREVIOUS version of this file skipped the ATTACK cooldown
    // entirely for ATTACK_TARGET_INVALID (no cooldown key set at all). Under
    // real player load that let AI players resubmit ATTACK every ~250ms tick
    // with no throttle, which stacked up the simulation's synchronous rebuild
    // phases and blocked the event loop for multiple seconds -- causing a
    // production outage (gateway simulation-ping timeouts stalling every
    // player's login, then a watchdog kill). Some throttle must always apply.
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "ATTACK", payloadJson: "{}" }, 1000, "ATTACK_TARGET_INVALID");
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + 1);
    expect(cooldowns).toEqual({ ATTACK: true });
  });

  it("recordRejectionCooldown still cools down ATTACK when no rejection code is supplied", () => {
    // Callers that don't (or can't) pass a code default to the safe/original
    // behavior -- only an explicit ATTACK_TARGET_INVALID skips the cooldown.
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "ATTACK", payloadJson: "{}" }, 1000);
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1);
    expect(cooldowns).toEqual({ ATTACK: true });
  });

  it("recordRejectionCooldown maps UPGRADE_TOWN_TIER to itself (preplan livelock fix)", () => {
    // Regression: UPGRADE_TOWN_TIER is decided by the preplan step
    // (ai-preplan-command.ts), not the utility policy, but a rejection (e.g.
    // INSUFFICIENT_SLOT — no free FOOD slot) still needs to back the AI off,
    // or chooseAiTownTierUpgrade re-picks the exact same tile every tick
    // forever, starving tech/domain choices and the entire main planner for
    // that player.
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "UPGRADE_TOWN_TIER", payloadJson: "{}" }, 1000);
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS - 1);
    expect(cooldowns).toEqual({ UPGRADE_TOWN_TIER: true });
  });

  it("cooldown expires after REJECTION_COOLDOWN_MS", () => {
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "BUILD_FORT", payloadJson: "{}" }, 1000);
    const active = activeCooldownsForPlayer(state, "p1", 1000 + REJECTION_COOLDOWN_MS + 1);
    expect(active).toBeUndefined();
  });

  it("non-build command types do not create cooldowns", () => {
    const state = createRejectionCooldownState();
    recordRejectionCooldown(state, "p1", { type: "EXPAND", payloadJson: "{}" }, 1000);
    const cooldowns = activeCooldownsForPlayer(state, "p1", 1000 + 1);
    expect(cooldowns).toBeUndefined();
  });
});
