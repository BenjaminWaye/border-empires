import { describe, expect, it } from "vitest";
import { createAutomationNoopDiagnostic } from "../automation-command-planner-types.js";
import type { AutomationPlannerTile } from "../automation-command-planner-types.js";
import type { AutomationStrategicSnapshot } from "../automation-strategic-snapshot.js";
import { buildDecisionInputs, type UtilityDispatchState } from "./utility-dispatch.js";

/**
 * BUILD_ECONOMY's Economic Ascendancy urgency applies only when the chosen
 * build is a coin-chain build: the build focus reads last tick's path and
 * world progress, so this tick's path alone can disagree with it.
 */
const strategic = (primaryVictoryPath: AutomationStrategicSnapshot["primaryVictoryPath"]): AutomationStrategicSnapshot => ({
  primaryVictoryPath,
  strategicFocus: "BALANCED",
  frontPosture: "HOLD",
  underThreat: false,
  threatCritical: false,
  growthFoundationEstablished: true,
  townSupportExpandAvailable: false,
  islandExpandAvailable: false,
  openingScoutAvailable: false,
  scoutExpandWorthwhile: false,
  pressureAttackScore: 0,
  pressureThreatensCore: false,
  attackReady: false,
  musterReady: false,
  manpowerSufficient: true,
  hasActiveTown: true,
  hasActiveDock: false,
  primaryVictoryPathProgress: 0.4
} as AutomationStrategicSnapshot);

const state = (
  path: AutomationStrategicSnapshot["primaryVictoryPath"],
  structureType: string | undefined
): UtilityDispatchState<AutomationPlannerTile> => ({
  context: {
    playerId: "ai-1",
    clientSeq: 1,
    issuedAt: 1_000,
    sessionPrefix: "ai-runtime",
    diagnostic: createAutomationNoopDiagnostic("ai-1", "ai-runtime", "wait_and_recover"),
    frontierAnalysis: {
      frontierEnemyTargetCount: 0,
      frontierEnemyPlayerTargetCount: 0,
      frontierBarbarianTargetCount: 0,
      frontierNeutralTargetCount: 0,
      frontierOpportunityEconomic: 0,
      frontierOpportunityTownSupport: 0,
      frontierOpportunityScout: 0,
      frontierOpportunityScaffold: 0,
      frontierOpportunityWaste: 0,
      narrowAnalyzeCapped: false,
      neighborCandidateTotal: 0,
      missingNeighborTileCount: 0
    },
    tilesByKey: new Map(),
    needsFood: false,
    needsEconomy: false
  },
  strategic: strategic(path),
  canAttack: false,
  canExpand: false,
  devSlotAvailable: true,
  preferredEnemyAttack: undefined,
  economicBuild: structureType ? ({ tile: { x: 1, y: 1 }, structureType } as UtilityDispatchState<AutomationPlannerTile>["economicBuild"]) : undefined,
  fortBuild: undefined,
  siegeBatteryBuild: undefined,
  relayBeaconBuild: undefined,
  foodSlotReliefTarget: undefined,
  foodSlotsExhausted: false,
  foodSlotReenableTarget: undefined,
  attackStalemateTargetTileKeys: undefined,
  expansionObjective: undefined,
  points: 1_000,
  manpower: 1_000,
  decisionCooldowns: undefined,
  beaconBoostActive: false
});

describe("buildDecisionInputs pursuingEconomicVictory", () => {
  it("is set on the Economic Ascendancy path with a coin-chain build", () => {
    for (const type of ["MANUFACTORY", "CLEARING_HOUSE", "TRADE_NEXUS"]) {
      expect(buildDecisionInputs(state("ECONOMIC_HEGEMONY", type)).pursuingEconomicVictory).toBe(true);
    }
  });

  it("is not set for a non-coin build, no build, or another path", () => {
    expect(buildDecisionInputs(state("ECONOMIC_HEGEMONY", "ANCILLARY_FACTORY")).pursuingEconomicVictory).toBe(false);
    expect(buildDecisionInputs(state("ECONOMIC_HEGEMONY", undefined)).pursuingEconomicVictory).toBe(false);
    expect(buildDecisionInputs(state("TOWN_CONTROL", "MANUFACTORY")).pursuingEconomicVictory).toBe(false);
  });
});
