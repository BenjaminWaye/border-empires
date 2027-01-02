import type { AiTacticalTileFields } from "./ai-tactical-tile.js";
import type { HostileNeighbour } from "./ai-defence-threat.js";
import type { AiRegimentSendOutcome } from "./ai-regiment-send-planner.js";
import type { AiFlagSite } from "./ai-flag-site.js";
import type { AiRegimentTrainOutcome } from "./ai-regiment-train-planner.js";
import type { AiTacticalView } from "./ai-tactical-view.js";
/**
 * Public types, constants, and small helpers for the automation command planner.
 *
 * Extracted from automation-command-planner.ts to keep that file under the
 * 500-line project limit.  All symbols are re-exported from the main planner
 * file so existing consumers don't need to change their import paths.
 */

import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainStrategicResourceKey, DomainTileState } from "@border-empires/game-domain";
import { type EconomicStructureType, type ExpandPriceAnchor, type FortVariant, type RefineryFieldAssignment, type SlotResource, type Terrain } from "@border-empires/shared";
import type { DecisionClass } from "./utility/decisions.js";
import type { FrontierOriginExplanation } from "./planner-candidate-index.js";
import type { NeedVector } from "./build/build-need-vector.js";
import type { AutomationStrategicSnapshot, AutomationVictoryPath } from "./automation-strategic-snapshot.js";
import type { WorldVictoryProgress } from "./victory-path-scoring.js";
import type { WarPostureLatchEntry } from "./ai-war-posture-latch.js";
import type { PlannerOwnedStructureCounts } from "./planner-owned-structure-counts.js";
import type { DecisionCooldownMap } from "./ai-rejection-cooldown.js";
import type { ReachLookup } from "./frontier-command-planner.js";
import type { TownEconomyEntry } from "./build/town-economy-view.js";
import type { EconomicSynergySummary } from "./build/economic-synergy-diagnostics.js";

// Consecutive planner ticks an AI may spend with its narrow/hot-frontier
// scan alone actionable (broadFallbackSkipped: true — see
// automation-command-planner.ts) before the broad-fallback sweep of the
// rest of its frontier is forced regardless. Mirrors ai-spatial-focus.ts's
// AI_SPATIAL_FOCUS_MAX_UNPRODUCTIVE_STREAK idiom: bounds how long a
// persistent border skirmish can make the rest of the empire's frontier
// (economic opportunities, neutral towns) invisible to the planner.
export const AI_HOT_FRONTIER_MAX_STREAK_TICKS = 5;

export const AUTOMATION_NOOP_REASONS = [
  "player_missing",
  "planner_error",
  "active_lock",
  "development_process_limit",
  "insufficient_points",
  "insufficient_manpower_for_attack",
  "no_settlement_target",
  "no_frontier_targets",
  "no_objective_idle",
  "wait_and_recover",
  "BLOCKED_NO_REACHABLE_BEACON_SITE",
  "BLOCKED_NO_FOOD_SLOT_RELIEF",
  "BLOCKED_NO_FRONTIER_OR_ENEMY_TARGET",
  "BLOCKED_ACTION_RETRY",
  // WAIT won and growth is blocked on the relay beacon (wait-reasons.ts):
  "WAIT_BEACON_UNAFFORDABLE",
  "WAIT_NO_BEACON_SITE",
  "WAIT_BOXED_IN_AT_PEACE",
  "WAIT_BEACON_ENEMY_AT_GATE",
  "WAIT_BEACON_LOW_VALUE"
] as const;

export const AUTOMATION_PREPLAN_REASONS = [
  "upgrade_town_tier",
  "choose_tech",
  "choose_domain",
  "train_regiment",
  "send_regiment",
  "defer_no_reachable_progression",
  "defer_unaffordable_progression",
  "defer_to_main_planner"
] as const;

export const AUTOMATION_PREPLAN_PROGRESS_STATES = [
  "no_reachable_progression",
  "tech_unaffordable",
  "domain_unaffordable",
  "tech_and_domain_unaffordable",
  "tech_affordable",
  "domain_affordable",
  "tech_and_domain_affordable"
] as const;

export type AutomationNoopReason = (typeof AUTOMATION_NOOP_REASONS)[number];
export type AutomationPreplanReason = (typeof AUTOMATION_PREPLAN_REASONS)[number];
export type AutomationPreplanProgressState = (typeof AUTOMATION_PREPLAN_PROGRESS_STATES)[number];
export type AutomationSessionPrefix = "ai-runtime" | "system-runtime";

export type AutomationPlannerTile = AiTacticalTileFields & {
  naturalWonder?: boolean | DomainTileState["naturalWonder"];
  x: number;
  y: number;
  terrain: Terrain;
  ownerId?: string | undefined;
  ownershipState?: DomainTileState["ownershipState"] | undefined;
  afc?: { ownerId?: string; status?: string } | undefined;
  /** Capture-hold deadline: a held FRONTIER tile is a real fight, not a free capture (planner-world-view.ts). */
  captureHoldUntil?: number | undefined;
  resource?: DomainTileState["resource"] | undefined;
  dockId?: string | undefined;
  town?: {
    population?: number | undefined;
    supportMax?: number | undefined;
    supportCurrent?: number | undefined;
    type?: "MARKET" | "FARMING";
    name?: string;
    populationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
  } | null | undefined;
  fort?: { ownerId?: string; status?: string; variant?: FortVariant | undefined; upgradingFrom?: FortVariant | undefined } | null | undefined;
  observatory?: { ownerId?: string; status?: string } | null | undefined;
  siegeBattery?: { ownerId?: string; status?: string; variant?: string | undefined } | null | undefined;
  economicStructure?: { ownerId?: string; type?: EconomicStructureType; status?: string; inactiveReason?: string | undefined; refineryField?: RefineryFieldAssignment | undefined } | null | undefined;
};

export type AutomationPlannerInput<TTile extends AutomationPlannerTile> = {
  canConsumeSurveyResults?: boolean;
  tacticalView?: AiTacticalView | undefined;
  installedModuleTechIds?: readonly string[] | undefined;
  playerId: string;
  points: number;
  manpower: number;
  techIds?: readonly string[];
  domainIds?: readonly string[];
  afcUpgradeRuleset?: "afc-v1";
  afcHijackReadyAt?: number;
  strategicResources?: Partial<Record<DomainStrategicResourceKey, number>>;
  settledTileCount?: number;
  townCount?: number;
  incomePerMinute?: number;
  hasActiveLock: boolean;
  activeDevelopmentProcessCount: number;
  reservedDevelopmentSlots?: number;
  frontierTiles: readonly TTile[];
  /** Settled towns, AFCs and docks EXPAND's distance price is measured from (expand-manpower-price.ts). */
  expandPriceAnchors?: readonly ExpandPriceAnchor[];
  hotFrontierTiles?: readonly TTile[];
  strategicFrontierTiles?: readonly TTile[];
  buildCandidateTiles?: readonly TTile[];
  ownedTiles: readonly TTile[];
  ownedStructureCounts?: PlannerOwnedStructureCounts;
  tilesByKey: ReadonlyMap<string, TTile>;
  dockLinksByDockTileKey?: ReadonlyMap<string, readonly string[]>;
  clientSeq: number;
  issuedAt: number;
  sessionPrefix: AutomationSessionPrefix;
  playerScopeKeyCount?: number | undefined;
  playerScopeTileCount?: number | undefined;
  onPhaseTiming?: (sample: {
    phase: AutomationPlannerPhase;
    durationMs: number;
  }) => void;
  previousVictoryPath?: AutomationVictoryPath | undefined;
  /** Round-trips through this planner call exactly like previousVictoryPath
   *  — see ai-war-posture-latch.ts for the hysteresis it backs. */
  previousWarPostureLatch?: WarPostureLatchEntry | undefined;
  pathPopulationCounts?: Partial<Record<AutomationVictoryPath, number>> | undefined;
  /** Real season-victory standings (PlannerPlayerView.victoryProgress); absent = heuristic path scoring. */
  worldVictoryProgress?: WorldVictoryProgress | undefined;
  /** Rivals to gang up on, weight 0..1 (ai-victory-focus.ts): biases enemy targets and ATTACK/MUSTER. */
  victoryFocusTargets?: ReadonlyMap<string, number>;
  onStrategicSnapshot?: (snapshot: AutomationStrategicSnapshot) => void;
  preplanProgressState?: AutomationPreplanProgressState | undefined;
  // Tile keys this player has been pounding without breakthrough — the
  // attack gates below skip targets in this set so the planner falls through
  // to SETTLE/EXPAND/BUILD. See ai-attack-stalemate.ts for the policy.
  attackStalemateTargetTileKeys?: ReadonlySet<string>;
  /** Nearest high-value neutral or enemy tile (from main-thread beacon index). */
  expansionObjective?: { x: number; y: number; kind: "neutral_value" | "enemy" };
  /** Number of muster flags this player currently has active. */
  activeMusterCount?: number;
  /** Tile keys of this player's currently active muster flags. */ musterTileKeys?: ReadonlySet<string>;
  /** Allies and truce partners; their tiles are never attack or muster targets. */
  nonHostilePlayerIds?: ReadonlySet<string>;
  /** Manpower staged inside this player's muster flags; counts toward the AI war reserve (see spendableManpowerForPlanner). */
  musterStagedManpower?: number;
  /** When each of this player's truces runs out; one ending soon raises the war reserve (truceExpiringSoon). */
  truceEndsAt?: readonly number[];
  /** A stronger or attacking hostile borders this AI House (ai-defence-threat.ts): defence may spend the war reserve. */
  defenceThreatened?: boolean;
  /** Bordering hostile Houses with the combat terms of an attack on each (ai-attack-odds-planner.ts). */
  hostileNeighbours?: readonly HostileNeighbour[];
  /** Rival tiles a struck flag turned down lately; not worth another flag yet. */
  poorOddsTargetKeys?: ReadonlySet<string>;
  /** The Houses behind that threat; defence builds go only on garrisons bordering them. */
  defenceThreatPlayerIds?: ReadonlySet<string>;
  /** Per-decision-class rejection cooldowns — true means the class is on cooldown. */
  decisionCooldowns?: DecisionCooldownMap;
  /** Exact rejected action keys and codes, valid only for the current world revision. */
  blockedActionKeys?: ReadonlyMap<string, string>;
  /** True on the boosted portion of this player's beacon build cadence — see ai-beacon-cadence.ts. */
  beaconBoostActive?: boolean;
  // Bounded BFS front of owned tile keys for this AI's current spatial focus.
  // When provided, frontier candidate enumeration is restricted to origins
  // inside this set, capping per-tick CPU regardless of empire size. See
  // ai-spatial-focus.ts for selection. Optional so test inputs and the no-AI
  // system planner keep working unchanged.
  spatialFocusFront?: ReadonlySet<string>;
  // Set by runtime.ts once AI_HOT_FRONTIER_MAX_STREAK_TICKS consecutive
  // hot-only-actionable ticks pass (ai-hot-frontier-streak.ts). Forces the
  // broad-fallback sweep below to run even though the narrow scan alone is
  // actionable, so a persistent skirmish can't hide the rest of the frontier.
  forceBroadFrontierScan?: boolean;
  /**
   * Reach lookup for fixed-border EXPAND gating (see frontier-command-planner.ts's
   * ReachLookup doc). Wired from SimulationRuntime.isPlayerTileInReach via
   * runtime.ts's planAutomationCommand call site. Optional so test inputs
   * and the no-AI system planner keep working unfiltered when omitted.
   */
  reachLookup?: ReachLookup;
  // Phase 1 (docs/ai-structure-building-rewrite-plan.md §9): diagnostic-only
  // needVector inputs — see needVectorFromPlannerInput's doc comment
  // (build/build-need-vector.ts) for the all-four-or-none gate.
  manpowerCapacity?: number;
  manpowerRegenPerMinute?: number;
  slotSupplyByResource?: Partial<Record<SlotResource, number>>;
  slotDemandByResource?: Partial<Record<SlotResource, number>>;
  /** Per-town stacking/amplifier state for economic-synergy-scoring.ts (docs/ai-economic-synergy-plan.md). */
  townEconomy?: readonly TownEconomyEntry[];
  /**
   * "x,y" tile keys of this player's economicStructures currently dormant
   * specifically on FOOD (Runtime.foodDormantEconomicStructureKeysForPlayer)
   * — feeds food-slot-relief.ts's chooseFoodConsumingStructureToDisable, the
   * FREE_FOOD_SLOT decision class's fallback disable target when FOOD slots
   * are fully exhausted, no HYDROGARDEN/HYDROWORKS build can grow
   * supply, and no RELAY_BEACON exists to disable instead. Preferred when
   * present, but no longer required — see that function's doc comment.
   */
  foodDormantEconomicStructureKeys?: ReadonlySet<string>;
};

export type AutomationPlannerDiagnostic = {
  playerId: string;
  sessionPrefix: AutomationSessionPrefix;
  frontierEnemyTargetCount: number;
  frontierEnemyPlayerTargetCount?: number;
  frontierBarbarianTargetCount?: number;
  /** Bordering tiles owned by allies/truce partners (not targets). */
  frontierNonHostileTargetCount?: number;
  frontierNeutralTargetCount: number;
  frontierOpportunityEconomic?: number;
  frontierOpportunityTownSupport?: number;
  frontierOpportunityScout?: number;
  frontierOpportunityScaffold?: number;
  frontierOpportunityWaste?: number;
  /** Neutral claims the frontier scan skipped as too far from home to afford (ai-expand-pricing.ts). */
  frontierExpandUnaffordable?: number;
  /** Diagnostic: neighbor candidate tiles the frontier scan visited vs how many were absent from the worker's tile map (sync-scope gap indicator). */
  neighborCandidateTotal?: number;
  missingNeighborTileCount?: number;
  canAttack: boolean;
  canExpand: boolean;
  ownedTileCount?: number;
  ownedFrontierTileCount?: number;
  frontierTileCountInput?: number;
  hotFrontierTileCountInput?: number;
  strategicFrontierTileCountInput?: number;
  frontierOriginCount?: number;
  dockOriginCount?: number;
  /** Debug-only: "x,y" of the first few frontier-scan origin tiles this tick
   *  (see baseFrontierOrigins in automation-command-planner.ts). Answers "what
   *  tile is the AI stuck scanning" without a live gRPC/SQLite lookup. */
  frontierOriginKeysSample?: string[];
  /** Debug-only: why each frontierOriginKeysSample tile was classified hot —
   *  recomputed live, so it also surfaces a stale hotFrontierTileKeys entry
   *  (reason "not_owned_frontier"/"none" despite being in the sample). */
  frontierOriginExplanations?: FrontierOriginExplanation[];
  /** Whether this tick's focus-restricted scan found any actionable frontier
   *  target, settlement candidate, or build candidate. Feeds
   *  ai-spatial-focus.ts's unproductive-streak rotation via runtime.ts.
   *  Undefined means "not evaluated this tick" (preplan short-circuit /
   *  no-command noop) — callers must treat that as productive. */
  scanFoundActionableCandidate?: boolean;
  playerScopeKeyCount?: number;
  playerScopeTileCount?: number;
  preplanReason?: AutomationPreplanReason;
  preplanNeedsEconomy?: boolean;
  preplanNeedsFood?: boolean;
  preplanTechChoiceAffordable?: boolean;
  preplanDomainChoiceAffordable?: boolean;
  preplanProgressState?: AutomationPreplanProgressState;
  noCommandReason?: AutomationNoopReason;
  broadFallbackSkipped?: boolean | undefined;
  /** Set when the narrow analyze path hits the candidate cap (NARROW_ANALYZE_MAX_CANDIDATES). */
  narrowAnalyzeCapped?: boolean | undefined;
  /** Size of input.spatialFocusFront this tick, when a focus front was supplied
   *  (ai-spatial-focus.ts). Undefined means no focus front was passed in at
   *  all (e.g. a caller/test that doesn't wire it) — distinct from 0, which
   *  would mean an empty front was passed. Feeds
   *  sim_ai_focus_front_size so an empty-but-defined front (the cap silently
   *  disabled) is visible instead of assumed. */
  spatialFocusFrontSize?: number;
  /** Set when restrictToFocus had to widen to the unfiltered candidate list
   *  this tick because the focus front excluded every candidate in some scan
   *  (frontier and/or build) — see frontierScanUsedFocusFallback /
   *  buildScanUsedFocusFallback in automation-command-planner.ts. A
   *  persistently high rate here means the focus front is providing no
   *  restriction (and therefore no CPU savings) for that player. */
  spatialFocusFallback?: boolean | undefined;
  /** Set when the planner acts on an expansion objective (directed expand). */
  expansionObjectiveKind?: "neutral_value" | "enemy" | "none";
  /** Debug-only: "x,y:STRUCTURE_TYPE" of chooseBestEconomicBuild's pick, if any. */
  economicBuildCandidate?: string;
  /** Score of economicBuildCandidate (chooseBestEconomicBuild). */
  economicBuildScore?: number;
  /** Empire stacking/amplifier counts — build/economic-synergy-diagnostics.ts. */
  economicSynergy?: EconomicSynergySummary;
  /** Debug-only: "x,y" (+ ":needsSettle") of chooseBestRelayBeaconBuild's pick, if any. */
  relayBeaconBuildCandidate?: string;
  /** Debug-only: that pick's raw newCoverage.score — see decisions.ts's
   *  scoreBuildBeacon graduated consideration and RELAY_BEACON_SITE_VALUE_FLOOR/CEILING. */
  relayBeaconSiteValue?: number;
  /** "x,y" of the tile an isolated House claims past its reach instead of waiting (reach-strip-claim.ts); feeds sim_ai_reach_strip_claim_total. */
  reachStripClaim?: string;
  /** Exploration-only beacon candidates the spacing rule turned away this
   *  tick (relay-beacon-site-rules.ts); feeds
   *  sim_ai_relay_beacon_site_skipped_total. Omitted when nothing was skipped. */
  relayBeaconSiteSkips?: { spacing: number };
  /** Rival tiles this plan turned down because the House would most likely lose (ai-attack-odds-planner.ts); feeds sim_ai_poor_odds_target_total. */
  poorOddsTargetCount?: number;
  /** The preplan's regiment decision (ai-regiment-train-planner.ts); feeds sim_ai_regiment_train_total. */
  regimentTrain?: AiRegimentTrainOutcome;
  /** The preplan's send decision (ai-regiment-send-planner.ts); feeds sim_ai_regiment_send_total. */
  regimentSend?: AiRegimentSendOutcome;
  /** Where a newly raised flag went (ai-flag-site.ts); feeds sim_ai_flag_site_total. */
  flagSite?: AiFlagSite;
  /** A Weapons Factory was affordable but no town had an open support tile; feeds sim_ai_arms_build_no_site_total. */
  armsBuildNoSite?: boolean;
  /** Debug-only: "x,y:STRUCTURE_TYPE" of the Weapons Factory chooseArmsBuild picked. */
  armsBuildCandidate?: string;
  // Utility AI fields — populated on every result from the main planner.
  tacticalOmittedOriginCount?: number | undefined;
  tacticalVisibleTileCount?: number | undefined;
  tacticalAction?: CommandEnvelope["type"];
  utilityWinner?: DecisionClass;
  utilityWinnerScore?: number;
  utilityRunnerUp?: DecisionClass;
  utilityRunnerUpScore?: number;
  utilityVetoedClasses?: readonly DecisionClass[];
  /** First failing gate per vetoed class — see utility/wait-reasons.ts. */
  utilityVetoReasons?: Partial<Record<DecisionClass, string>>;
  /** Full per-class utility scores. Populated on every main-planner result so
   *  the AI decision diagnostics endpoint can show why every class scored 0. */
  utilityScores?: Record<string, number>;
  /** The gate inputs that veto ATTACK/MUSTER, surfaced so the diagnostics
   *  endpoint shows *why* a class scored 0 (stalemate vs readiness vs posture). */
  utilityGates?: {
    attackReady: boolean;
    musterReady: boolean;
    frontPosture: string;
    hasBarbTarget: boolean;
    hasWeakEnemyBorder: boolean;
    stalemated: boolean;
    pressureAttackScore: number;
    /** Authoritative "ATTACK actually has something to execute" gate (mirrors
     *  executeClass's ATTACK branch) — kept distinct from hasBarbTarget
     *  because hasBarbTarget is a raw frontier *count*
     *  (frontierBarbarianTargetCount > 0) while this reflects whether the
     *  scan's best-candidate selection (fa.barbarianAttack /
     *  preferredEnemyAttack) actually got populated for it. The two can
     *  diverge (count > 0 but no best-candidate selected, e.g. because
     *  canAttack was false at scan time) — surfaced here so that divergence
     *  is visible in diagnostics instead of only showing up as an
     *  unexplained ATTACK veto. See automation-command-planner-war-reserve.ts
     *  and frontier-command-planner.ts's `if (!canAttack) continue;`. */
    hasAnyAttackCandidate: boolean;
    /** Whether the frontier scan's best-candidate selection actually has a
     *  barbarian target, independent of hasBarbTarget's raw count — see
     *  hasAnyAttackCandidate's doc comment above. */
    hasBarbarianAttackSelection: boolean;
    /** scoreDecision (decisions.ts) short-circuits to 0 before running ANY
     *  consideration (including every other field in this object) when the
     *  class is on a rejection cooldown — see ai-rejection-cooldown.ts.
     *  A rejected ATTACK (e.g. ATTACK_TARGET_INVALID because the target
     *  changed hands between planning and execution) puts the whole ATTACK
     *  class on a 10s cooldown, which reads here as every gate above being
     *  green yet ATTACK still scoring 0 — this field is the only way to see
     *  that's what happened instead of an unexplained veto. */
    attackOnCooldown: boolean;
    /** An attack target was selected but no own muster flag in range could fund it (ai-attack-muster-funding.ts). */
    attackUnfunded?: boolean;
    /** MUSTER wants a HOLD flag to fund the selected Insurgent attack (utility-dispatch.ts, unfundedInsurgentAttack). */
    insurgentMusterNeeded?: boolean;
    /** Manpower above the base price that the EXPAND the policy would send costs (distance from home). */
    expandSurcharge?: number;
  };
  /** Phase 1 of docs/ai-structure-building-rewrite-plan.md (§4/§9/§10.1):
   *  measured need deficits, reported for diagnostics only — nothing in the
   *  planner scores or acts on this yet. Undefined when the caller didn't
   *  supply the four optional AutomationPlannerInput fields it needs
   *  (manpowerCapacity, manpowerRegenPerMinute, slotSupplyByResource,
   *  slotDemandByResource). As of Phase 1 landing, runtime.ts's real
   *  ai-runtime call sites don't supply them yet either (deferred — see the
   *  plan's Phase 1 entry), so this is undefined on every current caller. */
  needVector?: NeedVector;
  /** The path this plan pursued and its progress; source "world" = real season standings. */
  victoryPath?: { path: AutomationVictoryPath; progress: number; source: "world" | "heuristic" };
};

export type AutomationPlannerPhase =
  | "choose_frontier"
  | "summarize_frontier"
  | "analyze_iter_total"
  | "analyze_per_candidate"
  | "analyze_neighbor_lookups"
  | "analyze_score_calc";

export type AutomationPlannerResult = {
  command?: CommandEnvelope;
  diagnostic: AutomationPlannerDiagnostic;
};

export const createAutomationNoopDiagnostic = (
  playerId: string,
  sessionPrefix: AutomationSessionPrefix,
  noCommandReason: AutomationNoopReason
): AutomationPlannerDiagnostic => ({
  playerId,
  sessionPrefix,
  frontierEnemyTargetCount: 0,
  frontierNeutralTargetCount: 0,
  canAttack: false,
  canExpand: false,
  noCommandReason
});
