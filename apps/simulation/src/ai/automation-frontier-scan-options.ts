import type { AutomationPlannerInput, AutomationPlannerPhase, AutomationPlannerTile } from "./automation-command-planner-types.js";
import type { analyzeOwnedFrontierTargetsFromLookup } from "./frontier-command-planner.js";
import type { PlannerAttackOdds } from "./ai-attack-odds-planner.js";
import { createAiExpandPricing } from "./ai-expand-pricing.js";

type FrontierScanOptions = NonNullable<Parameters<typeof analyzeOwnedFrontierTargetsFromLookup>[3]>;

/**
 * The options both of planAutomationCommand's frontier scans (narrow, then
 * the broad fallback) pass to analyzeOwnedFrontierTargetsFromLookup. EXPAND
 * candidates are priced by distance from the House's settled towns, AFCs and
 * docks (ai-expand-pricing.ts) against its war-reserved spendable manpower.
 */
export const automationFrontierScanOptions = <TTile extends AutomationPlannerTile>(
  input: AutomationPlannerInput<TTile>,
  scan: { canAttack: boolean; canExpand: boolean; needsFood: boolean; spendableManpower: number; linkValueTownKeys: ReadonlySet<string> | undefined; attackOdds: PlannerAttackOdds }
): FrontierScanOptions => ({
  canAttack: scan.canAttack,
  canExpand: scan.canExpand,
  needsFood: scan.needsFood,
  expandPricing: createAiExpandPricing(input, input.expandPriceAnchors ?? [], scan.spendableManpower),
  preferFogEfficientExpansion: true,
  ...(input.dockLinksByDockTileKey ? { dockLinksByDockTileKey: input.dockLinksByDockTileKey } : {}),
  ...(input.expansionObjective ? { expansionObjective: input.expansionObjective } : {}),
  ...(input.reachLookup ? { reachLookup: input.reachLookup } : {}),
  ...(input.nonHostilePlayerIds ? { nonHostilePlayerIds: input.nonHostilePlayerIds } : {}),
  ...(input.victoryFocusTargets ? { victoryFocusTargets: input.victoryFocusTargets, ...(input.attackStalemateTargetTileKeys ? { attackStalemateTargetTileKeys: input.attackStalemateTargetTileKeys } : {}) } : {}),
  isPoorOddsTarget: scan.attackOdds.isPoor,
  ...(scan.linkValueTownKeys ? { linkValueTownKeys: scan.linkValueTownKeys } : {}),
  onAnalyzeTiming: (phase, durationMs) => {
    input.onPhaseTiming?.({ phase: phase as AutomationPlannerPhase, durationMs });
  }
});
