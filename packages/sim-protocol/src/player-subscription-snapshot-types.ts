// Extracted from index.ts (500-line source budget, see AGENTS.md) to make
// room for new tile-overlay wire fields without growing that file further.

import type { AutoSettlePrefs, ChosenStructureTier, ExploredTilesRuns, ChosenTrickleResource, FrontierDecayKind, PlayerRespawnNotice, ResourceSlotSources, SlotResource, VisibilityState, WaypointWireStep } from "@border-empires/shared";
import type { ManpowerBreakdown, SimulationSeasonState, WorldStatusSnapshot } from "./index.js";
import type { TileOverlayJsonFields } from "./tile-overlay-fields/tile-overlay-fields.js";

/**
 * One tile as the player last saw it before it left their vision: resources,
 * towns, structures, docks and the owner then. Always visibilityState "FOG"; the
 * client paints it as remembered land (client-remembered-tiles.ts).
 */
export type RememberedTileWire = {
  x: number;
  y: number;
  terrain?: string;
  resource?: string;
  prospectSignature?: "BLACKWOOD_CANOPY" | "FERROUS_DUST" | "REFRACTIVE_GROUND";
  ownerId?: string;
  ownershipState?: string;
  dockId?: string;
  townJson?: string;
  townType?: "MARKET" | "FARMING";
  townName?: string;
  townPopulationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
  visibilityState: "FOG";
} & TileOverlayJsonFields;

export type PlayerSubscriptionDock = {
  dockId: string;
  tileKey: string;
  pairedDockId: string;
  connectedDockIds?: string[];
  routeWaypointsByLinkedDockId?: Record<string, Array<{ x: number; y: number }>>;
};

export type PlayerSubscriptionSnapshot = {
  playerId: string;
  player?: Pick<import("@border-empires/shared").ResourceSupplyPlayerState, "resourceTradeHoldings" | "resourceTradeAgreements"> & {
    id: string;
    name?: string;
    gold: number;
    manpower: number;
    manpowerCap: number;
    manpowerRegenPerMinute?: number;
    nextManpowerBatchAmount?: number;
    logisticsThroughputPerMinute?: number;
    manpowerBreakdown?: ManpowerBreakdown;
    incomePerMinute: number;
    strategicResources: Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>;
    strategicProductionPerMinute: Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>;
    // Resource slots: global
    // per-resource supply/demand pool (§5.6 v1 scope) — the same numbers
    // hasFreeResourceSlots gates BUILD_STRUCTURE on server-side. Lets the
    // client check real slot availability for FOOD/TITANIUM/CRYSTAL/UMBRITE
    // instead of the retired stockpile amounts (§14.3).
    resourceSlots?: {
      supply: Record<SlotResource, number>;
      demand: Record<SlotResource, number>;
      // Where the supply comes from, one labelled row per source (adds up to supply).
      sources?: ResourceSlotSources;
      bonusSupply?: import("@border-empires/shared").NetworkSupplyStatus;
    };
    // §14.2: per-structure dormancy detail — which tile+field keys
    // ("x,y:fort"/"observatory"/"siegeBattery"/"economicStructure") are
    // currently dormant, and which of their required resource(s) are short.
    // Feeds the client's greyed-out/"unpowered" structure indicator.
    dormantStructures?: Array<{ key: string; resources: SlotResource[] }>;
    economyBreakdown?: Record<string, unknown>;
    upkeepPerMinute?: { food: number; titanium: number; umbrite: number; crystal: number; gold: number };
    upkeepLastTick?: Record<string, unknown>;
    developmentProcessLimit: number;
    activeDevelopmentProcessCount: number;
    // Base MUSTER_MAX_TILES plus tech/domain/wonder bonuses -- how many
    // muster flags this player can have active at once. Lets the client
    // detect it's at its cap before attempting to auto-create a new flag.
    musterFlagLimit?: number;
    pendingSettlements: Array<{ x: number; y: number; startedAt: number; resolvesAt: number }>;
    autoSettlementQueue?: Array<{ x: number; y: number }>;
    // Server-durable dev/expand queue tail (see runtime-dev-queue.ts /
    // runtime-waypoint-queue.ts): drains on its own while the player is
    // disconnected, capped at DEV_QUEUE_SERVER_CAP each. Not restart-durable
    // (in-memory only, see PlayerRuntimeSummary) -- only survives the running
    // process's lifetime, not a process restart.
    // manpowerReserved: the server holds this entry's manpower; awaitingManpower:
    // a garrison waiting for a refill batch (runtime-dev-queue-settle-manpower-wait.ts).
    devQueue?: Array<{
      tileKey: string;
      x: number;
      y: number;
      kind: "SETTLE" | "BUILD";
      structureType?: string;
      tier?: ChosenStructureTier;
      /** A queued refinery build's chosen deposit field. */
      fieldX?: number;
      fieldY?: number;
      queuedAt: number;
      manpowerReserved?: true;
      awaitingManpower?: true;
    }>;
    // Matches WaypointQueueWireEntry (apps/simulation/src/player-runtime-summary.ts)
    // and ServerWaypointQueueWireEntry (packages/client's client-waypoint-
    // persistence.ts) -- steps/cursor/planId/plannedAt/stalled carry the
    // client-planned route and offline-replay position (see
    // docs/waypoint-client-planning-plan.md); commitManpower is the final
    // ATTACK leg's chosen effort (runtime-waypoint-drain.ts). Keep all three in sync.
    waypointQueue?: Array<{
      x: number;
      y: number;
      trackBarbarian?: boolean;
      queuedAt: number;
      planId?: string;
      plannedAt?: number;
      steps?: WaypointWireStep[];
      cursor?: number;
      stalled?: boolean;
      commitManpower?: number;
      quotedManpower?: number;
    }>;
    techIds: string[];
    domainIds: string[];
    afcRecovery?: import("@border-empires/shared").AfcRecoveryState;
    afcUpgradeRuleset?: "afc-v1";
    afcUpgradeInstallAllowed?: boolean;
    afcInstallationPreviews?: Record<string, string>;
    // Spent once-per-campaign AFC grants (free forts, the Orbital Drop call-down): without it a reconnect re-offered them.
    afcCampaign?: import("@border-empires/shared").AfcCampaignState;
    // Fraction off every Manifest's Coin price (the Calculating Engine: 0.1);
    // prices the gateway's init catalog with the simulation's own discount.
    manifestGoldDiscount?: number;
    /** Manifests a waystation gave; they do not raise the next price. */
    manifestsGifted?: number;
    /** The House holds no land (knocked out, waiting for Redeploy). Same live rule as PLAYER_UPDATE `landless`, stamped on each subscribe reply so INIT says so before any update. */
    landless?: boolean;
    /** With landless: who took the land and when, or the House's own withdrawal (runtime-player-state-update.ts landlessCause). */
    landlessCause?: { fellToPlayerId?: string; fellAt?: number; withdrawn?: true };
    // Empire-wide Titanium/Umbrite Weapons Factory counts, sourced from the
    // runtime's authoritative ownedStructureCountByPlayerByType index (see
    // runtime-owned-structure-index.ts) — the same vision-independent count
    // combat itself trusts (runtime-weapons-factory-mults.ts). Lets any
    // consumer (e.g. the gateway's attack preview) look a player's factories
    // up as an O(1) field read instead of re-scanning that player's tiles.
    weaponsFactoryCounts?: { titanium: number; umbrite: number };
    // Locked sub-choice for domains that ask the player to pick a resource
    // (Clockwork Stipend). Persisted with the player snapshot so the choice
    // survives reconnects and snapshot replays. Narrow type comes from
    // @border-empires/shared so client and sim can't drift on which keys
    // count as valid trickle picks.
    chosenTrickleResource?: ChosenTrickleResource;
    // Per-category auto-settle opt-in (shared auto-settle-prefs.ts). Legacy/AI
    // players always report answered:true with everything on.
    autoSettle?: AutoSettlePrefs;
    /**
     * Every tile this player has ever had in vision this season (run-length
     * bitset, explored-tiles-runs.ts). Stamped fresh by the simulation on each
     * SubscribePlayer reply -- never stored in or merged into a cached
     * snapshot -- so a reconnect can restore fog memory the browser lost.
     */
    exploredTiles?: ExploredTilesRuns;
    /** Land the player lost in the last 24h and who took it, stamped fresh on each reply (apps/simulation lost-tile-memory.ts). */
    lostTiles?: Array<{ x: number; y: number; ownerId: string }>;
    /** What stood on explored tiles out of sight now, as last seen; stamped fresh on each reply (apps/simulation remembered-tiles-store.ts). */
    rememberedTiles?: RememberedTileWire[];
    /** The House this player holds Reveal Empire on, or empty. Always sent, so a reload or restart cannot leave the client with a stale one. */
    activeRevealTargets?: string[];
    // Quickforge wonder: ms timestamp of this player's last discounted
    // rush-buy (0/absent = never used this UTC day). Sent purely so the
    // client's rush-buy price preview can replicate the server's exact
    // once-per-UTC-day discount gate (quickforgeAdjustedRushPrice in
    // @border-empires/shared) — the server remains authoritative on price.
    wonderLastFreeRushBuyAt?: number;
    relicMapHints?: import("@border-empires/shared").RelicMapHint[];
    /** Nearest unowned town while the player holds none, else null (apps/simulation guide-town-lead.ts). */
    guideTownLead?: { x: number; y: number } | null;
    /** Nearest live Insurgent camp the player has never seen, else null (apps/simulation scout-drone-camp-lead.ts). */
    guideCampLead?: { x: number; y: number } | null;
    // Galactic meta-layer v0 (docs/galactic-campaign-design.md §5, §12): a
    // one-time Wonder-style starting bonus granted to the most recent
    // season's Planet winner (§3) for their next season — a manpower-regen
    // head start (Dyson Array stand-in) and a vision-radius bump (Deep
    // Sensor Array stand-in). Consumed/set once at their first spawn; not a
    // recurring economy (v0 has no Production/Influence/Senate yet).
    galacticWonderManpowerRegenBonusPerMinute?: number;
    galacticWonderVisionRadiusBonus?: number;
    // §20: durable "what happened while I was away" feed — distinct from the
    // ephemeral PLAYER_MESSAGE toast. Most-recent-last on the wire (matches
    // the server's append order); the client reverses for most-recent-first
    // display. type is a free string, not a union, so new event types the
    // server adds don't require a client-protocol version bump to deliver —
    // an unrecognized type just falls back to a generic icon client-side.
    eventLog?: Array<{ id: string; type: string; text: string; occurredAt: number; x?: number; y?: number }>;
    mods?: Record<"attack" | "defense" | "income" | "vision", number>;
    modBreakdown?: Record<"attack" | "defense" | "income" | "vision", Array<{ label: string; mult: number }>>;
  };
  worldStatus?: WorldStatusSnapshot;
  season?: SimulationSeasonState;
  docks?: PlayerSubscriptionDock[];
  respawnNotice?: PlayerRespawnNotice;
  tiles: Array<{
    x: number;
    y: number;
    terrain?: "LAND" | "SEA" | "COASTAL_SEA" | "MOUNTAIN" | undefined;
    resource?: string | undefined;
    prospectSignature?: "BLACKWOOD_CANOPY" | "FERROUS_DUST" | "REFRACTIVE_GROUND";
    dockId?: string | undefined;
    ownerId?: string | undefined;
    ownershipState?: string | undefined;
    /** Persistent-border reach owner (Runtime.reachBorder), independent of ownerId — see runtime-types.ts's SimulationTileWireDelta.reachOwnerId doc comment. */
    reachOwnerId?: string | undefined;
    frontierDecayAt?: number | undefined;
    frontierDecayKind?: FrontierDecayKind | undefined;
    breachShockUntil?: number | undefined;
    captureHoldUntil?: number | undefined;
    warScarLevel?: number | undefined;
    warScarUntil?: number | undefined;
    razedWreckUntil?: number | undefined;
    razedWreck?: string | undefined;
    campId?: string | undefined;
    townJson?: string | undefined;
    townType?: "MARKET" | "FARMING";
    townName?: string | undefined;
    townPopulationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
    // fortJson, musterJson, afcJson, ...: see TileOverlayJsonFields below.
    /** Fog-of-war authority tag — see VisibilityState in @border-empires/shared. */
    visibilityState?: VisibilityState | undefined;
    yieldRate?: { goldPerMinute?: number } | undefined;
    // Broadcast-only ghost-ownership cleanup marker (see
    // tile-delta-visibility-filter.ts). Rides on a delta only; never a
    // persisted tile field. applyTileDeltasToSnapshot uses it to avoid
    // inserting phantom non-visible tiles into the cached snapshot.
    ownershipClearOnly?: boolean | undefined;
  } & TileOverlayJsonFields>;
};
