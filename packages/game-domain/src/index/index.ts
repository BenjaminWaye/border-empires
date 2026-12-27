// Re-export domain modules promoted into game-domain.
export * from "../frontier-combat-multipliers.js";
export * from "../server-game-constants/server-game-constants.js";
export * from "../server-game-constants/ability-defs.js";
export * from "../ability-gating/ability-gating.js";
export * from "../server-shared-types.js";
export * from "../activity-dashboard-types.js";
export * from "../world-pulse-types.js";
export * from "../away-land-types.js";
export * from "../personal-activity-timeline-types.js";
export * from "../server-worldgen-clusters.js";
export type { ProspectSignature, TownTerrainProfileId } from "@border-empires/shared";
export * from "../server-worldgen-docks/server-worldgen-docks.js";
export * from "../server-worldgen-fair-spawn-sites.js";
export * from "../starter-site-quality.js";
export * from "../server-worldgen-island-connectivity.js";
export * from "../server-worldgen-natural-wonders.js";
export * from "../server-worldgen-terrain.js";
export * from "../server-worldgen-strategic-reach.js";
export * from "../server-worldgen-towns.js";
export * from "../server-worldgen-waystations.js";
export * from "../structure-modifier-catalog/structure-modifier-catalog.js";
export * from "../town-names.js";
export * from "../victory-pressure-utils.js";
export * from "../economic-hegemony-share/economic-hegemony-share.js";
export * from "../victory-resource-tally.js";
export * from "../leaderboard-score/leaderboard-score.js";

import type { PlayerVisitState } from "../away-land-types.js";
import {
  ATTACK_MANPOWER_COST,
  ATTACK_MANPOWER_MIN,
  COMBAT_LOCK_MS,
  COMBAT_LOCK_ORIGIN_UNDER_ATTACK_MESSAGE,
  COMBAT_LOCK_TARGET_MESSAGE,
  defendingFortVariant,
  EXPAND_MANPOWER_COST,
  isFortDefending,
  FRONTIER_CLAIM_MS,
  MUSTER_ATTACK_COST,
  type ProspectSignature,
  type AutoSettlePrefs,
  type ChosenTrickleResource,
  type IslandNameClaim,
  type MusterState,
  type Tile,
  type WaystationTileState
} from "@border-empires/shared";
import type { DomainAfcState } from "../domain-afc-state.js";
import type { DomainEconomicStructureState, DomainFortState, DomainObservatoryState, DomainSiegeBatteryState } from "../domain-tile-structure-states.js";

export const fortAttackManpowerMultiplier = (tile: Pick<DomainTileState, "fort">): number => {
  if (!isFortDefending(tile.fort)) return 1;
  const variant = defendingFortVariant(tile.fort);
  if (variant === "THUNDER_BASTION") return 20;
  if (variant === "TITANIUM_BASTION") return 10;
  if (variant === "PALISADE") return 1.5;
  return 5;
};

export type FrontierCommandType = "ATTACK" | "EXPAND";
export type DomainStrategicResourceKey = "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE";

export type PlayerKnockOut = { at: number; fellToPlayerId?: string; withdrawn?: true };

export type DomainPlayer = PlayerVisitState & {
  id: string;
  isAi: boolean;
  name?: string;
  points: number;
  manpower: number;
  manpowerUpdatedAt?: number;
  // Regen accrued in the current refill window, paid out at the next refill
  // boundary (apps/simulation/src/runtime-manpower.ts accrueManpower).
  manpowerBanked?: number;
  manpowerCapSnapshot?: number;
  // Set once the one-time landing manpower reserve has been granted
  // (packages/shared/src/landing-manpower-reserve.ts), so it is never granted twice.
  landingReserveGranted?: boolean;
  wonderVisionRadiusBonus?: number;
  wonderDockGoldMultiplier?: number;
  wonderDockAttackMultiplier?: number;
  wonderMusterRateMultiplier?: number;
  wonderMusterExtraFlag?: number;
  wonderFortDefenseBonus?: number;
  wonderTechGoldDiscount?: number;
  relicDevelopmentBonus?: number;
  wonderLastFreeRushBuyAt?: number;
  /** The House this player holds Reveal Empire on: all its land is in their sight until they cancel. */
  revealedEmpireId?: string;
  // Galactic meta-layer v0 (docs/galactic-campaign-design.md §5, §12): a
  // simplified stand-in for the full Wonder system, which needs a persistent
  // Production economy, supersession, and Influence/Senate that don't exist
  // yet. These two are NOT in-season map Wonders (the wonder* fields above,
  // e.g. wonderVisionRadiusBonus for CARTOGRAPHERS_LENS) — they are one-time,
  // claimed-once starting bonuses granted to the most recent season's Planet
  // winner (§3) for their *next* season, consumed at their first spawn (see
  // pendingGalacticWonderBonus in apps/simulation/src/runtime/runtime.ts).
  galacticWonderManpowerRegenBonusPerMinute?: number;
  galacticWonderVisionRadiusBonus?: number;
  techIds: Set<string>;
  domainIds?: Set<string>;
  afcUpgradeRuleset?: "afc-v1";
  afcCoreTownKeys?: string[];
  afcScarcityFoodSlots?: number;
  afcRecovery?: import("@border-empires/shared").AfcRecoveryState;
  afcCampaign?: import("@border-empires/shared").AfcCampaignState;
  mods?: {
    attack: number;
    defense: number;
    income: number;
    vision: number;
  };
  techRootId?: string;
  tileColor?: string;
  allies: Set<string>;
  // Active truce partners, synced from the gateway (see SYNC_TRUCE in
  // sim-protocol). Blocks combat/observatory actions like allies do, but
  // grants no shared vision. Optional so existing DomainPlayer/RuntimePlayer
  // fixtures across tests don't all need updating.
  truces?: Set<string>;
  // When each truce ends (partner id -> ms), when the gateway sent it. AI
  // planners bank manpower ahead of an expiry (truceExpiringSoon in apps/simulation/src/ai/automation-command-planner-war-reserve.ts).
  truceEndsAt?: Map<string, number>;
  // Allies this player swore fealty to (SYNC_ALLIANCE liegePlayerId). Every bond has one liege (owner, 2026-11-29); Diplomatic Dominance goes to a realm's top liege.
  lieges?: Set<string>;
  strategicResources?: Partial<Record<DomainStrategicResourceKey, number>>;
  strategicProductionPerMinute?: Partial<Record<DomainStrategicResourceKey, number>>;
  // Persistent sub-choice for domains that ask the player to pick a resource
  // (Clockwork Stipend). Locked on pick; null/undefined means no choice yet.
  // Narrowed to the trickle subset (TITANIUM / UMBRITE / CRYSTAL) — FOOD is
  // intentionally excluded because no trickle domain offers them.
  chosenTrickleResource?: ChosenTrickleResource | undefined;
  // Garrisons (SETTLE) this player has ever started; the first
  // INSTANT_GARRISON_COUNT are instant (shared garrison-duration.ts).
  // Persisted with the player and never reset on respawn; missing = 0.
  lifetimeGarrisons?: number;
  // Achievement counters and earned times for this contest (shared achievements.ts).
  // Persisted with the player; missing = nothing counted yet.
  achievements?: PlayerAchievementState;
  // Times this House landed again after being knocked out (lost its last land)
  // in the current season; a voluntary Withdraw and redeploy is not counted.
  // Persisted with the player; decides the season awards (shared season-awards.ts).
  redeploys?: number;
  // The knock-out this House has not landed again from: when, and who took the most of its land. Set when its last
  // land falls, cleared by the next landing. Persisted, so "Your empire fell" can still say who and when after a restart.
  knockOut?: PlayerKnockOut;
  // Islands this player renamed (shared island-names.ts). Persisted with the
  // player; the sim drops a claim when its fade runs out or a rival renames.
  islandNames?: IslandNameClaim[];
  // House Charges dealt at landing (shared house-charges.ts); persisted with the player.
  houseCharges?: import("@border-empires/shared").HouseChargesState;
  /** When each scout drone charge still refilling was spent (apps/simulation scout-drone-charge-ledger.ts). */
  scoutChargeSpends?: number[];
  /** The last scout drone landing report, until the player has seen it on some device (SCOUT_REPORT_SEEN); scout-drone-held-report.ts. */
  scoutLastReport?: import("@border-empires/shared").ScoutHeldReport;
  /** Rival Houses this House's drones have charted; each pays the Court's survey bounty once (scout-drone-survey-bounty.ts). */
  chartedHouseIds?: string[];
  seenByHouseIds?: string[]; // Houses that have seen this player's land (apps/simulation house-sightings.ts)
  /** Spend times (Unix ms) of the scout drone in the air now; a restart docks it, so boot refunds the ones still spent (scout-drone-charge-ledger.ts). */
  scoutFlightSpends?: number[];
  // Pooled resource-slot supply bump granted by activated Waystations (see
  // WAYSTATION_RESOURCE_SLOT_BONUS / runtime-waystation-activation.ts) --
  // one flat +1-per-resource entry per activation, merged into
  // domainGrantedResourceSlots' output at each resourceSlotSupplyForPlayer
  // call site rather than tied to any tile.
  waystationResourceSlotBonus?: Partial<Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>>;
  // How far above the manpower cap this player may currently sit, granted by
  // a Waystation's MANPOWER reward (see runtime-manpower-ceiling.ts). Shrinks
  // as the player spends back down; only waystation manpower may overflow.
  waystationManpowerOverflow?: number;
  // A durable, append-only "what
  // happened while I was away" feed — distinct from PLAYER_MESSAGE, which is
  // an ephemeral live toast a player only sees if they're online at the
  // moment it fires. Bounded to PLAYER_EVENT_LOG_MAX_ENTRIES (oldest entries
  // drop off), most-recent-last here; client renders most-recent-first.
  eventLog?: PlayerEventLogEntry[];
  // Per-category opt-in for server-side auto-settle (spends manpower without a
  // click) -- see @border-empires/shared's auto-settle-prefs.ts. Required, so
  // a construction site that forgets it is a compile error, not "all on".
  autoSettle: AutoSettlePrefs;
};

export type { PlayerEventLogEntryType, PlayerEventLogWaystationFields, PlayerEventLogEntry, PlayerAchievementState } from "./player-event-log.js";
export { PLAYER_EVENT_LOG_MAX_ENTRIES, appendPlayerEventLogEntry } from "./player-event-log.js";
export { appendOccupationSurveyReports } from "./occupation-survey.js";
import type { PlayerEventLogEntry, PlayerAchievementState } from "./player-event-log.js";

export type DomainTileView = Pick<Tile, "x" | "y" | "terrain" | "ownerId" | "ownershipState">;

export type DomainTileState = {
  x: number;
  y: number;
  terrain: Tile["terrain"];
  landBiome?: Tile["landBiome"];
  resource?: Tile["resource"] | undefined;
  prospectSignature?: ProspectSignature | undefined;
  dockId?: string | undefined;
  waystation?: WaystationTileState | undefined;
  ownerId?: string | undefined;
  ownershipState?: Tile["ownershipState"] | undefined;
  frontierDecayAt?: number | undefined;
  frontierDecayKind?: Tile["frontierDecayKind"] | undefined;
  // Set on a tile the moment it reverts to neutral (out-of-reach decay or
  // encirclement cut-off): the deadline at which runtime-frontier-auto-heal.ts
  // re-checks whether it's still neutral and still inside some owner's
  // persistent reach border, and if so re-grants it FRONTIER for free. See
  // FRONTIER_AUTO_HEAL_MS.
  healAt?: number | undefined;
  breachShockUntil?: number | undefined;
  // Post-capture hold window end (shared capture-hold.ts): a freshly captured
  // FRONTIER tile defends until then instead of being a free retake.
  captureHoldUntil?: number | undefined;
  warScarLevel?: number | undefined;
  warScarUntil?: number | undefined;
  razedWreckUntil?: number | undefined;
  razedWreck?: string | undefined;
  // Planetary Defense camp this barbarian tile belongs to: the camp's own tile
  // key (docs/planetary-defense-camps-plan.md). Only set on barbarian-owned tiles.
  campId?: string | undefined;
  town?:
    | (Pick<NonNullable<Tile["town"]>, "type" | "populationTier"> &
        Partial<
          Pick<
            NonNullable<Tile["town"]>,
            | "name"
            | "baseGoldPerMinute"
            | "supportCurrent"
            | "supportMax"
            | "goldPerMinute"
            | "isFed"
            | "population"
            | "maxPopulation"
            | "populationGrowthPerMinute"
            | "connectedTownCount"
            | "connectedTownBonus"
            | "connectedTownNames"
            | "tradeNexusTownNames"
            | "firstThreeTownGoldMult"
            | "firstThreeTownPopGrowthMult"
            | "connectedTitaniumWeaponsFactoryCount"
            | "connectedUmbriteWeaponsFactoryCount"
            | "manpowerCurrent"
            | "manpowerCap"
            | "hasManufactory"
            | "manufactoryActive"
            | "manufactoryCount"
            | "hasIncubationEngine"
            | "incubationEngineActive"
            | "foodUpkeepPerMinute"
            | "foodSlotDemand"
            | "captureShockUntil"
            | "populationBeforeCapture"
            | "forcedAncillarificationCooldownUntil"
            | "colonialIncubationGrantedTo"
            | "incubationBurstGrantedTo"
            | "growthEndedByWorldbreaker"
            | "nearbyWarPausedUntil"
            | "nearbyWarLastAt"
            | "growthModifiers"
            | "censusHallAppliedBonus"
            | "terrainProfile"
            | "coastal"
            | "focus"
            | "pendingFocus"
            | "pendingFocusAt"
            | "focusLockedUntil"
          >
        >)
    | undefined;
  fort?: DomainFortState | undefined;
  observatory?: DomainObservatoryState | undefined;
  siegeBattery?: DomainSiegeBatteryState | undefined;
  // Automated Fabrication Complex (Phase 6, docs/manifest-tree-mapping-plan.md).
  afc?: DomainAfcState | undefined;
  economicStructure?: DomainEconomicStructureState | undefined;
  sabotage?:
    | {
        ownerId: string;
        endsAt: number;
        outputMultiplier: number;
        // Siphon-mode stamps point back at the caster's tower (shared siphon-mode.ts); legacy timed stamps omit it.
        observatoryTileKey?: string | undefined;
      }
    | undefined;
  muster?: MusterState | undefined;
  naturalWonder?: import("@border-empires/shared").NaturalWonderState | undefined;
};

export type ValidateFrontierCommandInput = {
  now: number;
  actor: DomainPlayer;
  actionType: FrontierCommandType;
  from: DomainTileState;
  to: DomainTileState;
  originLockedUntil?: number | undefined;
  originLockOwnerId?: string | undefined;
  targetLockedUntil?: number | undefined;
  targetLockOwnerId?: string | undefined;
  actionGoldCost: number;
  isAdjacent: boolean;
  isDockCrossing: boolean;
  isBridgeCrossing: boolean;
  crossingBlockedByAetherWall: boolean;
  defenderIsAlliedOrTruced: boolean;
  /**
   * True when `from` is a dock/bridge-crossing origin, or a land tile
   * grid-adjacent to an allied dock, owned by an ally (or truce partner)
   * rather than the actor themselves, and the caller has already verified
   * the actor controls another dock in the same connected dock network.
   * Lets allies share dock-network access — including launching onto land
   * next to their dock, not just the dock tile itself — without granting a
   * general "act from ally territory" carve-out. This only ever widens the
   * ownership check below, never the adjacency/crossing checks: `isAdjacent`
   * or `isDockCrossing` still has to be independently true.
   */
  originIsAlliedDockCrossing?: boolean;
  /**
   * True when `from` is an ally's land tile carrying the actor's own muster
   * flag (the caller has checked the alliance). Fighting from the edge of an
   * ally's territory is the point of raising a flag there (owner decision
   * 2026-12-08). It widens the ownership check for plain adjacency only:
   * never for a dock or bridge crossing from the ally's tile.
   */
  originIsAlliedMusterFlag?: boolean;
  expandClaimDurationMs?: number | undefined;
  /** EXPAND's manpower price for this actor (scales with frontier held); defaults to EXPAND_MANPOWER_COST. */
  expandManpowerCost?: number | undefined;
  /** Manpower currently mustered on the origin tile — attacks consume this. */
  originMuster?: number | undefined;
  /** Required muster for this attack (defaults to MUSTER_ATTACK_COST). */
  requiredMuster?: number | undefined;
  /**
   * docs/replenishment-update-plan.md D6: the player's chosen commitment for
   * a manual ATTACK, above the `requiredMuster` floor -- raises win odds via
   * `commitOddsMultiplier` in frontier-combat.ts, at the cost of losing that
   * much manpower instead of just the floor on either outcome. Clamped to
   * `requiredMuster` as a lower bound (never lets a client under-commit below
   * what the attack already requires to launch) and otherwise uncapped here;
   * the real ceiling is whatever `originMuster` the flag/tile actually holds,
   * enforced by the existing INSUFFICIENT_MUSTER check below. Ignored for
   * barbarian-origin attacks, which are cooldown-gated instead.
   */
  commitManpower?: number | undefined;
  /**
   * Fixed-border reach (packages/shared/src/reach/reach.ts): whether `to` is
   * inside the actor's reach. No longer gates EXPAND (out-of-reach EXPAND is
   * allowed; that land can't be settled and is lost if cut off from supply)
   * or ATTACK
   * (which deliberately ignores it). Kept on the input/passed by the caller
   * (runtime-frontier-command.ts) for downstream consumers that still care
   * whether the target sits inside the actor's reach.
   */
  isInReach?: boolean | undefined;
};

export type ValidateFrontierCommandResult =
  | {
      ok: true;
      origin: { x: number; y: number };
      target: { x: number; y: number };
      resolvesAt: number;
      manpowerCost: number;
      manpowerMin: number;
    }
  | {
      ok: false;
      code: string;
      message: string;
      cooldownRemainingMs?: number;
    };

const manpowerRequirements = (
  actionType: FrontierCommandType,
  target: DomainTileState,
  expandManpowerCost: number
): { manpowerMin: number; manpowerCost: number } => {
  const attackMultiplier = actionType === "ATTACK" ? fortAttackManpowerMultiplier(target) : 1;
  if (actionType === "EXPAND") {
    // Manpower-economy rewrite:
    // claiming a frontier tile is the cheapest manpower-gated action.
    return { manpowerMin: expandManpowerCost, manpowerCost: expandManpowerCost };
  }
  return {
    manpowerMin: actionType === "ATTACK" ? ATTACK_MANPOWER_MIN * attackMultiplier : 0,
    manpowerCost: actionType === "ATTACK" ? ATTACK_MANPOWER_COST * attackMultiplier : 0
  };
};

export const validateFrontierCommand = (
  input: ValidateFrontierCommandInput
): ValidateFrontierCommandResult => {
  const legacy = manpowerRequirements(input.actionType, input.to, input.expandManpowerCost ?? EXPAND_MANPOWER_COST);
  const musterAttack = input.actionType === "ATTACK";
  const requiredMuster = input.requiredMuster ?? MUSTER_ATTACK_COST;
  const isBarbarianAttack = musterAttack && input.actor.id === "barbarian-1";
  // Under the muster system an attack is paid from the origin tile's muster
  // reservoir (a single, legible number), not from the global pool times the
  // legacy fort multiplier -- including attacks on Planetary Defense tiles,
  // which are ordinary attacks (there are no raids). Barbarian-origin attacks
  // are limited by per-tile cooldown instead of manpower.
  // docs/replenishment-update-plan.md D6: a manual attack may commit more than the floor for
  // better odds. Clamped up to at least requiredMuster so a bogus/low
  // client-supplied value can never under-pay what the attack requires to
  // launch at all; the upper bound is enforced below by the ordinary
  // INSUFFICIENT_MUSTER check against whatever muster is actually available.
  const requestedCommit =
    musterAttack && !isBarbarianAttack && typeof input.commitManpower === "number" && Number.isFinite(input.commitManpower)
      ? Math.max(requiredMuster, input.commitManpower)
      : undefined;
  const effectiveCost = isBarbarianAttack ? 0 : requestedCommit ?? requiredMuster;
  const manpowerMin = musterAttack ? effectiveCost : legacy.manpowerMin;
  const manpowerCost = musterAttack ? effectiveCost : legacy.manpowerCost;
  if (input.actionType === "EXPAND" && input.to.ownerId) {
    return { ok: false, code: "EXPAND_TARGET_OWNED", message: "expand only targets neutral land" };
  }
  // EXPAND is intentionally NOT reach-gated: claiming land outside the
  // actor's fixed-border reach is allowed. That land can't be settled (SETTLE
  // stays reach-gated) and is lost the moment it is cut off from supply
  // (encirclement), which the client draws as supply lines. `isInReach` is
  // still computed and passed by the caller, but EXPAND deliberately ignores
  // it here.
  if (input.actionType === "ATTACK" && (!input.to.ownerId || input.to.ownerId === input.actor.id)) {
    return { ok: false, code: "ATTACK_TARGET_INVALID", message: "target must be enemy-controlled land" };
  }
  if (!input.isAdjacent && !input.isDockCrossing && !input.isBridgeCrossing) {
    return {
      ok: false,
      code: "NOT_ADJACENT",
      message: "target must be adjacent, valid dock crossing, or active aether bridge target"
    };
  }
  if (input.from.ownerId !== input.actor.id && !input.originIsAlliedDockCrossing && !(input.originIsAlliedMusterFlag && input.isAdjacent)) {
    return { ok: false, code: "NOT_OWNER", message: "origin not owned" };
  }
  if (input.to.terrain !== "LAND") {
    return { ok: false, code: "BARRIER", message: "target is barrier" };
  }
  if (typeof input.originLockedUntil === "number" && input.originLockedUntil > input.now) {
    if (input.originLockOwnerId && input.originLockOwnerId !== input.actor.id) {
      return { ok: false, code: "LOCKED", message: COMBAT_LOCK_ORIGIN_UNDER_ATTACK_MESSAGE };
    }
    // Attacking again from your own recently used origin tile is allowed --
    // the attack cooldown gate was removed for feeling buggy/confusing. It
    // may be reintroduced later; see git history for the prior behavior.
  }
  if (typeof input.targetLockedUntil === "number" && input.targetLockedUntil > input.now) {
    if (input.targetLockOwnerId && input.targetLockOwnerId !== input.actor.id) {
      return { ok: false, code: "LOCKED", message: COMBAT_LOCK_TARGET_MESSAGE };
    }
    return { ok: false, code: "LOCKED", message: COMBAT_LOCK_TARGET_MESSAGE };
  }
  if ((input.actionType === "ATTACK" || input.actionType === "EXPAND") && input.actor.points < input.actionGoldCost) {
    return {
      ok: false,
      code: "INSUFFICIENT_GOLD",
      message: input.actionType === "ATTACK" ? "insufficient coin for attack" : "insufficient coin for frontier claim"
    };
  }
  if (musterAttack && !isBarbarianAttack) {
    // Checked against effectiveCost (the floor, or the player's higher
    // requested commitment) rather than the bare floor -- a commitment the
    // flag can't actually fund must fail the same way an unaffordable
    // floor-only attack always has.
    if ((input.originMuster ?? 0) < effectiveCost) {
      return {
        ok: false,
        code: "INSUFFICIENT_MUSTER",
        message: `need ${effectiveCost.toFixed(0)} mustered manpower to launch attack`
      };
    }
  } else if (input.actor.manpower < manpowerMin) {
    return {
      ok: false,
      code: "INSUFFICIENT_MANPOWER",
      message:
        input.actionType === "EXPAND"
          ? `need ${manpowerMin.toFixed(0)} manpower to claim frontier`
          : `need ${manpowerMin.toFixed(0)} manpower to launch attack`
    };
  }
  if (input.defenderIsAlliedOrTruced) {
    return { ok: false, code: "ALLY_TARGET", message: "cannot attack allied or truced tile" };
  }
  if (input.crossingBlockedByAetherWall) {
    return { ok: false, code: "AETHER_WALL_BLOCKED", message: "that border is sealed by an Aether Wall" };
  }
  return {
    ok: true,
    origin: { x: input.from.x, y: input.from.y },
    target: { x: input.to.x, y: input.to.y },
    resolvesAt:
      input.now +
      (input.actionType === "EXPAND"
        ? (input.expandClaimDurationMs ?? FRONTIER_CLAIM_MS)
        : COMBAT_LOCK_MS),
    manpowerCost,
    manpowerMin
  };
};
