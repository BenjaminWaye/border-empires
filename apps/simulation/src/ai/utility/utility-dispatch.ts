/**
 * Utility AI Phase 1 — dispatch layer.
 *
 * Bridges between the utility policy (which scores DecisionClasses) and the
 * existing concrete command builders. The planner computes all candidates
 * (frontier, settlement, builds) exactly as before; this module just chooses
 * which one to act on using utility scores instead of the GOAP waterfall.
 *
 * Entry point: runUtilityPolicy(). Everything else is internal.
 */

import { COIN_CHAIN_TYPES } from "../build/economic-synergy-scoring.js";
import type { AutomationPlannerResult, AutomationPlannerTile } from "../automation-command-planner.js";
import type { AutomationPlannerDecisionContext } from "../automation-command-planner-helpers.js";
import {
  buildPlannerCommand,
  buildPlannerFrontierCommand
} from "../automation-command-planner-helpers.js";
import type { AutomationStrategicSnapshot } from "../automation-strategic-snapshot.js";
import type { FrontierAnalysis } from "../frontier-command-planner.js";
import { tileKeyOf } from "../frontier-scoring.js";
import type {
  chooseBestEconomicBuild,
  chooseBestSiegeBatteryBuild
} from "../structure-command-planner.js";
import type { ArmsBuild } from "../build/arms-build-planner.js";
import type { DefenceBuild } from "../build/defence-build-planner.js";
import type { chooseBestRelayBeaconBuild } from "../relay-beacon-command-planner.js";
import type { FoodSlotReenableTarget, FoodSlotReliefPlan } from "../food-slot-relief.js";
import type { DecisionClass, DecisionInputs } from "./decisions.js";
import { evaluateUtilityPolicy } from "./utility-policy.js";
import { primaryWaitReason, vetoReasonsFor, type WaitContext } from "./wait-reasons.js";
import type { DecisionCooldownMap } from "../ai-rejection-cooldown.js";
import { victoryFocusWeightOf, type VictoryFocusTargets } from "../ai-victory-focus.js";
import { ownFlagInMusterRange } from "../ai-attack-muster-funding.js";
import { aiFlagServesFront, chooseAiFlagSite, type FlagSiteTile } from "../ai-flag-site.js";
import { EXPAND_MANPOWER_COST, MUSTER_MAX_TILES, regimentsEnabled } from "@border-empires/shared";

// ── State type ───────────────────────────────────────────────────────────────

export type UtilityDispatchState<TTile extends AutomationPlannerTile> = {
  // context already carries frontierAnalysis, needsFood, needsEconomy
  context: AutomationPlannerDecisionContext<TTile>;
  /** The planner's tile view, for siting a flag (ai-flag-site.ts). */
  tilesByKey: ReadonlyMap<string, TTile>;
  strategic: AutomationStrategicSnapshot;
  canAttack: boolean;
  canExpand: boolean;
  devSlotAvailable: boolean;
  preferredEnemyAttack: FrontierAnalysis["attack"] | undefined;
  /** Rivals near/holding a season win (ai-victory-focus.ts); undefined = nobody. */
  victoryFocusTargets?: VictoryFocusTargets | undefined;
  economicBuild: ReturnType<typeof chooseBestEconomicBuild> | undefined;
  /** First Weapons Factory of a missing type (build/arms-build-planner.ts); built ahead of a fort. */
  armsBuild?: ArmsBuild | undefined;
  /** Best Fort tier, else a Palisade (build/defence-build-planner.ts). */
  fortBuild: DefenceBuild | undefined;
  /** A stronger or attacking hostile borders this AI House (ai-defence-threat.ts). */
  defenceThreatened?: boolean;
  siegeBatteryBuild: ReturnType<typeof chooseBestSiegeBatteryBuild> | undefined;
  /** Best RELAY_BEACON placement candidate (fixed-borders-via-reach plan). */
  relayBeaconBuild: ReturnType<typeof chooseBestRelayBeaconBuild> | undefined;
  /** False when the next beacon's cost can't be paid (defaults true) — feeds WAIT's reason. */
  relayBeaconAffordable?: boolean;
  /** FOOD-slot relief target: a structure to reversibly disable (SET_CONVERTER_STRUCTURE_ENABLED, never demolish) — a low-value beacon, a stale Palisade to remove (REMOVE_STRUCTURE), or a FOOD-consuming structure as fallback — or, once neither exists (or disabling a beacon can't help — see food-slot-relief.ts), a beacon or town to abandon (UNCAPTURE_TILE). See food-slot-relief.ts. */
  foodSlotReliefTarget: FoodSlotReliefPlan | undefined;
  /** FOOD slots are fully exhausted (supply <= 0 relative to demand). */
  foodSlotsExhausted: boolean;
  /** A "manual"-disabled RELAY_BEACON worth re-enabling now that FOOD has headroom — see chooseManuallyDisabledBeaconToReenable in food-slot-relief.ts. Only ever set when foodSlotsExhausted is false. */
  foodSlotReenableTarget: FoodSlotReenableTarget | undefined;
  attackStalemateTargetTileKeys: ReadonlySet<string> | undefined;
  /** False when no own muster flag in range could fund this attack (ai-attack-muster-funding.ts). Absent = treat as funded. */
  attackMusterFunded?: ((selection: NonNullable<FrontierAnalysis["attack"]>) => boolean) | undefined;
  expansionObjective: { x: number; y: number; kind: "neutral_value" | "enemy" } | undefined;
  points: number;
  manpower: number;
  decisionCooldowns: DecisionCooldownMap | undefined;
  /** True on the boosted portion of this player's beacon build cadence — see ai-beacon-cadence.ts. */
  beaconBoostActive: boolean;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

const targetStalemated = <TTile extends AutomationPlannerTile>(
  sel: FrontierAnalysis["attack"] | undefined,
  state: UtilityDispatchState<TTile>
): boolean =>
  Boolean(sel && state.attackStalemateTargetTileKeys?.has(`${sel.target.x},${sel.target.y}`));

/** Not given up on, and not a fight the House would most likely lose (ai-attack-odds-planner.ts). */
const worthFighting = <TTile extends AutomationPlannerTile>(
  sel: FrontierAnalysis["attack"] | undefined,
  state: UtilityDispatchState<TTile>
): boolean => !targetStalemated(sel, state) && sel?.poorOdds !== true;

/** An attack the planner may actually emit: selected, not stalemated, and fundable from a muster flag. */
const attackActionable = <TTile extends AutomationPlannerTile>(
  sel: FrontierAnalysis["attack"] | undefined,
  state: UtilityDispatchState<TTile>
): sel is NonNullable<FrontierAnalysis["attack"]> =>
  sel !== undefined && !targetStalemated(sel, state) && (state.attackMusterFunded?.(sel) ?? true);

/**
 * The Insurgent attack the planner picked, when no own muster flag in range can
 * pay for it and none is in range at all (one that is still filling will fund
 * it, so a second flag beside it would only split the manpower). Insurgent attacks are muster-funded like any other
 * (runtime-frontier-command.ts), but MUSTER used to plant flags only against a
 * rival House, so a House bordering only Insurgents never had a flag and never
 * fought back (staging ai-12 House Tinmarch, 2026-12-05: 737 manpower, every
 * Insurgent attack `attackUnfunded`, MUSTER vetoed `no_weak_enemy_border`).
 * It never takes the last free flag slot, so a rival House that turns up
 * later can still be met with a flag of its own.
 */
const unfundedInsurgentAttack = <TTile extends AutomationPlannerTile>(
  state: UtilityDispatchState<TTile>
): FrontierAnalysis["attack"] | undefined => {
  const sel = state.context.frontierAnalysis.barbarianAttack;
  if (sel === undefined || targetStalemated(sel, state) || state.attackMusterFunded?.(sel) !== false) return undefined;
  if ((state.strategic.musterTileKeys?.size ?? 0) >= MUSTER_MAX_TILES - 1) return undefined;
  return ownFlagInMusterRange(sel.from, state.strategic.musterTileKeys) ? undefined : sel;
};

/** A flag of this House already fights from here: on the launch tile, or with regiments on (flags stand behind the border) a few steps from it. */
const launchTileFlagged = <TTile extends AutomationPlannerTile>(from: FlagSiteTile, state: UtilityDispatchState<TTile>): boolean => {
  const flagKeys = state.strategic.musterTileKeys;
  if (flagKeys?.has(tileKeyOf(from.x, from.y))) return true;
  return regimentsEnabled() && aiFlagServesFront({ playerId: state.context.playerId, from, tiles: state.tilesByKey, flagKeys });
};

/** The EXPAND executeClass sends, in the waterfall's priority order (shared with expandSurcharge so the score prices that exact claim). */
const chosenExpandSelection = (
  fa: FrontierAnalysis,
  strategic: AutomationStrategicSnapshot,
  canExpand: boolean
): FrontierAnalysis["expand"] | undefined =>
  canExpand
    ? fa.economicExpand ?? fa.directedExpand ?? (strategic.townSupportExpandAvailable ? fa.townSupportExpand : undefined) ?? fa.expand ?? fa.scaffoldExpand ?? fa.scoutExpand
    : undefined;

// ── Input builder ─────────────────────────────────────────────────────────────

export const buildDecisionInputs = <TTile extends AutomationPlannerTile>(
  state: UtilityDispatchState<TTile>
): DecisionInputs => {
  const { context, strategic, canAttack, canExpand } = state;
  const fa = context.frontierAnalysis;

  // Fold stalemate into the scoring canAttack so ATTACK can use 5
  // considerations instead of 6 (keeping compensation parity with EXPAND).
  const scoringCanAttack = canAttack && !targetStalemated(state.preferredEnemyAttack, state);

  return {
    points: state.points,
    manpower: state.manpower,
    canAttack: scoringCanAttack,
    canExpand,
    frontierNeutralCount: fa.frontierNeutralTargetCount,
    frontierEnemyCount: fa.frontierEnemyTargetCount,
    frontierOpportunityEconomic: fa.frontierOpportunityEconomic,
    expansionOpportunityCount:
      fa.frontierNeutralTargetCount +
      fa.frontierOpportunityEconomic +
      fa.frontierOpportunityTownSupport +
      fa.frontierOpportunityScout +
      fa.frontierOpportunityScaffold,
    hasWeakEnemyBorder:
      fa.frontierEnemyPlayerTargetCount > 0 && worthFighting(fa.enemyAttack, state),
    enemyAttackPoorOdds: fa.enemyAttack?.poorOdds === true,
    hasBarbTarget:
      fa.frontierBarbarianTargetCount > 0 && !targetStalemated(fa.barbarianAttack, state),
    insurgentMusterNeeded: unfundedInsurgentAttack(state) !== undefined,
    hasActionableNonWasteExpand:
      fa.frontierOpportunityEconomic > 0 ||
      fa.frontierOpportunityTownSupport > 0 ||
      fa.frontierOpportunityScaffold > 0,
    hasExpansionObjective: state.expansionObjective !== undefined,
    hasOnlyScoutExpand:
      fa.frontierOpportunityScout > 0 &&
      !(fa.frontierOpportunityEconomic > 0 ||
        fa.frontierOpportunityTownSupport > 0 ||
        fa.frontierOpportunityScaffold > 0),
    hasAnyExpandCandidate:
      fa.economicExpand !== undefined ||
      fa.directedExpand !== undefined ||
      fa.townSupportExpand !== undefined ||
      fa.expand !== undefined ||
      fa.scaffoldExpand !== undefined ||
      fa.scoutExpand !== undefined,
    expandSurcharge: Math.max(0, (chosenExpandSelection(fa, strategic, canExpand)?.expandManpowerCost ?? EXPAND_MANPOWER_COST) - EXPAND_MANPOWER_COST),
    hasAnyAttackCandidate:
      attackActionable(state.preferredEnemyAttack, state) || attackActionable(fa.barbarianAttack, state),
    devSlotAvailable: state.devSlotAvailable,
    attackReady: strategic.attackReady,
    musterReady: strategic.musterReady,
    frontPosture: strategic.frontPosture,
    pressureAttackScore: strategic.pressureAttackScore,
    pressureThreatensCore: strategic.pressureThreatensCore,
    underThreat: strategic.underThreat,
    defenceThreatened: state.defenceThreatened === true,
    needsEconomy: context.needsEconomy,
    needsFood: context.needsFood,
    // Only when the chosen build is a coin build: the build focus reads last
    // tick's path and world progress, so this tick's path alone can disagree.
    pursuingEconomicVictory: strategic.primaryVictoryPath === "ECONOMIC_HEGEMONY" && COIN_CHAIN_TYPES.has(state.economicBuild?.structureType ?? ""),
    hasEconomicBuild: Boolean(state.economicBuild),
    hasFortBuild: Boolean(state.armsBuild ?? state.fortBuild),
    hasSiegeBattery: Boolean(state.siegeBatteryBuild),
    hasRelayBeaconBuild: Boolean(state.relayBeaconBuild),
    relayBeaconSiteValue: state.relayBeaconBuild?.siteValue ?? 0,
    beaconBoostActive: state.beaconBoostActive,
    // A stale Palisade also goes at one free slot, when a switched-off building needs a second (food-slot-relief.ts).
    foodSlotsExhausted: state.foodSlotsExhausted || state.foodSlotReliefTarget?.kind === "remove_palisade",
    hasFoodSlotReliefCandidate: Boolean(state.foodSlotReliefTarget),
    hasFoodSlotReenableCandidate: Boolean(state.foodSlotReenableTarget),
    // Preplan handles tech selection; CHOOSE_TECH always scores 0 in the main planner.
    techAffordable: false,
    momentumTicks: {},
    cooldown: state.decisionCooldowns ?? {},
    stalemated: targetStalemated(state.preferredEnemyAttack, state),
    // preferredEnemyAttack is fa.enemyAttack whenever an enemy player borders
    // (MUSTER's target too); otherwise it can only be a barbarian (weight 0).
    victoryFocusWeight: victoryFocusWeightOf(state.preferredEnemyAttack?.target.ownerId, state.victoryFocusTargets)
  };
};

// ── Class executor ────────────────────────────────────────────────────────────

const executeClass = <TTile extends AutomationPlannerTile>(
  cls: DecisionClass,
  state: UtilityDispatchState<TTile>
): AutomationPlannerResult | undefined => {
  const { context, strategic, canAttack, canExpand } = state;
  const fa = context.frontierAnalysis;

  switch (cls) {
    case "EXPAND": {
      const selection = chosenExpandSelection(fa, strategic, canExpand);
      return selection ? buildPlannerFrontierCommand(context, selection, "EXPAND") : undefined;
    }

    case "ATTACK": {
      // Defer to MUSTER only when it can actually engage an enemy-*player*
      // border (mirrors scoreAttack). A barbarian-only front must NOT defer —
      // otherwise ATTACK scores highest but produces no command and the planner
      // falls through to WAIT (the ATTACK↔MUSTER execution-path deadlock).
      // MUSTER's barbarian role is only to plant the flag an unfunded attack
      // needs; once that flag is in range the attack is funded and runs here.
      const musterWillHandle =
        strategic.musterReady &&
        fa.frontierEnemyPlayerTargetCount > 0 &&
        worthFighting(fa.enemyAttack, state);
      const canDirectAttack = canAttack && strategic.attackReady && !musterWillHandle;
      if (attackActionable(state.preferredEnemyAttack, state) && canDirectAttack) {
        return buildPlannerFrontierCommand(context, state.preferredEnemyAttack, "ATTACK");
      }
      if (attackActionable(fa.barbarianAttack, state) && canDirectAttack) {
        return buildPlannerFrontierCommand(context, fa.barbarianAttack, "ATTACK");
      }
      return undefined;
    }

    case "MUSTER": {
      // A rival House's border first (ADVANCE: the flag fights it itself);
      // otherwise a HOLD flag that funds the Insurgent attack ATTACK then
      // makes. HOLD, so the flag never auto-fires on a rival House the
      // planner did not choose to fight.
      const enemyFront = fa.enemyAttack && fa.frontierEnemyPlayerTargetCount > 0 && worthFighting(fa.enemyAttack, state) ? fa.enemyAttack : undefined;
      const enemyFrontFlagged = enemyFront !== undefined && launchTileFlagged(enemyFront.from, state);
      const insurgent = enemyFront === undefined || enemyFrontFlagged ? unfundedInsurgentAttack(state) : undefined;
      const target = insurgent ?? enemyFront;
      if (target && strategic.musterReady) {
        // Skip re-issuing at a tile that already has this player's active
        // flag — handleSetMusterCommand treats a same-tile re-issue as a
        // harmless no-op re-affirmation (not a new flag, doesn't free/consume
        // a cap slot), but since the utility scorer re-picks MUSTER every
        // tick the front stays hot, it was submitting a fresh SET_MUSTER
        // roughly every 19s indefinitely — 5000+ permanently-QUEUED SET_MUSTER
        // commands found in production (see runtime-structure-lifecycle-command-handlers.ts
        // for the separate fix to the QUEUED-forever bug this caused). The
        // existing flag keeps accumulating/auto-firing on its own either way,
        // so skipping the reissue changes nothing about combat behavior.
        if (target === insurgent ? strategic.musterTileKeys?.has(tileKeyOf(target.from.x, target.from.y)) : enemyFrontFlagged) return undefined;
        const mode = target === insurgent ? "HOLD" : "ADVANCE";
        if (!regimentsEnabled()) return buildPlannerCommand(context, "SET_MUSTER", { x: target.from.x, y: target.from.y, mode });
        const { x, y, site } = chooseAiFlagSite({ playerId: context.playerId, from: target.from, tiles: state.tilesByKey, flagKeys: strategic.musterTileKeys });
        const result = buildPlannerCommand(context, "SET_MUSTER", { x, y, mode });
        return { ...result, diagnostic: { ...result.diagnostic, flagSite: site } };
      }
      return undefined;
    }

    case "BUILD_DEFENSE":
      // Arms first: without its own factories every garrison and attack fights an armed rival at half strength.
      if (state.armsBuild && (fa.frontierEnemyTargetCount > 0 || state.defenceThreatened)) {
        return buildPlannerCommand(context, "BUILD_ECONOMIC_STRUCTURE", { ...state.armsBuild });
      }
      if (state.fortBuild && (fa.frontierEnemyTargetCount > 0 || state.defenceThreatened)) {
        // BUILD_FORT only builds Fort tiers; a Palisade goes as a structure build.
        if (state.fortBuild.variant === "PALISADE") {
          return buildPlannerCommand(context, "BUILD_ECONOMIC_STRUCTURE", { x: state.fortBuild.x, y: state.fortBuild.y, structureType: "PALISADE" });
        }
        return buildPlannerCommand(context, "BUILD_FORT", {
          x: state.fortBuild.x,
          y: state.fortBuild.y
        });
      }
      if (state.siegeBatteryBuild && (state.preferredEnemyAttack || fa.enemyAttack)) {
        return buildPlannerCommand(context, "BUILD_SIEGE_BATTERY", {
          x: state.siegeBatteryBuild.x,
          y: state.siegeBatteryBuild.y
        });
      }
      return undefined;

    case "BUILD_ECONOMY":
      if (state.economicBuild) {
        return buildPlannerCommand(context, "BUILD_ECONOMIC_STRUCTURE", {
          x: state.economicBuild.tile.x,
          y: state.economicBuild.tile.y,
          structureType: state.economicBuild.structureType,
          // A refinery names its deposit field (refinery-build-planner.ts).
          ...(state.economicBuild.field ? { fieldX: state.economicBuild.field.x, fieldY: state.economicBuild.field.y } : {})
        });
      }
      return undefined;

    case "BUILD_BEACON": {
      // Reach infrastructure, not economy — see decisions.ts's
      // scoreBuildBeacon doc comment for why this is its own class rather
      // than a BUILD_ECONOMY sub-case.
      if (!state.relayBeaconBuild) return undefined;
      const beaconSite = state.relayBeaconBuild.tile;
      // A FRONTIER site must be SETTLED before RELAY_BEACON_SPEC's
      // tileIsSettled placement check will accept it. Emit the SETTLE now;
      // the planner re-runs every tick, so once the settlement lands this
      // same branch re-selects the (now SETTLED) tile and emits the build.
      // No multi-command sequencing machinery needed — re-planning is the
      // sequencer, and each step is independently valid and idempotent.
      if (state.relayBeaconBuild.needsSettle) {
        return buildPlannerCommand(context, "SETTLE", { x: beaconSite.x, y: beaconSite.y });
      }
      return buildPlannerCommand(context, "BUILD_ECONOMIC_STRUCTURE", {
        x: beaconSite.x,
        y: beaconSite.y,
        structureType: "RELAY_BEACON"
      });
    }

    case "FREE_FOOD_SLOT": {
      // Dispatch branches for food-slot-relief.ts's tiers — see that
      // file. "disable" (tiers 1-2) always disables, never demolishes: it
      // frees the FOOD slot just as completely as REMOVE_STRUCTURE would,
      // but is reversible, so there's no upside to demolition. "abandon_town"
      // (tier 3) uses UNCAPTURE_TILE —
      // once there's nothing left to usefully disable, releasing the
      // territory is the only lever left. A reenable target only ever
      // appears when there's no relief target (foodSlotsExhausted is false
      // in that case) — see foodSlotReliefFromPlannerInput.
      const target = state.foodSlotReliefTarget;
      if (target) {
        if (target.kind === "abandon_town") {
          return buildPlannerCommand(context, "UNCAPTURE_TILE", { x: target.x, y: target.y });
        }
        // A stale Palisade can't be switched off, only taken down (build/palisade-removal.ts).
        if (target.kind === "remove_palisade") return buildPlannerCommand(context, "REMOVE_STRUCTURE", { x: target.x, y: target.y });
        return buildPlannerCommand(context, "SET_CONVERTER_STRUCTURE_ENABLED", {
          x: target.x,
          y: target.y,
          enabled: false
        });
      }
      const reenableTarget = state.foodSlotReenableTarget;
      if (!reenableTarget) return undefined;
      return buildPlannerCommand(context, "SET_CONVERTER_STRUCTURE_ENABLED", {
        x: reenableTarget.x,
        y: reenableTarget.y,
        enabled: true
      });
    }

    case "CHOOSE_TECH":
      return undefined; // handled by preplan

    case "WAIT":
      return { diagnostic: { ...context.diagnostic, noCommandReason: "wait_and_recover" } };
  }
};

// ── Public entry point ────────────────────────────────────────────────────────

/**
 * Scores all decision classes via the utility policy, then executes them in
 * descending score order until one produces a command.  WAIT always produces
 * a command (wait_and_recover diagnostic), so this function always returns.
 */
export const runUtilityPolicy = <TTile extends AutomationPlannerTile>(
  state: UtilityDispatchState<TTile>
): AutomationPlannerResult => {
  const inputs = buildDecisionInputs(state);
  const policy = evaluateUtilityPolicy(inputs);

  const sorted = (Object.entries(policy.scores) as Array<[DecisionClass, number]>)
    .filter(([, s]) => s > 0)
    .sort(([, a], [, b]) => b - a);

  // Attach the full score map to the diagnostic so the AI decision diagnostics
  // endpoint can show why every class scored 0. The diagnostic (not this Map)
  // is what crosses the AI-worker → sim-worker boundary, so recording must
  // happen sim-side from the diagnostic — see recordAiDecisionDiagnosticFromPlanner.
  const utilityBase = {
    utilityRunnerUp: policy.runnerUp,
    utilityRunnerUpScore: policy.runnerUpScore,
    utilityScores: policy.scores,
    utilityGates: {
      attackReady: state.strategic.attackReady,
      musterReady: state.strategic.musterReady,
      frontPosture: state.strategic.frontPosture,
      hasBarbTarget: inputs.hasBarbTarget,
      hasWeakEnemyBorder: inputs.hasWeakEnemyBorder,
      stalemated: inputs.stalemated,
      pressureAttackScore: inputs.pressureAttackScore,
      hasAnyAttackCandidate: inputs.hasAnyAttackCandidate,
      hasBarbarianAttackSelection: state.context.frontierAnalysis.barbarianAttack !== undefined,
      attackOnCooldown: Boolean(inputs.cooldown.ATTACK),
      insurgentMusterNeeded: inputs.insurgentMusterNeeded,
      expandSurcharge: inputs.expandSurcharge ?? 0,
      attackUnfunded: [state.preferredEnemyAttack, state.context.frontierAnalysis.barbarianAttack]
        .some(sel => sel !== undefined && !targetStalemated(sel, state) && state.attackMusterFunded?.(sel) === false)
    },
    ...(policy.vetoedClasses.length > 0 ? { utilityVetoedClasses: policy.vetoedClasses } : {})
  };
  const waitContext: WaitContext = {
    relayBeaconAffordable: state.relayBeaconAffordable ?? true,
    frontierNonHostileTargetCount: state.context.frontierAnalysis.frontierNonHostileTargetCount ?? 0
  };

  for (const [cls] of sorted) {
    const result = executeClass(cls, state);
    if (result) {
      // When WAIT wins, name the blocker (wait-reasons.ts) instead of the
      // generic wait_and_recover; a full dev slot still reads as
      // development_process_limit, as the legacy tests expect.
      const waitReason = cls === "WAIT" && result.diagnostic.noCommandReason === "wait_and_recover"
        ? primaryWaitReason(inputs, waitContext)
        : undefined;
      const noCommandReason = waitReason ?? result.diagnostic.noCommandReason;
      const vetoReasons = cls === "WAIT" && policy.vetoedClasses.length > 0
        ? { utilityVetoReasons: vetoReasonsFor(inputs, waitContext, policy.vetoedClasses) }
        : {};

      return {
        ...result,
        diagnostic: {
          ...result.diagnostic,
          ...(noCommandReason !== undefined ? { noCommandReason } : {}),
          utilityWinner: cls,
          utilityWinnerScore: policy.scores[cls],
          ...utilityBase,
          ...vetoReasons
        }
      };
    }
  }

  // Unreachable in practice: WAIT always fires. Safety fallback.
  return {
    diagnostic: {
      ...state.context.diagnostic,
      noCommandReason: "wait_and_recover",
      utilityWinner: "WAIT" as const,
      utilityWinnerScore: policy.scores["WAIT"],
      ...utilityBase
    }
  };
};
