/**
 * AI decision-making diagnostics: tracks why decision classes score 0 and get
 * stuck in wait_and_recover.
 *
 * IMPORTANT — worker boundary: AI planning runs in a separate worker thread
 * when SIMULATION_AI_WORKER is set (staging/prod). The planner's
 * AutomationPlannerDiagnostic is what crosses back to the sim worker (via
 * postMessage), so recording MUST happen sim-side from that diagnostic —
 * recordAiDecisionDiagnosticFromPlanner is called from the sim worker's
 * onDecision/onNoCommand callbacks. A Map written inside runUtilityPolicy would
 * live in the AI worker's module instance, which the GetAiDecisionDiagnostics
 * RPC (running in the sim worker) can never read.
 */

import type { AutomationPlannerDiagnostic } from "./automation-command-planner-types.js";
import type { FrontierOriginExplanation } from "./planner-candidate-index.js";
import type { NeedVector } from "./build/build-need-vector.js";

export type AiDecisionDiagnostic = {
  playerId: string;
  recordedAt: number;
  canExpand: boolean;
  canAttack: boolean;
  scores: Record<string, number>;
  vetoedClasses: readonly string[];
  /** First failing gate per vetoed class when WAIT won — see utility/wait-reasons.ts. */
  vetoReasons?: Record<string, string>;
  frontierState: {
    neutralCount: number;
    economicCount: number;
    townSupportCount: number;
    scoutCount: number;
    enemyCount: number;
    barbarianCount: number;
    /** Bordering tiles owned by allies/truce partners — skipped as targets. */
    nonHostileCount: number;
  };
  /**
   * Neighbor candidate tiles the frontier scan visited vs how many were
   * entirely absent from the worker's tile map. A high missing/total ratio
   * for a large empire is a sync-scope gap (tiles never delivered via
   * tile_deltas), not a legitimately empty frontier — see
   * frontier-command-planner.ts's FrontierAnalysis doc comment.
   */
  neighborCandidateTotal: number;
  missingNeighborTileCount: number;
  /** "x,y" of the first few frontier-scan origin tiles this tick — the tile(s)
   *  the AI's scan is currently anchored on (see hotFrontierTiles priority
   *  ladder in automation-command-planner.ts's baseFrontierOrigins). */
  frontierOriginKeysSample: readonly string[];
  /** Why each frontierOriginKeysSample tile was classified hot — see
   *  planner-candidate-index.ts's explainFrontierOriginTile. */
  frontierOriginExplanations: readonly FrontierOriginExplanation[];
  /**
   * Sizes of the three tile sets baseFrontierOrigins picks from, in priority
   * order (automation-command-planner.ts): hotFrontierTiles is used if
   * non-empty, else strategicFrontierTiles, else frontierTiles. Which one is
   * >0 first tells you which tier actually produced frontierOriginKeysSample —
   * without this, a plain "fell through to the full frontier list" (tier 3,
   * hotFrontierTileCountInput 0) is indistinguishable from "these tiles are
   * still in the cached hot set but no longer qualify live" (tier 1, >0, but
   * frontierOriginExplanations shows reason: "none" — a stale-index signal).
   */
  hotFrontierTileCountInput: number;
  strategicFrontierTileCountInput: number;
  frontierTileCountInput: number;
  winner: string | undefined;
  tacticalOmittedOriginCount: AutomationPlannerDiagnostic["tacticalOmittedOriginCount"];
  tacticalVisibleTileCount: AutomationPlannerDiagnostic["tacticalVisibleTileCount"];
  tacticalAction: AutomationPlannerDiagnostic["tacticalAction"];
  winnerScore: number | undefined;
  noCommandReason: string | undefined;
  gates: AutomationPlannerDiagnostic["utilityGates"];
  economicBuildCandidate: string | undefined;
  economicBuildScore: number | undefined;
  /** Stacking/amplifier counts (docs/ai-economic-synergy-plan.md); fixed size. */
  economicSynergy: AutomationPlannerDiagnostic["economicSynergy"];
  relayBeaconBuildCandidate: string | undefined;
  /** Tile an isolated House claimed past its reach (reach-strip-claim.ts). */
  reachStripClaim: string | undefined;
  relayBeaconSiteValue: number | undefined;
  /** Most recent COMMAND_REJECTED this player has seen, if any — most
   *  rejection reasons collapse to the same "BUILD_INVALID" code (see
   *  sim_ai_command_rejected_code_total), so the message is what actually
   *  disambiguates "tile already has structure" from "needs an open
   *  support tile" etc. */
  lastRejection: { commandType: string; code: string; message: string; at: number } | undefined;
  /** Phase 1 of docs/ai-structure-building-rewrite-plan.md (§4/§9/§10.1):
   *  measured need deficits, diagnostic-only — see AutomationPlannerDiagnostic's
   *  needVector doc comment for when this is undefined. */
  needVector: NeedVector | undefined;
  /** Victory path the plan pursued — see AutomationPlannerDiagnostic.victoryPath. */
  victoryPath: AutomationPlannerDiagnostic["victoryPath"];
};

const recentDiagnostics = new Map<string, AiDecisionDiagnostic[]>();
const MAX_DIAGNOSTICS_PER_PLAYER = 100;
// The unfiltered admin view combines every AI's history into one gRPC JSON
// response. Keep that diagnostic-only response bounded independently of the
// per-player history so a larger AI roster cannot exceed gRPC's message cap.
const MAX_ALL_PLAYER_DIAGNOSTICS = 200;

// Bounded by the fixed AI player set for a season, not user input.
const lastRejectionByPlayer = new Map<string, { commandType: string; code: string; message: string; at: number }>();

export const recordAiCommandRejectionMessage = (
  playerId: string,
  commandType: string,
  code: string,
  message: string
): void => {
  lastRejectionByPlayer.set(playerId, { commandType, code, message, at: Date.now() });
};

export const recordAiDecisionDiagnostic = (diag: AiDecisionDiagnostic): void => {
  const existing = recentDiagnostics.get(diag.playerId) ?? [];
  existing.push(diag);
  if (existing.length > MAX_DIAGNOSTICS_PER_PLAYER) {
    existing.shift();
  }
  recentDiagnostics.set(diag.playerId, existing);
};

/**
 * Build and record an AiDecisionDiagnostic from the planner diagnostic that
 * crossed the worker boundary. Call this from the sim worker's
 * onDecision/onNoCommand callbacks. Skips planner diagnostics that never ran
 * the utility policy (e.g. preplan-only results with no utilityScores).
 */
export const recordAiDecisionDiagnosticFromPlanner = (
  diagnostic: AutomationPlannerDiagnostic
): void => {
  if (!diagnostic.utilityScores) return;
  recordAiDecisionDiagnostic({
    playerId: diagnostic.playerId,
    recordedAt: Date.now(),
    canExpand: diagnostic.canExpand,
    canAttack: diagnostic.canAttack,
    scores: diagnostic.utilityScores,
    vetoedClasses: diagnostic.utilityVetoedClasses ?? [],
    ...(diagnostic.utilityVetoReasons ? { vetoReasons: diagnostic.utilityVetoReasons } : {}),
    frontierState: {
      neutralCount: diagnostic.frontierNeutralTargetCount,
      economicCount: diagnostic.frontierOpportunityEconomic ?? 0,
      townSupportCount: diagnostic.frontierOpportunityTownSupport ?? 0,
      scoutCount: diagnostic.frontierOpportunityScout ?? 0,
      enemyCount: diagnostic.frontierEnemyTargetCount,
      barbarianCount: diagnostic.frontierBarbarianTargetCount ?? 0,
      nonHostileCount: diagnostic.frontierNonHostileTargetCount ?? 0
    },
    neighborCandidateTotal: diagnostic.neighborCandidateTotal ?? 0,
    missingNeighborTileCount: diagnostic.missingNeighborTileCount ?? 0,
    frontierOriginKeysSample: diagnostic.frontierOriginKeysSample ?? [],
    frontierOriginExplanations: diagnostic.frontierOriginExplanations ?? [],
    hotFrontierTileCountInput: diagnostic.hotFrontierTileCountInput ?? 0,
    strategicFrontierTileCountInput: diagnostic.strategicFrontierTileCountInput ?? 0,
    frontierTileCountInput: diagnostic.frontierTileCountInput ?? 0,
    winner: diagnostic.utilityWinner,
    tacticalAction: diagnostic.tacticalAction,
    tacticalOmittedOriginCount: diagnostic.tacticalOmittedOriginCount,
    tacticalVisibleTileCount: diagnostic.tacticalVisibleTileCount,
    winnerScore: diagnostic.utilityWinnerScore,
    noCommandReason: diagnostic.noCommandReason,
    gates: diagnostic.utilityGates,
    economicBuildCandidate: diagnostic.economicBuildCandidate,
    economicBuildScore: diagnostic.economicBuildScore,
    economicSynergy: diagnostic.economicSynergy,
    relayBeaconBuildCandidate: diagnostic.relayBeaconBuildCandidate,
    reachStripClaim: diagnostic.reachStripClaim,
    relayBeaconSiteValue: diagnostic.relayBeaconSiteValue,
    lastRejection: lastRejectionByPlayer.get(diagnostic.playerId),
    needVector: diagnostic.needVector,
    victoryPath: diagnostic.victoryPath
  });
};

export const getAiDecisionDiagnostics = (playerId?: string): AiDecisionDiagnostic[] => {
  if (playerId) {
    return [...(recentDiagnostics.get(playerId) ?? [])].reverse();
  }
  const all: AiDecisionDiagnostic[] = [];
  for (const diags of recentDiagnostics.values()) {
    all.push(...diags);
  }
  return all
    .sort((a, b) => b.recordedAt - a.recordedAt)
    .slice(0, MAX_ALL_PLAYER_DIAGNOSTICS);
};
