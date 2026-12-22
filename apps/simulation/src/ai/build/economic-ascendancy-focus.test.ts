/**
 * An AI pursuing Economic Ascendancy builds toward the win: its gold need
 * tracks world progress (not the early per-tile target), its coin chain
 * outranks manpower builds, and BUILD_ECONOMY is urgent rather than idle.
 */
import { describe, expect, it } from "vitest";

import { type DecisionInputs, scoreDecision } from "../utility/decisions.js";
import { computeNeedVector, economicVictoryProgressFor, pursuingEconomicVictory, type NeedVector, type NeedVectorInput } from "./build-need-vector.js";
import { synergyCandidatesForTown, type SynergyContext } from "./economic-synergy-scoring.js";
import type { TownEconomyEntry } from "./town-economy-view.js";
import type { AutomationPlannerInput, AutomationPlannerTile } from "../automation-command-planner-types.js";
import { structurePlayerFromPlannerInput } from "../automation-structure-player.js";

const NEED_INPUT: NeedVectorInput = {
  manpower: 100,
  manpowerCapacity: 1_000,
  manpowerRegenPerMinute: 2,
  settledTileCount: 10,
  // Far above the per-tile gold target: a calm AI reads GOLD need 0.
  incomePerMinute: 1_000,
  slotSupplyByResource: {},
  slotDemandByResource: {},
  frontierEnemyTargetCount: 0,
  stalematedTargetCount: 0,
  ownedForts: 0,
  ownedSiegeBatteries: 0,
  victoryPathProgress: 0.5
};

describe("Economic Ascendancy gold need", () => {
  it("stays open until the win while the per-tile target reads met", () => {
    expect(computeNeedVector(NEED_INPUT).GOLD).toBe(0);
    expect(computeNeedVector({ ...NEED_INPUT, economicVictoryProgress: 0.4 }).GOLD).toBeCloseTo(0.6, 10);
    expect(computeNeedVector({ ...NEED_INPUT, economicVictoryProgress: 1 }).GOLD).toBe(0);
  });

  it("reads world progress only on the Economic Ascendancy path", () => {
    const world = { ECONOMIC_HEGEMONY: 0.3, TOWN_CONTROL: 0.9 };
    expect(economicVictoryProgressFor({ previousVictoryPath: "ECONOMIC_HEGEMONY", worldVictoryProgress: world })).toBe(0.3);
    expect(economicVictoryProgressFor({ previousVictoryPath: "TOWN_CONTROL", worldVictoryProgress: world })).toBeUndefined();
    expect(economicVictoryProgressFor({ previousVictoryPath: "ECONOMIC_HEGEMONY", worldVictoryProgress: undefined })).toBeUndefined();
    expect(pursuingEconomicVictory(0.3)).toBe(true);
    expect(pursuingEconomicVictory(undefined)).toBe(false);
  });

  it("keeps the focus while holding the condition (24h hold)", () => {
    expect(pursuingEconomicVictory(1)).toBe(true);
  });

  it("wires the focus into the structure player only from world progress on the path", () => {
    const totals = { settledTileCount: 10, townCount: 1, incomePerMinute: 1 };
    const base = { playerId: "ai-1", points: 0, manpower: 500, sessionPrefix: "ai-runtime" } as unknown as AutomationPlannerInput<AutomationPlannerTile>;
    const world = { ECONOMIC_HEGEMONY: 0.3 };
    expect(structurePlayerFromPlannerInput({ ...base, previousVictoryPath: "ECONOMIC_HEGEMONY", worldVictoryProgress: world }, totals).economicFocus).toBe(true);
    expect(structurePlayerFromPlannerInput({ ...base, previousVictoryPath: "TOWN_CONTROL", worldVictoryProgress: world }, totals).economicFocus).toBeUndefined();
    expect(structurePlayerFromPlannerInput({ ...base, previousVictoryPath: "ECONOMIC_HEGEMONY" }, totals).economicFocus).toBeUndefined();
  });
});

const NEED: NeedVector = {
  MANPOWER_THROUGHPUT: 1,
  MANPOWER_CEILING: 1,
  FOOD_SLOTS: 0,
  TITANIUM_SLOTS: 0,
  UMBRITE_SLOTS: 0,
  CRYSTAL_SLOTS: 0,
  GOLD: 1,
  DEFENSE: 0,
  OFFENSE: 0,
  VICTORY: 0
};

const TOWN: TownEconomyEntry = {
  townKey: "10,10",
  baseGoldWeight: 1,
  baseManpowerCap: 300,
  manufactories: 1,
  ancillaryDepots: 0,
  hasAncillaryFactory: false,
  connectedTownCount: 1,
  connectedTownBonus: 0.5,
  tradeNexusInReach: false,
  clearingHouseInReach: false,
  neuralWorksInReach: false,
  reserveLatticeInReach: false,
  ancillaryFactoriesInReach: 0,
  depotTownsInReach: 0,
  amplifiersUnderConstruction: [],
  biotaShortSlots: 0
};

const score = (candidates: ReturnType<typeof synergyCandidatesForTown>, type: string): number =>
  candidates.find((candidate) => candidate.type === type)?.score ?? 0;

// GOLD need 0: the per-tile target reads met, the usual mid-game case.
const SATURATED: NeedVector = { ...NEED, GOLD: 0 };

describe("Economic Ascendancy coin chain", () => {
  it("starts the chain over a moderate manpower need only when focused", () => {
    const halfNeed: NeedVector = { ...SATURATED, MANPOWER_THROUGHPUT: 0.7 };
    for (const baseGoldWeight of [0.2, 1]) {
      const town = { ...TOWN, baseGoldWeight };
      const calm = synergyCandidatesForTown(town, { needVector: halfNeed, averageManufactoriesPerTown: 1 });
      const focused = synergyCandidatesForTown(town, { needVector: halfNeed, averageManufactoriesPerTown: 1, economicFocus: true });
      expect(score(calm, "MANUFACTORY")).toBeLessThan(score(calm, "ANCILLARY_FACTORY"));
      expect(score(focused, "MANUFACTORY")).toBeGreaterThan(score(focused, "ANCILLARY_FACTORY"));
    }
  });

  it("still lets an acute regen need (standalone Ancillary Factory) win", () => {
    for (const baseGoldWeight of [0.2, 1]) {
      const focused = synergyCandidatesForTown({ ...TOWN, baseGoldWeight }, { needVector: SATURATED, averageManufactoriesPerTown: 1, economicFocus: true });
      expect(score(focused, "ANCILLARY_FACTORY")).toBeGreaterThan(score(focused, "MANUFACTORY"));
    }
  });

  it("keeps every focused coin build under the food-crisis Incubation Engine (160)", () => {
    const rich = { ...TOWN, baseGoldWeight: 50 };
    const candidates = synergyCandidatesForTown(rich, { needVector: NEED, averageManufactoriesPerTown: 5, economicFocus: true });
    for (const type of ["MANUFACTORY", "CLEARING_HOUSE", "TRADE_NEXUS"]) {
      expect(score(candidates, type)).toBeGreaterThan(0);
      expect(score(candidates, type)).toBeLessThan(160);
    }
  });
});

const DECISION: DecisionInputs = {
  points: 80,
  manpower: 100,
  canAttack: true,
  canExpand: true,
  frontierNeutralCount: 0,
  frontierEnemyCount: 0,
  frontierOpportunityEconomic: 0,
  expansionOpportunityCount: 3,
  hasActionableNonWasteExpand: true,
  hasExpansionObjective: false,
  hasOnlyScoutExpand: false,
  hasWeakEnemyBorder: false,
  hasBarbTarget: false,
  hasAnyExpandCandidate: true,
  hasAnyAttackCandidate: false,
  devSlotAvailable: true,
  attackReady: false,
  musterReady: false,
  frontPosture: "HOLD",
  pressureAttackScore: 0,
  pressureThreatensCore: false,
  underThreat: false,
  needsEconomy: false,
  needsFood: false,
  hasEconomicBuild: true,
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

describe("BUILD_ECONOMY while pursuing Economic Ascendancy", () => {
  it("scores well above a healthy AI on another path", () => {
    const calm = scoreDecision("BUILD_ECONOMY", DECISION);
    const pursuing = scoreDecision("BUILD_ECONOMY", { ...DECISION, pursuingEconomicVictory: true });
    expect(pursuing).toBeGreaterThan(calm + 0.1);
  });

  it("still yields to WAR posture", () => {
    const atWar = scoreDecision("BUILD_ECONOMY", { ...DECISION, pursuingEconomicVictory: true, frontPosture: "WAR" });
    expect(atWar).toBeLessThan(0.1);
  });
});
