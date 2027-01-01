import type { WatchedFight } from "./client-battle-banner/client-battle-course.js";
import type { MusterReportsView } from "./client-muster-combat-reports/client-muster-combat-reports-ui.js";
// Tile action menu view types -- split out of client-types.ts (which is
// already over the repo's 500-line file-growth cap) so this cluster can grow
// independently. Re-exported from client-types.ts so existing importers of
// that path don't need to change.
import type { FrontierCombatSideBreakdown } from "@border-empires/shared";
import type { MusterCommitView } from "./client-muster-commit-tab/client-muster-commit-tab.js";
import type { TileActionDef } from "./client-types.js";
import type { AfcModuleTabView } from "./client-afc-module-tab/client-afc-module-tab.js";

export type TileMenuTab = "overview" | "actions" | "buildings" | "crystal" | "progress" | "commit" | "modules" | "reports";

export type TileMenuProgressView = {
  title: string;
  detail: string;
  remainingLabel: string;
  progress: number;
  note: string;
  /** A fight under way, to draw as it goes (client-battle-course.ts). */
  fight?: WatchedFight;
  cancelLabel?: string;
  cancelActionId?:
    | "cancel_structure_build"
    | "cancel_queued_settlement"
    | "cancel_queued_build"
    | "cancel_settle"
    | "cancel_capture"
    | "cancel_queued_waypoint"
    | "cancel_queued_expand"
    | "cancel_queued_auto_settle";
  secondaryLabel?: string;
  secondaryActionId?: "move_queued_entry_to_front" | "move_waypoint_to_front" | "move_action_queue_entry_to_front";
  // Actions queued to fire automatically once the action above finishes
  // (e.g. a settle -- and settle+build -- queued behind an in-flight
  // expansion). Shown as a small list below the main progress card so the
  // player can see and cancel what's coming next, without it taking over
  // the primary "progress" slot (there's only one card).
  queuedNext?: { title: string; detail: string; cancelLabel: string; cancelActionId: "cancel_queued_auto_settle" }[];
  // §6.3 rush-buy: pay gold to finish this in-progress SETTLE/build right
  // now. Label is a client-side price estimate (rushBuyPriceGold, same
  // formula the server uses) — the server recomputes and enforces the real
  // charge, this is a preview only.
  rushBuyLabel?: string;
  rushBuyActionId?: "rush_buy";
  queueState?: "planned" | "queued" | "active"; // planned = client-local wishlist; queued = server-confirmed & durable
  // Two-sided versus bar for an in-progress attack: attackerShare is the
  // attacker's pre-battle win-odds share (0-1) of the bar, drawn in the
  // attacker's and defender's empire colors. This is a static odds snapshot
  // taken when the attack was launched — combat resolves as a single roll,
  // not a tick-by-tick strength contest, so the bar doesn't animate toward
  // one side over time.
  battle?: {
    attackerColor: string;
    defenderColor: string;
    attackerShare: number;
    attackerLabel: string;
    defenderLabel: string;
  };
};

// Snapshot of the pre-attack win-odds preview, taken when an ATTACK is
// dispatched, so ClientState.capture can carry it through to the tile-menu
// progress card's battle bar. There's no live, evolving battle state
// server-side (combat resolves as a single roll after COMBAT_LOCK_MS) --
// this is a static odds snapshot, not a tick-by-tick strength readout.
// `breakdown` keeps each side's full strength tiers so the battle screen can
// show them when reopened mid-fight (the cached preview expires in seconds).
export type CaptureCombatSnapshot = { winChance: number; attackerEffective: number; defenderEffective: number; defenderOwnerId: string; breakdown?: TileCombatBreakdown };

export type TileOverviewLine = {
  html: string;
  kind?: "effect" | "section" | "loading" | "group" | "statgrid";
  // Indents an "effect" line under the "group" heading immediately above it
  // (e.g. a Manufactory stat line nested under "6 Manufactories").
  nested?: boolean;
};

// The full "verify the math" breakdown for a pending Launch Attack action:
// each side's base/infrastructure/battle power tiers plus the resulting win
// chance, straight from the server's ATTACK_PREVIEW_RESULT so it can be
// rendered next to the attack button.
export type TileCombatBreakdown = {
  winChance: number;
  attacker: FrontierCombatSideBreakdown;
  defender: FrontierCombatSideBreakdown;
  /** The launch tile a beaten-back attack would lose (no fort on it, odds below certain); client-launch-tile-risk.ts. */
  launchTileAtRisk?: { x: number; y: number; /** An ally's tile under the player's flag: the ally loses it. */ allied?: boolean; /** Regiments on the player's flag there hold it until the last falls. */ held?: boolean } | undefined;
};

export type TileMenuView = {
  musterReports?: MusterReportsView;
  modules?: AfcModuleTabView;
  /** Present on an owned AFC, including when no upgrade is ready. */
  afcUpgradesReady?: number;
  title: string;
  townCharacter?: string;
  // True when the tile is a town itself rather than one of its support-ring tiles.
  isTownTile?: boolean;
  subtitle: string;
  subtitleHtml?: string;
  statusText?: string;
  statusTone?: "warning" | "neutral";
  statusHelpText?: string;
  tabs: TileMenuTab[];
  overviewLines: TileOverviewLine[];
  actions: TileActionDef[];
  buildings: TileActionDef[];
  /** Buildings hidden for want of research, greyed with the research that unlocks them; only the town screen lists them. */
  lockedBuildings?: TileActionDef[];
  crystal: TileActionDef[];
  progress?: TileMenuProgressView;
  /** Construction running on the tile, then its queued build: `progress` shows only one, so a Fort building with a support building queued behind it needs both. */
  work?: TileMenuProgressView[];
  combatBreakdown?: TileCombatBreakdown | undefined;
  commit?: MusterCommitView | undefined;
};
