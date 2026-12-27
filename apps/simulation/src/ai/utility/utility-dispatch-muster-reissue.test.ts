import { afterEach, describe, expect, it, vi } from "vitest";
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

const buildState = (musterTileKeys?: ReadonlySet<string>, tilesByKey: ReadonlyMap<string, AutomationPlannerTile> = new Map()): UtilityDispatchState<AutomationPlannerTile> => {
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
    needsFood: false,
    needsEconomy: false
  };

  return {
    context,
    tilesByKey,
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

// Regression: the utility scorer re-picks MUSTER every tick a weak enemy
// border stays hot, and previously issued a fresh SET_MUSTER at the same
// tile every time regardless of whether a flag was already there — 5000+
// permanently-QUEUED SET_MUSTER commands found in production (a separate
// bug, fixed by making the command properly resolve — see
// runtime-structure-lifecycle-command-handlers.ts). This test pins the
// AI-side fix: don't even ask for a flag that already exists.
describe("runUtilityPolicy MUSTER reissue guard", () => {
  it("issues SET_MUSTER when the target tile has no active flag yet", () => {
    const result = runUtilityPolicy(buildState(undefined));
    expect(result.command).toMatchObject({ type: "SET_MUSTER", payloadJson: JSON.stringify({ x: 10, y: 10, mode: "ADVANCE" }) });
  });

  it("does not reissue SET_MUSTER when the target tile already has this player's active flag", () => {
    const result = runUtilityPolicy(buildState(new Set(["10,10"])));
    expect(result.command).toBeUndefined();
  });
});

// Owner 2026-12-27: an AI flag stood on the tile it attacked from, so one failed attack took the tile, the flag and four regiments.
describe("AI flags stand behind the border while regiments are on", () => {
  afterEach(() => vi.unstubAllEnvs());
  // ai-1 holds x 6..10, player-2 starts at x 11.
  const land = (flag?: { x: number; mode: string }): ReadonlyMap<string, AutomationPlannerTile> => {
    const tiles = new Map<string, AutomationPlannerTile>();
    for (let x = 6; x <= 14; x += 1) {
      for (let y = 6; y <= 14; y += 1) {
        tiles.set(`${x},${y}`, { ...tile(x, y, x <= 10 ? "ai-1" : "player-2"), ...(flag?.x === x && y === 10 ? { muster: { ownerId: "ai-1", amount: 0, mode: flag.mode } } : {}) });
      }
    }
    return tiles;
  };

  it("raises the flag 3 tiles from the enemy and counts it", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    const result = runUtilityPolicy(buildState(undefined, land()));
    const { x, mode } = JSON.parse(result.command!.payloadJson) as { x: number; mode: string };
    expect({ x, mode, site: result.diagnostic.flagSite }).toEqual({ x: 8, mode: "ADVANCE", site: "behind" });
  });

  it("raises no second flag while one behind the border serves the same front", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "true");
    expect(runUtilityPolicy(buildState(new Set(["8,10"]), land({ x: 8, mode: "ADVANCE" }))).command).toBeUndefined();
    // A HOLD flag never attacks a rival, so the front still needs its own.
    expect(runUtilityPolicy(buildState(new Set(["8,10"]), land({ x: 8, mode: "HOLD" }))).command?.type).toBe("SET_MUSTER");
  });

  it("keeps the flag on the launch tile while regiments are off", () => {
    vi.stubEnv("REGIMENTS_ENABLED", "false");
    expect(runUtilityPolicy(buildState(undefined, land())).command?.payloadJson).toBe(JSON.stringify({ x: 10, y: 10, mode: "ADVANCE" }));
  });
});
