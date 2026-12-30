import { cloneAwayLand } from "../welcome-back/away-land.js";
import type { PlayerEventLogEntry } from "@border-empires/game-domain";
import type { AutoSettlePrefs, ChosenTrickleResource, IslandNameClaim } from "@border-empires/shared";
import type { ServerDevQueueEntry, ServerWaypointQueueEntry } from "../player-runtime-summary.js";
import type { TownSettledAtEntry } from "../recovered-town-state/recovered-town-state.js";

/**
 * Snapshotted per-player recovery state. Most fields here are current-value
 * snapshots (not event-sourced) written by runtime-snapshot-sections.ts and
 * read back verbatim by the recovery accumulator in event-recovery.ts.
 * waypointQueue and devQueue follow that exact same pattern -- see
 * command-coverage-sets.ts for why that's sufficient to make
 * DEV_QUEUE_* / WAYPOINT_* commands restart-durable without needing dedicated
 * replay events: the periodic snapshot always carries the live queue
 * contents, so a cold boot picks them up from `initialState.players[]`
 * exactly like it already does for strategicResources or points.
 */
export type RecoveredPlayerState = {
  id: string;
  name?: string;
  isAi?: boolean;
  points?: number;
  manpower?: number;
  manpowerUpdatedAt?: number;
  // Regen banked toward the next refill; must round-trip or a restart wipes up to a window of regen.
  manpowerBanked?: number;
  manpowerCapSnapshot?: number;
  // Must round-trip, or a record rebuilt after a restart could be granted the landing reserve again.
  landingReserveGranted?: boolean;
  techIds?: string[];
  domainIds?: string[];
  afcUpgradeRuleset?: "afc-v1";
  afcCoreTownKeys?: string[];
  afcScarcityFoodSlots?: number;
  afcRecovery?: import("@border-empires/shared").AfcRecoveryState;
  afcCampaign?: import("@border-empires/shared").AfcCampaignState;
  strategicResources?: Partial<Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>>;
  chosenTrickleResource?: ChosenTrickleResource;
  // Lifetime garrisons started (DomainPlayer.lifetimeGarrisons); SETTLEMENT_STARTED replays bump it.
  lifetimeGarrisons?: number;
  achievements?: import("@border-empires/game-domain").PlayerAchievementState;
  // Redeploys after a knock-out (DomainPlayer.redeploys); a TILE_DELTA_BATCH's `redeployPlayerIds` bump it on replay.
  redeploys?: number;
  // The knock-out this House waits to redeploy from (DomainPlayer.knockOut); replayed from its PLAYER_RESPAWNED message.
  knockOut?: import("@border-empires/game-domain").PlayerKnockOut;
  islandNames?: IslandNameClaim[];
  houseCharges?: import("@border-empires/shared").HouseChargesState;
  regiments?: import("@border-empires/shared").RegimentState[];
  scoutChargeSpends?: number[];
  scoutLastReport?: import("@border-empires/shared").ScoutHeldReport;
  chartedHouseIds?: string[];
  seenByHouseIds?: string[];
  manifestsGifted?: number;
  scoutFlightSpends?: number[];
  lastActiveAt?: number;
  awayLand?: import("@border-empires/game-domain").AwayLand;
  autoSettle?: AutoSettlePrefs;
  // Waystation activation's pooled resource-slot bump -- see
  // runtime-waystation-activation.ts. Must round-trip here or a restart
  // silently and permanently wipes it (the source tile's one-shot
  // `activated` guard means it can never be re-granted).
  waystationResourceSlotBonus?: Partial<Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>>;
  // Waystation MANPOWER reward's above-cap allowance -- see
  // runtime-manpower-ceiling.ts. Without it a restart would clamp the
  // overflowed manpower back down to the cap.
  waystationManpowerOverflow?: number;
  wonderLastFreeRushBuyAt?: number;
  revealedEmpireId?: string;
  // Galactic meta-layer v0 (§5, §12) — see DomainPlayer in game-domain.
  galacticWonderManpowerRegenBonusPerMinute?: number;
  galacticWonderVisionRadiusBonus?: number;
  eventLog?: PlayerEventLogEntry[];
  allies?: string[];
  truces?: string[];
  /** Partner id -> when that truce ends (see DomainPlayer.truceEndsAt). */
  truceEndsAt?: Record<string, number>;
  /** Allies this player swore fealty to (see DomainPlayer.lieges). */
  lieges?: string[];
  vision?: number;
  incomeMultiplier?: number;
  incomePerMinute?: number;
  ownedTownTileKeys?: string[];
  // When each town was settled (Runtime.tileSettledAtByKey) -- see
  // recovered-town-state.ts for why a restart must not lose it.
  townSettledAt?: TownSettledAtEntry[];
  waypointQueue?: ServerWaypointQueueEntry[];
  devQueue?: ServerDevQueueEntry[];
};

export const cloneRecoveredPlayerState = (player: RecoveredPlayerState): RecoveredPlayerState => ({
  ...player,
  ...(player.afcRecovery ? { afcRecovery: structuredClone(player.afcRecovery) } : {}),
  ...(player.afcCampaign ? { afcCampaign: structuredClone(player.afcCampaign) } : {}),
  ...(player.afcCoreTownKeys ? { afcCoreTownKeys: [...player.afcCoreTownKeys] } : {}),
  ...(player.techIds ? { techIds: [...player.techIds] } : {}),
  ...(player.domainIds ? { domainIds: [...player.domainIds] } : {}),
  ...(player.strategicResources ? { strategicResources: { ...player.strategicResources } } : {}),
  ...(player.waystationResourceSlotBonus ? { waystationResourceSlotBonus: { ...player.waystationResourceSlotBonus } } : {}),
  ...(player.allies ? { allies: [...player.allies] } : {}),
  ...(player.truces ? { truces: [...player.truces] } : {}),
  ...(player.truceEndsAt ? { truceEndsAt: { ...player.truceEndsAt } } : {}),
  ...(player.lieges ? { lieges: [...player.lieges] } : {}),
  ...(player.ownedTownTileKeys ? { ownedTownTileKeys: [...player.ownedTownTileKeys] } : {}),
  ...(player.townSettledAt ? { townSettledAt: player.townSettledAt.map((entry) => ({ ...entry })) } : {}),
  ...(player.waypointQueue
    ? { waypointQueue: player.waypointQueue.map((entry) => ({ ...entry, target: { ...entry.target } })) }
    : {}),
  ...(player.devQueue ? { devQueue: player.devQueue.map((entry) => ({ ...entry })) } : {}),
  ...(player.revealedEmpireId ? { revealedEmpireId: player.revealedEmpireId } : {}),
  ...(player.knockOut ? { knockOut: { ...player.knockOut } } : {}),
  ...(player.islandNames ? { islandNames: player.islandNames.map((claim) => ({ ...claim })) } : {}),
  ...(player.houseCharges ? { houseCharges: structuredClone(player.houseCharges) } : {}),
  ...(player.regiments?.length ? { regiments: structuredClone(player.regiments) } : {}),
  ...(player.scoutChargeSpends ? { scoutChargeSpends: [...player.scoutChargeSpends] } : {}),
  ...(player.scoutLastReport ? { scoutLastReport: player.scoutLastReport } : {}),
  ...(player.chartedHouseIds?.length ? { chartedHouseIds: [...player.chartedHouseIds] } : {}),
  ...(player.seenByHouseIds?.length ? { seenByHouseIds: [...player.seenByHouseIds] } : {}),
  ...(player.scoutFlightSpends?.length ? { scoutFlightSpends: [...player.scoutFlightSpends] } : {}),
  ...(typeof player.lastActiveAt === "number" ? { lastActiveAt: player.lastActiveAt } : {}),
  ...(player.awayLand ? { awayLand: cloneAwayLand(player.awayLand) } : {})
});
