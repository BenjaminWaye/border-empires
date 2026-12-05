import { describe, expect, it } from "vitest";
import { createAutomationNoopDiagnostic } from "../automation-command-planner-types.js";
import type { AutomationPlannerDecisionContext } from "../automation-command-planner-helpers.js";
import type { AutomationPlannerTile } from "../automation-command-planner-types.js";
import type { AutomationStrategicSnapshot } from "../automation-strategic-snapshot.js";
import { runUtilityPolicy, type UtilityDispatchState } from "./utility-dispatch.js";

// Staging ai-12 (House Tinmarch), 2026-12-05: a House bordering only
// Insurgents got its 737-manpower refill, every readiness gate went green and
// an Insurgent target was selected, yet it never attacked. Insurgent attacks
// are paid from a muster flag within 10 tiles (runtime-frontier-command.ts),
// the House had none (attackUnfunded), and MUSTER refused to plant one
// because it only counted a rival House's border (no_weak_enemy_border).

const tile = (x: number, y: number, ownerId: string): AutomationPlannerTile => ({
  x,
  y,
  terrain: "LAND",
  ownerId,
  ownershipState: "FRONTIER"
});

const strategic = (overrides: Partial<AutomationStrategicSnapshot> = {}): AutomationStrategicSnapshot => ({
  primaryVictoryPath: "TOWN_CONTROL",
  strategicFocus: "BALANCED",
  frontPosture: "WAR",
  underThreat: true,
  threatCritical: false,
  growthFoundationEstablished: true,
  townSupportExpandAvailable: false,
  islandExpandAvailable: false,
  openingScoutAvailable: false,
  scoutExpandWorthwhile: false,
  pressureAttackScore: 5735,
  pressureThreatensCore: false,
  attackReady: true,
  musterReady: true,
  manpowerSufficient: true,
  hasActiveTown: true,
  hasActiveDock: false,
  ...overrides
});

const rivalFrom = tile(300, 300, "ai-12");
const rivalTarget = tile(300, 301, "ai-4");

const insurgentOnlyFront = (options: {
  funded: boolean;
  strategic?: Partial<AutomationStrategicSnapshot>;
  /** Adds a rival House border (ai-4) whose attack no flag funds. */
  rival?: { stalemated: boolean };
}): UtilityDispatchState<AutomationPlannerTile> => {
  const context: AutomationPlannerDecisionContext<AutomationPlannerTile> = {
    playerId: "ai-12",
    clientSeq: 1,
    issuedAt: 1_000,
    sessionPrefix: "ai-runtime",
    diagnostic: createAutomationNoopDiagnostic("ai-12", "ai-runtime", "wait_and_recover"),
    frontierAnalysis: {
      frontierEnemyTargetCount: 8,
      frontierEnemyPlayerTargetCount: options.rival ? 3 : 0,
      frontierBarbarianTargetCount: 8,
      frontierNeutralTargetCount: 0,
      frontierOpportunityEconomic: 0,
      frontierOpportunityTownSupport: 0,
      frontierOpportunityScout: 0,
      frontierOpportunityScaffold: 0,
      frontierOpportunityWaste: 0,
      narrowAnalyzeCapped: false,
      neighborCandidateTotal: 144,
      missingNeighborTileCount: 0,
      barbarianAttack: { from: tile(480, 150, "ai-12"), target: tile(480, 149, "barbarian-1"), score: 300 },
      ...(options.rival ? { enemyAttack: { from: rivalFrom, target: rivalTarget, score: 400 } } : {})
    },
    tilesByKey: new Map(),
    needsFood: false,
    needsEconomy: false
  };
  return {
    context,
    strategic: strategic(options.strategic),
    canAttack: true,
    canExpand: true,
    devSlotAvailable: true,
    preferredEnemyAttack: options.rival ? { from: rivalFrom, target: rivalTarget, score: 400 } : undefined,
    economicBuild: undefined,
    fortBuild: undefined,
    siegeBatteryBuild: undefined,
    relayBeaconBuild: undefined,
    foodSlotReliefTarget: undefined,
    foodSlotsExhausted: false,
    foodSlotReenableTarget: undefined,
    attackStalemateTargetTileKeys: options.rival?.stalemated ? new Set(["300,301"]) : undefined,
    attackMusterFunded: (sel) => (sel.target.ownerId === "barbarian-1" ? options.funded : false),
    expansionObjective: undefined,
    points: 113,
    manpower: 737,
    decisionCooldowns: undefined,
    beaconBoostActive: false
  };
};

describe("MUSTER on an Insurgent-only front", () => {
  it("plants a HOLD flag at the attack's origin when no flag can fund the Insurgent attack", () => {
    const result = runUtilityPolicy(insurgentOnlyFront({ funded: false }));
    expect(result.command).toMatchObject({
      type: "SET_MUSTER",
      payloadJson: JSON.stringify({ x: 480, y: 150, mode: "HOLD" })
    });
    expect(result.diagnostic.utilityGates?.attackUnfunded).toBe(true);
    expect(result.diagnostic.utilityGates?.insurgentMusterNeeded).toBe(true);
  });

  it("attacks the Insurgent tile directly once a flag in range funds it", () => {
    const result = runUtilityPolicy(insurgentOnlyFront({ funded: true }));
    expect(result.command?.type).toBe("ATTACK");
    expect(result.diagnostic.utilityScores?.MUSTER).toBe(0);
  });

  it("does not re-plant on a tile that already holds this House's flag", () => {
    const result = runUtilityPolicy(
      insurgentOnlyFront({ funded: false, strategic: { musterTileKeys: new Set(["480,150"]) } })
    );
    expect(result.command?.type).not.toBe("SET_MUSTER");
  });

  it("waits for a flag already in range to fill instead of planting a second one beside it", () => {
    // With MUSTER_MAX_TILES 2 the reserved-slot rule also blocks this;
    // ownFlagInMusterRange keeps it so if the cap grows.
    const result = runUtilityPolicy(
      insurgentOnlyFront({ funded: false, strategic: { musterTileKeys: new Set(["474,150"]) } })
    );
    expect(result.command?.type).not.toBe("SET_MUSTER");
    expect(result.diagnostic.utilityVetoReasons?.MUSTER).toBe("no_weak_enemy_border");
  });

  it("plants nothing while muster is not ready (no manpower, or both flag slots used)", () => {
    const result = runUtilityPolicy(insurgentOnlyFront({ funded: false, strategic: { musterReady: false } }));
    expect(result.command?.type).not.toBe("SET_MUSTER");
    expect(result.diagnostic.utilityVetoReasons?.MUSTER).toBe("not_ready");
  });

  it("plants for the Insurgents when the only rival target is stalemated", () => {
    const result = runUtilityPolicy(insurgentOnlyFront({ funded: false, rival: { stalemated: true } }));
    expect(result.command).toMatchObject({
      type: "SET_MUSTER",
      payloadJson: JSON.stringify({ x: 480, y: 150, mode: "HOLD" })
    });
  });

  it("plants ADVANCE against a live rival border before any Insurgent flag", () => {
    const result = runUtilityPolicy(insurgentOnlyFront({ funded: false, rival: { stalemated: false } }));
    expect(result.command).toMatchObject({
      type: "SET_MUSTER",
      payloadJson: JSON.stringify({ x: 300, y: 300, mode: "ADVANCE" })
    });
  });

  it("never spends the last free flag slot on the Insurgents", () => {
    const result = runUtilityPolicy(
      insurgentOnlyFront({ funded: false, strategic: { musterTileKeys: new Set(["100,100"]) } })
    );
    expect(result.command?.type).not.toBe("SET_MUSTER");
    expect(result.diagnostic.utilityGates?.insurgentMusterNeeded).toBe(false);
  });
});
