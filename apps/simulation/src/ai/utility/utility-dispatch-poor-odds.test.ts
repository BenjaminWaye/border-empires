import { describe, expect, it } from "vitest";
import { createAutomationNoopDiagnostic } from "../automation-command-planner-types.js";
import type { AutomationPlannerDecisionContext } from "../automation-command-planner-helpers.js";
import type { AutomationPlannerTile } from "../automation-command-planner-types.js";
import type { AutomationStrategicSnapshot } from "../automation-strategic-snapshot.js";
import { runUtilityPolicy, type UtilityDispatchState } from "./utility-dispatch.js";

const tile = (x: number, y: number, ownerId: string): AutomationPlannerTile => ({
  x,
  y,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED"
});

const baseStrategic = (musterTileKeys?: ReadonlySet<string>): AutomationStrategicSnapshot => ({
  primaryVictoryPath: "TOWN_CONTROL",
  strategicFocus: "BALANCED",
  frontPosture: "BREAK",
  underThreat: false,
  threatCritical: false,
  growthFoundationEstablished: true,
  townSupportExpandAvailable: false,
  islandExpandAvailable: false,
  openingScoutAvailable: false,
  scoutExpandWorthwhile: false,
  pressureAttackScore: 200,
  pressureThreatensCore: false,
  attackReady: true,
  musterReady: true,
  manpowerSufficient: true,
  hasActiveTown: true,
  hasActiveDock: false,
  ...(musterTileKeys ? { musterTileKeys } : {})
});

const buildState = (musterTileKeys?: ReadonlySet<string>): UtilityDispatchState<AutomationPlannerTile> => {
  const context: AutomationPlannerDecisionContext<AutomationPlannerTile> = {
    playerId: "ai-1",
    clientSeq: 1,
    issuedAt: 1_000,
    sessionPrefix: "ai-runtime",
    diagnostic: createAutomationNoopDiagnostic("ai-1", "ai-runtime", "wait_and_recover"),
    frontierAnalysis: {
      frontierEnemyTargetCount: 1,
      frontierEnemyPlayerTargetCount: 1,
      frontierBarbarianTargetCount: 0,
      frontierNeutralTargetCount: 0,
      frontierOpportunityEconomic: 0,
      frontierOpportunityTownSupport: 0,
      frontierOpportunityScout: 0,
      frontierOpportunityScaffold: 0,
      frontierOpportunityWaste: 0,
      narrowAnalyzeCapped: false,
      neighborCandidateTotal: 0,
      missingNeighborTileCount: 0,
      enemyAttack: {
        from: tile(10, 10, "ai-1"),
        target: tile(11, 10, "player-2"),
        score: 100
      }
    },
    tilesByKey: new Map(),
    needsFood: false,
    needsEconomy: false
  };

  return {
    context,
    strategic: baseStrategic(musterTileKeys),
    canAttack: true,
    canExpand: false,
    devSlotAvailable: false,
    preferredEnemyAttack: undefined,
    economicBuild: undefined,
    fortBuild: undefined,
    siegeBatteryBuild: undefined,
    attackStalemateTargetTileKeys: undefined,
    expansionObjective: undefined,
    points: 1_000,
    manpower: 1_000,
    decisionCooldowns: undefined
  };
};

/** The same front, but the only rival tile in reach is a fight the House would most likely lose. */
const poorOddsState = (overrides: Partial<UtilityDispatchState<AutomationPlannerTile>> = {}): UtilityDispatchState<AutomationPlannerTile> => {
  const state = buildState();
  const fa = state.context.frontierAnalysis;
  return { ...state, context: { ...state.context, frontierAnalysis: { ...fa, enemyAttack: { ...fa.enemyAttack!, poorOdds: true } } }, ...overrides };
};
const armsBuild = { x: 5, y: 5, structureType: "TITANIUM_WEAPONS_FACTORY" as const };

describe("runUtilityPolicy with only poor-odds rival targets", () => {
  it("plants no flag and orders no attack", () => {
    expect(runUtilityPolicy(buildState()).command?.type).toBe("SET_MUSTER");
    const result = runUtilityPolicy(poorOddsState());
    expect(result.command).toBeUndefined();
    expect(JSON.stringify(result.diagnostic)).toContain("poor_odds");
  });

  it("arms itself instead, ahead of a fort", () => {
    const result = runUtilityPolicy(poorOddsState({ devSlotAvailable: true, armsBuild, fortBuild: { x: 10, y: 10, variant: "FORT" } }));
    expect(result.command).toMatchObject({ type: "BUILD_ECONOMIC_STRUCTURE", payloadJson: JSON.stringify(armsBuild) });
  });

  it("still attacks Insurgents: no rival flag is coming to do it", () => {
    const state = poorOddsState();
    const fa = state.context.frontierAnalysis;
    const barbarianAttack = { from: tile(10, 10, "ai-1"), target: tile(10, 11, "barbarian-1"), score: 50 };
    const result = runUtilityPolicy({ ...state, context: { ...state.context, frontierAnalysis: { ...fa, frontierEnemyTargetCount: 2, frontierBarbarianTargetCount: 1, barbarianAttack } } });
    expect(result.command?.type).toBe("ATTACK");
  });
});
