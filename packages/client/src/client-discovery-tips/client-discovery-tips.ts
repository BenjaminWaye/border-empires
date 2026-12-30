// "Discovery" tooltips: shown the first time the player sees (not necessarily
// owns) a town, dock, barbarian tile, strategic-resource tile, or natural
// wonder, explaining what it is and why they should capture/settle/clear it.
// Each tip id is dismissed for 30 days/a season at a time (see
// client-discovery-tips-storage.ts), and the player can mute all discovery
// tips for the same window via the toast's checkbox.

import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { RELIC_DEFINITIONS, isRedesignedRelic, relicRemainingUses, NATURAL_WONDER_LABELS, type NaturalWonderType } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { isDiscoveryTipSeen, isDiscoveryTipsMuted, markDiscoveryTipSeen, muteDiscoveryTips } from "./client-discovery-tips-storage.js";

type RelicDiscoveryTipId = `RELIC_${NaturalWonderType}`;
export type DiscoveryTipId = "TOWN" | "TOWN_TERRAIN_PROFILE" | "DOCK" | "BARBARIAN" | "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE" | "FIRST_MUSTER" | "ENEMY_EMPIRE" | "OUT_OF_REACH_EXPAND" | "FIRST_DOCK" | "WAYSTATION" | NaturalWonderType | RelicDiscoveryTipId | "DEPLETED_RELIC";

export type DiscoveryTipDef = { id: DiscoveryTipId; title: string; body: string };

/** World tile a tip is about; powers the toast's (and its Activity Feed entry's) "Center" button. */
export type DiscoveryTipTarget = { x: number; y: number };

// One entry per queued tip id (a finite union, so bounded); cleared on dismiss.
const discoveryTipTargets = new Map<DiscoveryTipId, DiscoveryTipTarget>();

export const getDiscoveryTipTarget = (id: DiscoveryTipId): DiscoveryTipTarget | undefined => discoveryTipTargets.get(id);

const capitalizeFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// One discovery tip per natural wonder, generated from the shared label data
// (name/flavor/boon) so the copy stays in sync with NATURAL_WONDER_LABELS
// instead of being duplicated here.
const NATURAL_WONDER_DISCOVERY_TIPS: Record<NaturalWonderType, DiscoveryTipDef> = Object.fromEntries(
  (Object.entries(NATURAL_WONDER_LABELS) as [NaturalWonderType, { name: string; flavor: string; boon: string }][]).map(([type, { name, boon }]) => [
    type,
    {
      id: type,
      title: `Natural Wonder Discovered: ${capitalizeFirst(name)}!`,
      body: `Claim it for: ${boon}.`
    }
  ])
) as Record<NaturalWonderType, DiscoveryTipDef>;

const RELIC_DISCOVERY_TIPS = Object.fromEntries(Object.entries(RELIC_DEFINITIONS).map(([type, definition]) => [
  `RELIC_${type}`, { id: `RELIC_${type}`, title: `Concordance Relic Discovered: ${definition.name}`, body: `${definition.description} Garrison the site to activate it.` }
])) as Record<RelicDiscoveryTipId, DiscoveryTipDef>;

export const DISCOVERY_TIPS: Record<DiscoveryTipId, DiscoveryTipDef> = {
  ...RELIC_DISCOVERY_TIPS,
  DEPLETED_RELIC: { id: "DEPLETED_RELIC", title: "Depleted Relic Discovered", body: "Its reserve is used up." },
  TOWN: {
    id: "TOWN",
    title: "First town",
    body: "Towns give Coin and Manpower. They need Food."
  },
  TOWN_TERRAIN_PROFILE: {
    id: "TOWN_TERRAIN_PROFILE",
    title: "Town character",
    body: "Terrain changes what a town gives. See its Coin and Manpower."
  },
  DOCK: {
    id: "DOCK",
    title: "Dock Discovered!",
    body: "Docks give Coin and let your troops cross the sea."
  },
  BARBARIAN: {
    id: "BARBARIAN",
    title: "Insurgents Discovered!",
    body: "They hold camps and raid you. Clear their tiles for Coin."
  },
  FOOD: {
    id: "FOOD",
    title: "Food Resource Discovered",
    body: "Food keeps your towns working."
  },
  TITANIUM: {
    id: "TITANIUM",
    title: "Titanium Resource Discovered",
    body: "Used for defenses."
  },
  CRYSTAL: {
    id: "CRYSTAL",
    title: "Crystal Resource Discovered",
    body: "Powers Aether abilities."
  },
  UMBRITE: {
    id: "UMBRITE",
    title: "Umbrite Resource Discovered",
    body: "Used for attack buildings."
  },
  FIRST_MUSTER: {
    id: "FIRST_MUSTER",
    title: "First Muster Flag Placed!",
    body: "It gathers your forces to attack. A garrisoned tile takes 60 manpower; a fort far more."
  },
  ENEMY_EMPIRE: {
    id: "ENEMY_EMPIRE",
    title: "First Contact!",
    // Fires on the first sighting of anyone's land, a House you may want as a friend included: no "enemy".
    body: "Offer a truce or fealty in Diplomacy, or place a Muster Flag to attack."
  },
  OUT_OF_REACH_EXPAND: {
    id: "OUT_OF_REACH_EXPAND",
    title: "Beyond Your Reach",
    body: "Land out here is lost if cut off. A garrisoned Town, Dock or Relay Beacon extends your reach."
  },
  FIRST_DOCK: {
    id: "FIRST_DOCK",
    title: "Your First Dock",
    // Mechanics: packages/shared/src/dock-landing/dock-landing.ts (landing ground = linked dock + coast within 1).
    body: "Cross from here to other islands. Select it to see its lanes."
  },
  WAYSTATION: {
    id: "WAYSTATION",
    title: "Waystation Discovered!",
    body: "Claim it, then Activate for one random reward."
  },
  ...NATURAL_WONDER_DISCOVERY_TIPS
};

// Maps a raw map tile resource deposit (what's drawn on the tile) to the
// strategic-resource discovery tip it should trigger. Multiple deposit kinds
// can feed the same tip (e.g. FARM and FISH both discover the FOOD tip) —
// mirrors `strategicResourceKeyForTile` in client-map-display.ts.
const discoveryTipIdForTileResource = (resource: string | undefined): DiscoveryTipId | undefined => {
  if (resource === "FARM" || resource === "FISH") return "FOOD";
  if (resource === "TITANIUM") return "TITANIUM";
  if (resource === "GEMS") return "CRYSTAL";
  if (resource === "UMBRITE") return "UMBRITE";
  return undefined;
};

/** The tip's words. A flag of regiments gathers nothing by itself, so its first tip says what to do instead. */
export const discoveryTipDef = (id: DiscoveryTipId): DiscoveryTipDef =>
  id === "FIRST_MUSTER" && flagsFillFromRegimentsOnly() ? { ...DISCOVERY_TIPS[id], body: "Call or train regiments here, then Attack." } : DISCOVERY_TIPS[id];

/**
 * Called when a tile transitions from "never seen before" to "seen" (i.e.
 * `wasKnown` is false for this tile before the merge that produced `tile`).
 * Returns the id of a discovery tip to enqueue, if any, or undefined.
 * Does not itself check/update "seen" storage — callers own the queue and
 * should skip ids already returned by `isDiscoveryTipSeen`/already queued.
 */
export const discoveryTipIdForNewlySeenTile = (
  tile: Pick<Tile, "town" | "resource" | "dockId" | "ownerId" | "naturalWonder" | "waystation">
): DiscoveryTipId | undefined => {
  if (tile.naturalWonder) {
    if (isRedesignedRelic(tile.naturalWonder)) return relicRemainingUses(tile.naturalWonder) === 0 ? "DEPLETED_RELIC" : `RELIC_${tile.naturalWonder.type}`;
    return tile.naturalWonder.type;
  }
  if (tile.town) return "TOWN";
  if (tile.dockId) return "DOCK";
  // An already-activated Waystation has nothing left to teach ("expand onto it to activate it"); its
  // Activated card is the popup that matters, and a Discovered tip after it read out of order.
  if (tile.waystation && !tile.waystation.activated) return "WAYSTATION";
  if (tile.ownerId?.startsWith("barbarian")) return "BARBARIAN";
  return discoveryTipIdForTileResource(tile.resource);
};

/**
 * Enqueues a discovery tip by id onto `queue` (in place) if the player
 * hasn't muted all discovery tips, this id hasn't already been dismissed
 * (persisted, within its 30-day/season window), and it isn't already
 * queued this session. Returns true if a tip was enqueued. Used both for
 * tile-driven tips (see below) and tips triggered by a player action, e.g.
 * placing their first Muster Flag.
 */
export const enqueueDiscoveryTip = (
  queue: DiscoveryTipId[],
  id: DiscoveryTipId,
  authEmail?: string | null,
  target?: DiscoveryTipTarget
): boolean => {
  if (isDiscoveryTipsMuted(authEmail)) return false;
  if (queue.includes(id)) return false;
  if (isDiscoveryTipSeen(id, authEmail)) return false;
  queue.push(id);
  if (target) discoveryTipTargets.set(id, { x: target.x, y: target.y });
  else discoveryTipTargets.delete(id);
  return true;
};

/**
 * Enqueues a discovery tip for a newly-seen tile onto `queue` (in place) if
 * the player hasn't muted all discovery tips, this id hasn't already been
 * dismissed (persisted, within its 30-day/season window), and it isn't
 * already queued this session. Returns true if a tip was enqueued.
 */
export const enqueueDiscoveryTipForNewlySeenTile = (
  queue: DiscoveryTipId[],
  tile: Pick<Tile, "x" | "y" | "town" | "resource" | "dockId" | "ownerId" | "naturalWonder" | "waystation"> | undefined,
  authEmail?: string | null
): boolean => {
  const id = tile && discoveryTipIdForNewlySeenTile(tile);
  if (!id) return false;
  return enqueueDiscoveryTip(queue, id, authEmail, { x: tile.x, y: tile.y });
};

/**
 * A Waystation's Activated card supersedes its Discovered tip: a tip still waiting in the queue (held back behind
 * an open screen or a fullscreen card) would otherwise pop up after the activation it explains.
 */
export const retireWaystationDiscoveryTip = (queue: DiscoveryTipId[] | undefined, authEmail?: string | null): void => {
  if (queue) retireQueuedDiscoveryTips(queue, WAYSTATION_TIP_IDS, authEmail);
};

/**
 * Marks the active tip (front of queue) as dismissed (30-day/season TTL) and
 * pops it. When `mute` is true (the "Don't show tooltips" checkbox), also
 * suppresses every discovery tip for the same window.
 */
export const dismissActiveDiscoveryTip = (queue: DiscoveryTipId[], authEmail?: string | null, mute = false): void => {
  const id = queue[0];
  if (id) dismissDiscoveryTip(queue, id, authEmail, mute);
  else if (mute) muteDiscoveryTips(authEmail);
};

/** Marks tip `id` as dismissed (30-day/season TTL) and takes it out of the queue, wherever it sits (a tapped pin). */
export const dismissDiscoveryTip = (queue: DiscoveryTipId[], id: DiscoveryTipId, authEmail?: string | null, mute = false): void => {
  const at = queue.indexOf(id);
  if (at >= 0) queue.splice(at, 1);
  markDiscoveryTipSeen(id, authEmail);
  discoveryTipTargets.delete(id);
  if (mute) muteDiscoveryTips(authEmail);
};

const WAYSTATION_TIP_IDS: ReadonlySet<DiscoveryTipId> = new Set<DiscoveryTipId>(["WAYSTATION"]);

/**
 * Removes every queued tip in `ids` and marks it seen, as if the player had
 * dismissed it. For tips whose subject another surface already teaches: the
 * tutorial guide's steps cover the first town, food, muster flag and first
 * contact, so their toasts would only repeat the guide card.
 */

export const retireQueuedDiscoveryTips = (queue: DiscoveryTipId[], ids: ReadonlySet<DiscoveryTipId>, authEmail?: string | null): void => {
  for (let i = queue.length - 1; i >= 0; i -= 1) {
    const id = queue[i]!;
    if (!ids.has(id)) continue;
    queue.splice(i, 1);
    markDiscoveryTipSeen(id, authEmail);
    discoveryTipTargets.delete(id);
  }
};
