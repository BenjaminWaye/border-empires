import type { NewcomerProtection } from "@border-empires/shared";
import type { AiSurveyObjective } from "./ai-survey-objective.js";
import type { AiTacticalTileFields } from "./ai-tactical-tile.js";
import type { AiTacticalView } from "./ai-tactical-view.js";
import type { DomainStrategicResourceKey, DomainTileState } from "@border-empires/game-domain";
import type { EconomicStructureType, FortVariant, RefineryFieldAssignment, SlotResource, Terrain } from "@border-empires/shared";
import type { PlannerOwnedStructureCounts } from "./planner-owned-structure-counts.js";
import type { WorldVictoryProgress } from "./victory-path-scoring.js";
import type { TownEconomyEntry } from "./build/town-economy-view.js";
import type { DefenceThreat, HostileNeighbour } from "./ai-defence-threat.js";
import type { PlannerRegimentDefence } from "./ai-regiment-defence-view.js";

/**
 * Serializable world-view snapshot passed to AI and system worker threads via
 * postMessage. Contains only the data needed for planning.
 */

// ─── Tile view ────────────────────────────────────────────────────────────────

export type PlannerTileView = AiTacticalTileFields & {
  x: number;
  y: number;
  terrain: Terrain;
  resource?: DomainTileState["resource"];
  dockId?: string;
  /** True when the tile carries a natural wonder. Presence-only — the AI planner's
   *  reach/frontier scoring only needs "is this a wonder tile", not the wonder's type. */
  naturalWonder?: boolean;
  ownerId?: string;
  ownershipState?: DomainTileState["ownershipState"];
  afc?: { ownerId?: string; status?: string; newcomerProtection?: NewcomerProtection };
  /** Capture-hold deadline (shared capture-hold.ts): a held FRONTIER tile is a real fight, not a free capture. */
  captureHoldUntil?: number;
  /** Minimal town info needed to score settlement priority. */
  town?: {
    population?: number;
    supportMax?: number;
    supportCurrent?: number;
    type?: "MARKET" | "FARMING";
    name?: string;
    populationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
    newcomerProtection?: NewcomerProtection;
  } | null;
  /** variant: tells a Palisade (one FOOD slot) from the Fort tiers; read by build/defence-site-score.ts and build/palisade-removal.ts. upgradingFrom: the tier that still defends during an upgrade. */
  fort?: { ownerId?: string; status?: string; variant?: FortVariant | undefined; upgradingFrom?: FortVariant | undefined } | null;
  observatory?: { ownerId?: string; status?: string } | null;
  /** variant: the siege tier, read by build/siege-aura-coverage.ts. */
  siegeBattery?: { ownerId?: string; status?: string; variant?: string | undefined } | null;
  /** refineryField: a town refinery's stored field anchor (shared/refineries), read by build/refinery-*.ts. */
  economicStructure?: { ownerId?: string; type?: EconomicStructureType; status?: string; inactiveReason?: string; refineryField?: RefineryFieldAssignment } | null;
};

export type PlannerDockView = {
  dockId: string;
  tileKey: string;
  pairedDockId: string;
  connectedDockIds?: readonly string[];
};

// ─── Per-player view ──────────────────────────────────────────────────────────

export type PlannerPlayerView = {
  tacticalView?: AiTacticalView;
  installedModuleTechIds?: readonly string[] | undefined;
  surveyObjective?: AiSurveyObjective;
  id: string;
  points: number;
  manpower: number;
  techIds?: string[];
  manifestsGifted?: number;
  domainIds?: string[];
  afcUpgradeRuleset?: "afc-v1";
  /** Resonance Hijack recharge (afcCampaign.hijackReadyAt), so the planner never proposes one the server will refuse. */
  afcHijackReadyAt?: number;
  strategicResources?: Partial<Record<DomainStrategicResourceKey, number>>;
  settledTileCount?: number;
  townCount?: number;
  incomePerMinute?: number;
  /** Bumped whenever territory/frontier/pending-settlement key sets change. */
  tileCollectionVersion: number;
  /**
   * Bumped only when tile *ownership* changes (EXPAND, ATTACK, tile loss).
   * Building placements, tech updates, and ownershipState transitions do NOT
   * bump this version, so planner-sync-scope.ts skips the O(territory×25)
   * relevance rebuild for non-topology mutations.
   */
  topologyVersion: number;
  /**
   * Tile keys whose ownership changed for this player since the last
   * syncPlayers call. Drained on export — empty between syncs.
   *
   * replacePlayers uses these to apply the relevance rebuild incrementally
   * (O(delta×650)) instead of rebuilding from scratch (O(territory×25)).
   * Empty at steady state → 0ms rebuild.
   */
  topologyDirtyTileKeys: string[];
  /** Whether this player currently holds any combat lock (origin or target). */
  hasActiveLock: boolean;
  territoryTileKeys: string[];
  /**
   * Tile keys inside this player's persistent reach border (see
   * packages/shared/src/reach/reach.ts). Required for EXPAND-family
   * candidate filtering — without it the planner (worker or in-process) has
   * no way to know a target is actually reachable and proposes commands the
   * server rejects OUT_OF_REACH. See automation-command-planner.ts's
   * reachLookup wiring, which builds a lookup closure from this set.
   */
  reachTileKeys: string[];
  /**
   * Tile keys inside this player's current spatial focus front (see
   * ai-spatial-focus.ts) — a bounded BFS window (≤256 owned tiles) around a
   * rotating hot-frontier/build-candidate/settle-pending origin. Computed
   * main-thread-side (only the main thread holds the persistent per-player
   * focus/productivity state across ticks) and synced here so the worker
   * path's automation-command-planner.ts can restrict its frontier scan the
   * same way the in-process path already does via runtime.ts. Empty when no
   * focus has been computed yet (e.g. player owns no territory).
   */
  focusFrontTileKeys: string[];
  frontierTileKeys: string[];
  hotFrontierTileKeys: string[];
  strategicFrontierTileKeys: string[];
  buildCandidateTileKeys: string[];
  /** tileKeys of in-progress settle commands (don't double-settle). */
  pendingSettlementTileKeys: string[];
  /** SETTLED tileKeys with a town — small (tens), safe to spread fresh per sync. */
  townTileKeys: string[];
  /** Settled towns, AFCs and docks EXPAND's distance price is measured from (expand-manpower-price.ts). */
  expandPriceAnchors?: Array<{ x: number; y: number }>;
  activeDevelopmentProcessCount: number;
  ownedStructureCounts?: PlannerOwnedStructureCounts;
  /**
   * Nearest high-value neutral or enemy tile to this player's territory.
   * Computed on the main thread from the beacon index; passed to the worker
   * to guide directional expansion toward distant objectives.
   */
  expansionObjective?: { x: number; y: number; kind: "neutral_value" | "enemy" };
  /** Number of active muster flags this player currently has placed. */
  activeMusterCount?: number;
  /** Tile keys (see tileKeyOf) of this player's currently active muster flags. */
  musterTileKeys?: string[];
  /** Allies and truce partners: their tiles are not attack or muster targets. */
  nonHostilePlayerIds?: string[];
  /** Real 0..1 season-victory progress per path (ai-victory-standings.ts). */
  victoryProgress?: WorldVictoryProgress;
  /** Rivals near or holding a win, 0..1 weight each, never this player (ai-victory-focus.ts). */
  victoryFocusTargets?: Record<string, number>;
  /**
   * Manpower currently staged inside this player's muster flags (out of the
   * pool). The AI war reserve counts it as already reserved — see
   * spendableManpowerForPlanner.
   */
  musterStagedManpower?: number;
  /** When each of this player's timed truces runs out (ms); one entry per truce partner. */
  truceEndsAt?: number[];
  /** Hostile players bordering this AI House and their available manpower (ai-defence-threat-view.ts). AI Houses only. */
  hostileNeighbours?: HostileNeighbour[];
  /** Rival tiles a struck flag of this AI House turned down lately (ai-attack-odds/poor-odds-memory.ts). */
  poorOddsTargetKeys?: string[];
  /** Whether a stronger or attacking hostile threatens this AI House (ai-defence-threat-runtime.ts). */
  defenceThreat?: DefenceThreat;
  /** This AI House's regiment homes and counts, only while regiments are on (ai-regiment-defence-view.ts). */
  regimentDefence?: PlannerRegimentDefence;
  /** Total owned tiles (territoryTileKeys.length = settled + frontier). */
  ownedTileCount: number;
  /** Total frontier tiles (frontierTileKeys.length). */
  frontierTileCount: number;
  // Phase 1 of docs/ai-structure-building-rewrite-plan.md (§9): diagnostic-only
  // — feeds automation-command-planner.ts's needVector reporting, nothing
  // reads these for scoring yet. All optional so a stale/older main-thread
  // build (or a test fixture) omitting them degrades to "no needVector" rather
  // than a type error or bad deficit math — see that file's needVector gate.
  manpowerCapacity?: number;
  manpowerRegenPerMinute?: number;
  slotSupplyByResource?: Partial<Record<SlotResource, number>>;
  slotDemandByResource?: Partial<Record<SlotResource, number>>;
  /** "x,y" keys of economicStructures dormant on FOOD — feeds food-slot-relief.ts. Same optional-degrades-gracefully pattern as the fields above. */
  foodDormantEconomicStructureKeys?: string[];
  /** Per-town stacking/amplifier state (docs/ai-economic-synergy-plan.md). Optional like the fields above. */
  townEconomy?: readonly TownEconomyEntry[];
};

// ─── World view ───────────────────────────────────────────────────────────────

export type PlannerWorldView = {
  /** Tile slice scoped around players currently being planned. */
  tiles: PlannerTileView[];
  /** Dock-route metadata needed for cross-island frontier planning. */
  docks?: PlannerDockView[];
  /** One entry per player that needs planning in this tick. */
  players: PlannerPlayerView[];
};
