import { createPlannerAttackOdds } from "./ai-attack-odds-planner.js";
import { armsAndOddsDiagnostics, armsBuildCanCloseGap, chooseArmsBuild, type ArmsBuild, type ArmsBuildSkips } from "./build/arms-build-planner.js";
import { attackHasFundedMuster } from "./ai-attack-muster-funding.js";
import { resourceSlotHeadroomFrom } from "./food-slot-relief-surplus.js";
import { planRelayBeaconWithFoodWait } from "./relay-beacon-food-wait.js";
import { chooseAiAetherCommand } from "./ai-aether-planner.js";
import { planEconomyInterrupt } from "./economy-interrupt-planner.js";
import type { DomainTileState } from "@border-empires/game-domain";
import { ATTACK_MANPOWER_MIN, DEVELOPMENT_PROCESS_LIMIT, EXPAND_MANPOWER_COST, FRONTIER_CLAIM_COST, SETTLE_COST } from "@border-empires/shared";
import { automationFrontierScanOptions } from "./automation-frontier-scan-options.js";
import { spendableDefenceManpowerForPlanner, spendableManpowerForPlanner } from "./automation-command-planner-war-reserve.js";
import { chooseBestDefenceBuild } from "./build/defence-build-planner.js";

import { buildScoringNeedVectorFromPlannerInput, needVectorFromPlannerInput } from "./build/build-need-vector.js";

import { analyzeOwnedFrontierTargetsFromLookup } from "./frontier-command-planner.js";
import { explainFrontierOriginTile } from "./planner-candidate-index.js";
import { BROAD_FALLBACK_FRONTIER_SAMPLE_CAP, createOwnedFrontierTileScans, strideSample } from "./broad-fallback-sample.js";
import { townSupportNeededOrigins } from "./automation-command-planner-town-support-origins.js";
import {
  RELAY_BEACON_FRONTIER_SAMPLE_CAP,
  RELAY_BEACON_SETTLED_SAMPLE_CAP,
  dedupeTiles,
  emptyFrontierAnalysis,
  hasActionableFrontierAnalysis
} from "./automation-command-planner-frontier-helpers.js";
import {
  chooseBestEconomicBuild,
  chooseBestSiegeBatteryBuild
} from "./structure-command-planner.js";
import { chooseBestRelayBeaconBuild, relayBeaconAffordable } from "./relay-beacon-command-planner.js";
import type { RelayBeaconSiteSkips } from "./relay-beacon-site-rules.js";
import { structurePlayerFromPlannerInput } from "./automation-structure-player.js";
import { foodSlotReliefFromPlannerInput } from "./food-slot-relief.js";
import { ownedNetworkInstallationCount } from "./planner-owned-structure-counts.js";
import { economyWeak, foodCoverageLow } from "./ai-economic-heuristics.js";
import { buildAutomationStrategicSnapshot } from "./automation-strategic-snapshot.js";
import type { AutomationPlannerDecisionContext } from "./automation-command-planner-helpers.js";
import { runUtilityPolicy } from "./utility/utility-dispatch.js";
import { applyActionAdmission, cooldownsForAdmissions } from "./automation-action-admission.js";
import { withReachStripClaim } from "./reach-strip-claim.js";

import {
  createAutomationNoopDiagnostic,
  AUTOMATION_NOOP_REASONS,
  AUTOMATION_PREPLAN_REASONS,
  AUTOMATION_PREPLAN_PROGRESS_STATES
} from "./automation-command-planner-types.js";
import type {
  AutomationNoopReason,
  AutomationPlannerDiagnostic,
  AutomationPlannerInput,
  AutomationPlannerPhase,
  AutomationPlannerResult,
  AutomationPlannerTile,
  AutomationPreplanProgressState,
  AutomationSessionPrefix
} from "./automation-command-planner-types.js";
import { economicBuildDiagnostics } from "./build/economic-synergy-diagnostics.js";
import { linkValueTownKeys } from "./build/economic-synergy-scoring.js";

export {
  AUTOMATION_NOOP_REASONS,
  AUTOMATION_PREPLAN_REASONS,
  AUTOMATION_PREPLAN_PROGRESS_STATES,
  createAutomationNoopDiagnostic
};
export type {
  AutomationNoopReason,
  AutomationPlannerDiagnostic,
  AutomationPlannerPhase,
  AutomationPlannerResult,
  AutomationPlannerTile,
  AutomationPreplanProgressState,
  AutomationSessionPrefix
};
export type { AutomationPreplanReason } from "./automation-command-planner-types.js";

export const planAutomationCommand = <TTile extends AutomationPlannerTile>(
  input: AutomationPlannerInput<TTile>
): AutomationPlannerResult => {
  const recordPhaseTiming = (phase: AutomationPlannerPhase, startedAt: number): void => {
    input.onPhaseTiming?.({
      phase,
      durationMs: Math.max(0, Date.now() - startedAt)
    });
  };
  if (input.hasActiveLock) {
    return {
      diagnostic: createAutomationNoopDiagnostic(input.playerId, input.sessionPrefix, "active_lock")
    };
  }

  const interrupt = chooseAiAetherCommand(input) ?? planEconomyInterrupt(input);
  if (interrupt) return interrupt;

  // Restrict per-AI candidate sets to the spatial focus front when present.
  // Without this, large empires made per-tick selectors (structure build)
  // iterate the full owned/frontier set every tick. Fall back to the
  // unfiltered list when the focus excludes everything, so the AI never
  // starves on a bad focus.
  const focusFront = input.spatialFocusFront;
  // Tracks whether restrictToFocus had to widen to the unfiltered list this
  // call (defined focus front, zero overlap with the candidate set). Feeding
  // a fallback-found result into scanFoundActionableCandidate would defeat
  // ai-spatial-focus.ts's unproductive-streak rotation (production incident:
  // AI-4/ai-1 pinned on the same dead front for 10+ minutes). See tests below.
  let frontierScanUsedFocusFallback = false;
  let buildScanUsedFocusFallback = false;
  const restrictToFocus = <T extends AutomationPlannerTile>(
    tiles: readonly T[],
    onFallback?: () => void
  ): readonly T[] => {
    if (!focusFront || tiles.length === 0) return tiles;
    const filtered = tiles.filter((tile) => focusFront.has(`${tile.x},${tile.y}`));
    if (filtered.length > 0) return filtered as readonly T[];
    onFallback?.();
    return tiles;
  };
  // See broad-fallback-sample.ts for behavior/rationale (factored out to keep this file under the repo's 500-line cap).
  const { ownedFrontierTiles, ownedFrontierTilesSample, ownedFrontierTilesComputedCount } = createOwnedFrontierTileScans({
    ownedTiles: input.ownedTiles,
    frontierTilesLength: input.frontierTiles.length,
    playerId: input.playerId,
    restrictToFocus
  });
  // canAttack deliberately uses raw input.manpower, not the war-reserved
  // spendableManpower below — see automation-command-planner-war-reserve.ts.
  const canAttack = input.points >= FRONTIER_CLAIM_COST && input.manpower >= ATTACK_MANPOWER_MIN;
  const spendableManpower = spendableManpowerForPlanner(input);
  // SETTLE_COST reserves gold for the SETTLE step (#1055). EXPAND's price is per tile (distance from home); this gates on the
  // cheapest claim and the frontier scan drops each candidate the House can't pay for (automation-frontier-scan-options.ts).
  const canExpand = input.points >= SETTLE_COST && spendableManpower >= EXPAND_MANPOWER_COST;
  // strategicFrontierTiles (isStrategicFrontierTile: good SETTLE candidates — e.g. interior gaps that improve territory shape) used to sit ahead of
  // frontierTiles here, but there is no SETTLE decision class in the AI's utility policy — the AI never acts on "good to settle" directly. Worse,
  // when hotFrontierTiles is empty this tier fired first and starved the EXPAND/ATTACK scan: analyzeOwnedFrontierTargetsFromLookup only looks for
  // targets among an origin's immediate neighbors, and "good to settle" (defensive shape/economic value of the tile itself) says nothing about
  // whether an origin has an unclaimed/hostile neighbor to expand into. Production case: ai-1 had 266 strategicFrontierTiles (mostly interior
  // gaps with no expand-worthy neighbors) and 0 hotFrontierTiles, so the scan was pinned on the strategic set every tick — permanently starving
  // whatever genuinely expandable tile existed elsewhere in its 421-tile frontier — while never being able to act on the strategic tiles anyway.
  const baseFrontierOrigins =
    (input.hotFrontierTiles?.length
      ? input.hotFrontierTiles
      : input.frontierTiles.length > 0
        ? input.frontierTiles
        : input.ownedTiles) as readonly TTile[];
  const baseFrontierOriginKeys = new Set(baseFrontierOrigins.map((tile) => `${tile.x},${tile.y}`));
  // Source dock/town-support origins from the incrementally-maintained
  // buildCandidateTiles set instead of scanning every owned tile.
  // isBuildCandidateTile (planner-candidate-index.ts) already includes any
  // tile with its own dockId/town, so buildCandidateTiles is a safe
  // superset here — bounded by resource/dock/town/hostile-border tile
  // count, not total empire size. Only fall back to a full owned-tile scan
  // when the incremental set isn't supplied (e.g. direct unit-test calls).
  const dockTownScanSource = input.buildCandidateTiles?.length ? input.buildCandidateTiles : input.ownedTiles;
  const dockOrigins = dockTownScanSource.filter(
    (tile) => Boolean(tile.dockId) && !baseFrontierOriginKeys.has(`${tile.x},${tile.y}`)
  );
  const townSupportOrigins = townSupportNeededOrigins(dockTownScanSource, input.playerId, input.tilesByKey);
  const unfilteredNarrowOrigins =
    dockOrigins.length > 0 || townSupportOrigins.length > 0
      ? dedupeTiles([...baseFrontierOrigins, ...townSupportOrigins, ...dockOrigins])
      : baseFrontierOrigins;
  const narrowFrontierOrigins = restrictToFocus(unfilteredNarrowOrigins, () => {
    frontierScanUsedFocusFallback = true;
  });
  // settledTileCount/townCount are already incrementally maintained per
  // player (player-runtime-summary.ts) and supplied on every real call
  // path. controlledTileCount is just settled + frontier tile counts
  // (mutually exclusive ownershipState values) — no scan needed. Only fall
  // back to a full owned-tile sweep when a caller doesn't supply both
  // counts (e.g. direct unit-test calls); this used to run unconditionally
  // on every plan regardless of empire size.
  let settledTileCount = input.settledTileCount;
  let townCount = input.townCount;
  let controlledTileCount: number;
  if (settledTileCount !== undefined && townCount !== undefined) {
    controlledTileCount =
      settledTileCount + (input.frontierTiles.length > 0 ? input.frontierTiles.length : ownedFrontierTiles().length);
  } else {
    let computedSettledTileCount = 0;
    let computedTownCount = 0;
    let computedControlledTileCount = 0;
    for (const tile of input.ownedTiles) {
      const isSettled = tile.ownershipState === "SETTLED";
      const isFrontier = tile.ownershipState === "FRONTIER";
      if (isSettled || isFrontier) computedControlledTileCount += 1;
      if (settledTileCount === undefined && isSettled) computedSettledTileCount += 1;
      if (townCount === undefined && isSettled && tile.town) computedTownCount += 1;
    }
    settledTileCount = settledTileCount ?? computedSettledTileCount;
    townCount = townCount ?? computedTownCount;
    controlledTileCount = computedControlledTileCount;
  }
  const incomePerMinute = input.incomePerMinute ?? 0;
  const needsFood = foodCoverageLow(input.strategicResources, townCount, input.slotSupplyByResource && input.slotDemandByResource ? { supply: input.slotSupplyByResource.FOOD ?? 0, demand: input.slotDemandByResource.FOOD ?? 0 } : undefined);
  const needsEconomy = economyWeak(input.manpower, settledTileCount);
  const frontierStartedAt = Date.now();
  const attackOdds = createPlannerAttackOdds(input);
  const linkValueTowns = input.townEconomy ? linkValueTownKeys(input.townEconomy) : undefined;
  const frontierScanOptions = automationFrontierScanOptions(input, { canAttack, canExpand, needsFood, spendableManpower, linkValueTownKeys: linkValueTowns, attackOdds });
  let frontierOrigins = narrowFrontierOrigins;
  let frontierAnalysis =
    canAttack || canExpand
      ? analyzeOwnedFrontierTargetsFromLookup(input.tilesByKey, frontierOrigins, input.playerId, frontierScanOptions)
      : emptyFrontierAnalysis();
  let frontierAnalysisActionable = hasActionableFrontierAnalysis(frontierAnalysis);
  // True when the narrow/hot scan alone was already actionable, so the
  // broad sweep below never ran ("tunnel vision" — see
  // docs/agents/topics/ai-planner.md). Feeds sim_ai_broad_fallback_skipped_total
  // and, via forceBroadFrontierScan above, ai-hot-frontier-streak.ts.
  let broadFallbackSkipped = false;
  if ((canAttack || canExpand) && input.frontierTiles.length > 0) {
    if (frontierAnalysisActionable && !input.forceBroadFrontierScan) {
      broadFallbackSkipped = true;
    } else {
      // Uses ownedFrontierTilesSample() (bounded), not ownedFrontierTiles()
      // (unbounded O(owned) scan) — see that function's doc comment.
      const broadFrontierOriginsAll = dedupeTiles([
        ...narrowFrontierOrigins,
        ...strideSample(input.frontierTiles, BROAD_FALLBACK_FRONTIER_SAMPLE_CAP),
        ...ownedFrontierTilesSample()
      ]);
      // The broad fallback also respects the spatial focus front so a large
      // empire cannot blow up planner CPU through the fallback path.
      const broadFrontierOrigins = restrictToFocus(broadFrontierOriginsAll, () => {
        frontierScanUsedFocusFallback = true;
      });
      if (broadFrontierOrigins.length > frontierOrigins.length) {
        const broadFrontierAnalysis = analyzeOwnedFrontierTargetsFromLookup(input.tilesByKey, broadFrontierOrigins, input.playerId, frontierScanOptions);
        if (hasActionableFrontierAnalysis(broadFrontierAnalysis)) {
          frontierOrigins = broadFrontierOrigins;
          frontierAnalysis = broadFrontierAnalysis;
          frontierAnalysisActionable = true;
        }
      }
    }
  }
  recordPhaseTiming("choose_frontier", frontierStartedAt);

  const effectiveDevelopmentProcessCount = Math.min(DEVELOPMENT_PROCESS_LIMIT, input.activeDevelopmentProcessCount + Math.max(0, input.reservedDevelopmentSlots ?? 0));
  let economicBuild: ReturnType<typeof chooseBestEconomicBuild> | undefined;
  let fortBuild: ReturnType<typeof chooseBestDefenceBuild> | undefined;
  let armsBuild: ArmsBuild | undefined;
  const armsBuildSkips: ArmsBuildSkips = { noSite: 0 };
  let siegeBatteryBuild: ReturnType<typeof chooseBestSiegeBatteryBuild> | undefined;
  let relayBeaconBuild: ReturnType<typeof chooseBestRelayBeaconBuild> | undefined;
  const relayBeaconSiteSkips: RelayBeaconSiteSkips = { spacing: 0 };
  let beaconAffordable = true;
  let beaconWaitingOnFood: (() => boolean) | undefined;
  if (input.sessionPrefix === "ai-runtime" && effectiveDevelopmentProcessCount < DEVELOPMENT_PROCESS_LIMIT) {
    const structurePlayer = structurePlayerFromPlannerInput(input, { settledTileCount, townCount, incomePerMinute });
    const structureCandidates = input.buildCandidateTiles?.length ? input.buildCandidateTiles : input.ownedTiles;
    const buildCandidates = restrictToFocus(structureCandidates, () => {
      buildScanUsedFocusFallback = true;
    });
    // Competition is resolved by scoring, not a boolean gate — always compute
    // so BUILD_ECONOMY can be scored even when frontier action is available.
    // buildScoringNeedVector feeds the catalog's need-weighted candidates
    // (economic-structure-catalog.ts) — see its own doc comment for why it's
    // computed ahead of the strategic snapshot below rather than reusing that.
    const buildScoringNeedVector = buildScoringNeedVectorFromPlannerInput(input, { settledTileCount, incomePerMinute, frontierEnemyTargetCount: frontierAnalysis.frontierEnemyTargetCount });
    economicBuild = chooseBestEconomicBuild(structurePlayer, input.ownedTiles, input.tilesByKey, buildCandidates, buildScoringNeedVector);
    // Defence: best Fort tier; when threatened, only on garrisons facing the threat
    // (whole territory, not the focus front), else a Palisade, and either may spend the war reserve.
    const freeSlots = (resource: "TITANIUM" | "FOOD"): number | undefined =>
      input.slotSupplyByResource?.[resource] === undefined ? undefined : input.slotSupplyByResource[resource]! - (input.slotDemandByResource?.[resource] ?? 0);
    const defencePlayer = { ...structurePlayer, manpower: spendableDefenceManpowerForPlanner(input) };
    // Rival Houses only: Insurgents have no factories to match.
    if (input.defenceThreatened || frontierAnalysis.frontierEnemyPlayerTargetCount > 0) armsBuild = chooseArmsBuild(defencePlayer, input.ownedTiles, input.tilesByKey, structureCandidates, armsBuildSkips);
    fortBuild = chooseBestDefenceBuild(defencePlayer, input.ownedTiles, input.tilesByKey, input.defenceThreatened ? structureCandidates : buildCandidates, { freeTitaniumSlots: freeSlots("TITANIUM"), freeFoodSlots: freeSlots("FOOD"), ...(input.defenceThreatened && input.defenceThreatPlayerIds ? { threatPlayerIds: input.defenceThreatPlayerIds } : {}) });
    // Threatened, and the factory wouldn't end the half-strength penalty: the fort goes first.
    if (armsBuild && fortBuild && input.defenceThreatened && !armsBuildCanCloseGap(armsBuild, defencePlayer, input.hostileNeighbours)) armsBuild = undefined;
    siegeBatteryBuild = chooseBestSiegeBatteryBuild(structurePlayer, input.ownedTiles, input.tilesByKey, buildCandidates);
    // The relay beacon is the one build that may target an owned FRONTIER
    // tile (it settles it first — see chooseBestRelayBeaconBuild). The shared
    // `buildCandidates` list can't supply those: isBuildCandidateTile requires
    // ownershipState === "SETTLED", so a reach-locked AI whose only remaining
    // ground is frontier would see zero beacon sites and stay locked forever.
    // Give the beacon its own candidate list = settled build candidates plus a
    // bounded, focus-restricted sample of owned frontier tiles. Sampled (not
    // the full frontier set) because estimateNewReachCoverage box-scans up to
    // the full reach box per candidate, and a large empire's
    // frontier runs to many hundreds of tiles — per AGENTS.md's AI CPU
    // guardrails, planner-static builders must stay bounded.
    const beaconFrontierCandidates = restrictToFocus(
      strideSample(input.frontierTiles, RELAY_BEACON_FRONTIER_SAMPLE_CAP),
      () => {
        buildScanUsedFocusFallback = true;
      }
    );
    const beaconSettledCandidates = strideSample(input.ownedTiles, RELAY_BEACON_SETTLED_SAMPLE_CAP).filter(
      (tile) =>
        tile.ownerId === input.playerId &&
        tile.terrain === "LAND" &&
        tile.ownershipState === "SETTLED" &&
        (!focusFront || focusFront.has(`${tile.x},${tile.y}`))
    );
    beaconAffordable = relayBeaconAffordable(structurePlayer, input.ownedTiles);
    const beaconPlan = planRelayBeaconWithFoodWait(
      structurePlayer,
      input.ownedTiles,
      input.tilesByKey,
      dedupeTiles([...buildCandidates, ...beaconFrontierCandidates, ...beaconSettledCandidates]),
      input.reachLookup,
      relayBeaconSiteSkips
    );
    relayBeaconBuild = beaconPlan.build;
    // Lazy: food relief only asks at exactly-full FOOD with no free relief left.
    beaconWaitingOnFood = () => beaconPlan.waitingOnFood(strategic);
  }

  // Debug-only bridge from the generic TTile scan to explainFrontierOriginTile's
  // concrete DomainTileState signature (same cast pattern as
  // frontier-command-planner.ts's domainTilesByKey) — TTile's structural
  // shape (AutomationPlannerTile) already matches at runtime, but the
  // generic type parameter isn't verifiable against DomainTileState at
  // compile time without this assertion.
  const domainTilesByKey = input.tilesByKey as unknown as ReadonlyMap<string, DomainTileState>;
  const diagnosticBase: AutomationPlannerDiagnostic = {
    playerId: input.playerId,
    tacticalOmittedOriginCount: input.tacticalView?.omittedOriginCount,
    tacticalVisibleTileCount: input.tacticalView?.visibleTileKeys.length,
    sessionPrefix: input.sessionPrefix,
    frontierEnemyTargetCount: frontierAnalysis.frontierEnemyTargetCount,
    frontierEnemyPlayerTargetCount: frontierAnalysis.frontierEnemyPlayerTargetCount,
    frontierBarbarianTargetCount: frontierAnalysis.frontierBarbarianTargetCount,
    frontierNonHostileTargetCount: frontierAnalysis.frontierNonHostileTargetCount ?? 0,
    frontierNeutralTargetCount: frontierAnalysis.frontierNeutralTargetCount,
    frontierOpportunityEconomic: frontierAnalysis.frontierOpportunityEconomic,
    frontierOpportunityTownSupport: frontierAnalysis.frontierOpportunityTownSupport,
    frontierOpportunityScout: frontierAnalysis.frontierOpportunityScout,
    frontierOpportunityScaffold: frontierAnalysis.frontierOpportunityScaffold,
    frontierOpportunityWaste: frontierAnalysis.frontierOpportunityWaste,
    frontierExpandUnaffordable: frontierAnalysis.frontierExpandUnaffordable ?? 0,
    neighborCandidateTotal: frontierAnalysis.neighborCandidateTotal,
    missingNeighborTileCount: frontierAnalysis.missingNeighborTileCount,
    canAttack,
    canExpand,
    ownedTileCount: input.ownedTiles.length,
    // Diagnostic-only: report the cached count without forcing computation
    // (0 means the lazy fallback was never needed this tick, which is the
    // common/healthy case for any empire with populated frontier sets).
    ownedFrontierTileCount: ownedFrontierTilesComputedCount(),
    broadFallbackSkipped: broadFallbackSkipped || undefined,
    narrowAnalyzeCapped: frontierAnalysis.narrowAnalyzeCapped || undefined,
    ...(focusFront ? { spatialFocusFrontSize: focusFront.size } : {}),
    spatialFocusFallback: (frontierScanUsedFocusFallback || buildScanUsedFocusFallback) || undefined,
    frontierTileCountInput: input.frontierTiles.length,
    hotFrontierTileCountInput: input.hotFrontierTiles?.length ?? 0,
    strategicFrontierTileCountInput: input.strategicFrontierTiles?.length ?? 0,
    frontierOriginCount: frontierOrigins.length,
    dockOriginCount: dockOrigins.length,
    frontierOriginKeysSample: frontierOrigins.slice(0, 8).map((tile) => `${tile.x},${tile.y}`),
    // Debug-only: explains *why* each sampled origin was classified hot —
    // recomputed live from tilesByKey, so a mismatch against the cached
    // hotFrontierTileKeys entry that produced this origin set (reason:
    // "not_owned_frontier" or "none") is a stale-index signal, not a
    // legitimately hot tile. See planner-candidate-index.ts's
    // explainFrontierOriginTile, which mirrors isHotFrontierTile exactly.
    frontierOriginExplanations: frontierOrigins
      .slice(0, 8)
      .map((tile) => explainFrontierOriginTile(input.playerId, tile as unknown as DomainTileState, domainTilesByKey)),
    // Feeds ai-spatial-focus.ts's unproductive-streak rotation (via
    // runtime.ts): whether *any* category (frontier/settle/build) found
    // something actionable this tick, restricted to the same spatial-focus
    // front. Results found only via restrictToFocus's unfiltered-fallback
    // widening (frontierScanUsedFocusFallback / buildScanUsedFocusFallback)
    // do NOT count — see the fallback tracking above and its regression test.
    scanFoundActionableCandidate:
      (frontierAnalysisActionable && !frontierScanUsedFocusFallback) ||
      (Boolean(economicBuild) && !buildScanUsedFocusFallback) ||
      (Boolean(fortBuild) && !buildScanUsedFocusFallback) ||
      (Boolean(siegeBatteryBuild) && !buildScanUsedFocusFallback),
    // Debug-only: the economic pick, its score and the synergy state behind it.
    ...economicBuildDiagnostics(economicBuild, input.townEconomy),
    // Debug-only: what chooseBestRelayBeaconBuild actually picked, so
    // BUILD_BEACON's state can be traced via /admin/debug/ai/decisions
    // instead of inferring it (wrongly) from unrelated fields like
    // frontierNeutralTargetCount — see decisions.ts's scoreBuildBeacon.
    ...(relayBeaconBuild
      ? {
          relayBeaconBuildCandidate: `${relayBeaconBuild.tile.x},${relayBeaconBuild.tile.y}${relayBeaconBuild.needsSettle ? ":needsSettle" : ""}`,
          relayBeaconSiteValue: relayBeaconBuild.siteValue
        }
      : {}),
    ...(relayBeaconSiteSkips.spacing > 0 ? { relayBeaconSiteSkips } : {}),
    ...armsAndOddsDiagnostics(armsBuild, armsBuildSkips, attackOdds),
    ...(typeof input.playerScopeKeyCount === "number" ? { playerScopeKeyCount: input.playerScopeKeyCount } : {}),
    ...(typeof input.playerScopeTileCount === "number" ? { playerScopeTileCount: input.playerScopeTileCount } : {})
  };

  const context: AutomationPlannerDecisionContext<TTile> = {
    playerId: input.playerId,
    clientSeq: input.clientSeq,
    issuedAt: input.issuedAt,
    sessionPrefix: input.sessionPrefix,
    diagnostic: diagnosticBase,
    frontierAnalysis,
    needsFood,
    needsEconomy
  };
  const summarizeStartedAt = Date.now();
  const preferredEnemyAttack = frontierAnalysis.enemyAttack?.poorOdds ? undefined : frontierAnalysis.enemyAttack ?? (frontierAnalysis.frontierEnemyPlayerTargetCount === 0 ? frontierAnalysis.attack : undefined);

  // buildAutomationStrategicSnapshot only ever needs settled tiles carrying
  // a resource/dockId/town (for victory-path scoring) — every such tile is
  // already guaranteed to be in buildCandidateTiles (isBuildCandidateTile in
  // planner-candidate-index.ts includes resource || dockId || town), so this
  // is a lossless substitution that avoids yet another O(owned) scan.
  const strategicOwnedTiles = input.buildCandidateTiles?.length ? input.buildCandidateTiles : input.ownedTiles;
  const strategic = buildAutomationStrategicSnapshot({
    playerId: input.playerId,
    points: input.points,
    manpower: input.manpower,
    settledTileCount,
    controlledTileCount,
    townCount,
    incomePerMinute,
    ...(input.strategicResources ? { strategicResources: input.strategicResources } : {}),
    ownedTiles: strategicOwnedTiles,
    tilesByKey: input.tilesByKey,
    frontierAnalysis,
    needsFood,
    needsEconomy,
    canAttack,
    canExpand,
    economicBuildAvailable: Boolean(economicBuild),
    fortBuildAvailable: Boolean(fortBuild),
    siegeBatteryBuildAvailable: Boolean(siegeBatteryBuild),
    ...(input.previousVictoryPath ? { previousVictoryPath: input.previousVictoryPath } : {}),
    ...(input.previousWarPostureLatch ? { previousWarPostureLatch: input.previousWarPostureLatch } : {}),
    ...(input.pathPopulationCounts ? { pathPopulationCounts: input.pathPopulationCounts } : {}),
    ...(input.worldVictoryProgress ? { worldVictoryProgress: input.worldVictoryProgress } : {}),
    ...(typeof input.activeMusterCount === "number" ? { activeMusterCount: input.activeMusterCount } : {}),
    ...(input.musterTileKeys ? { musterTileKeys: input.musterTileKeys } : {})
  });
  input.onStrategicSnapshot?.(strategic);

  // Phase 1 (§9/§10.1): report-only — mutating diagnosticBase is safe since
  // context.diagnostic isn't read before runUtilityPolicy's spread of it below.
  const needVector = needVectorFromPlannerInput(input, {
    settledTileCount,
    incomePerMinute,
    frontierEnemyTargetCount: frontierAnalysis.frontierEnemyTargetCount,
    victoryPathProgress: strategic.primaryVictoryPathProgress
  });
  if (needVector) diagnosticBase.needVector = needVector;
  diagnosticBase.victoryPath = { path: strategic.primaryVictoryPath, progress: strategic.primaryVictoryPathProgress, source: input.worldVictoryProgress ? "world" : "heuristic" };
  const foodSlotBlocked = !input.slotSupplyByResource && [...(input.blockedActionKeys?.values() ?? [])].some((code) => code === "INSUFFICIENT_SLOT");
  const foodSlotRelief = foodSlotReliefFromPlannerInput(
    input.ownedTiles,
    input.playerId,
    input.foodDormantEconomicStructureKeys,
    input.tilesByKey,
    input.slotSupplyByResource?.FOOD,
    input.slotDemandByResource?.FOOD,
    foodSlotBlocked,
    input.ownedStructureCounts?.RELAY_BEACON,
    ownedNetworkInstallationCount(input.ownedStructureCounts),
    resourceSlotHeadroomFrom(input.slotSupplyByResource, input.slotDemandByResource),
    beaconWaitingOnFood,
    input.sessionPrefix === "ai-runtime"
      ? { developmentSlotFree: effectiveDevelopmentProcessCount < DEVELOPMENT_PROCESS_LIMIT, blockedActionKeys: input.blockedActionKeys }
      : undefined
  );
  recordPhaseTiming("summarize_frontier", summarizeStartedAt);
  const result = runUtilityPolicy({
    context,
    strategic,
    canAttack,
    canExpand,
    devSlotAvailable: effectiveDevelopmentProcessCount < DEVELOPMENT_PROCESS_LIMIT,
    preferredEnemyAttack,
    victoryFocusTargets: input.victoryFocusTargets,
    economicBuild,
    armsBuild,
    fortBuild,
    ...(input.defenceThreatened ? { defenceThreatened: true } : {}),
    siegeBatteryBuild,
    relayBeaconBuild,
    relayBeaconAffordable: beaconAffordable,
    foodSlotReliefTarget: foodSlotRelief.reliefTarget,
    foodSlotsExhausted: foodSlotRelief.exhausted,
    foodSlotReenableTarget: foodSlotRelief.reenableTarget,
    attackStalemateTargetTileKeys: input.attackStalemateTargetTileKeys,
    attackMusterFunded: (selection) =>
      attackHasFundedMuster({ playerId: input.playerId, from: selection.from, target: selection.target, musterTileKeys: input.musterTileKeys, tilesByKey: input.tilesByKey }),
    expansionObjective: input.expansionObjective,
    points: input.points,
    manpower: input.manpower,
    decisionCooldowns: cooldownsForAdmissions(input),
    beaconBoostActive: input.beaconBoostActive ?? false
  });
  const admitted = applyActionAdmission({ input, result, foodSlotBlocked, foodSlotReliefTarget: foodSlotRelief.reliefTarget });
  return withReachStripClaim(input, admitted, { canExpand, spendableManpower });
};
