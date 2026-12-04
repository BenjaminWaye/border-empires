// "Discovery" tooltips: shown the first time the player sees (not necessarily
// owns) a town, dock, barbarian tile, strategic-resource tile, or natural
// wonder, explaining what it is and why they should capture/settle/clear it.
// Each tip id is dismissed for 30 days/a season at a time (see
// client-discovery-tips-storage.ts), and the player can mute all discovery
// tips for the same window via the toast's checkbox.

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
  (Object.entries(NATURAL_WONDER_LABELS) as [NaturalWonderType, { name: string; flavor: string; boon: string }][]).map(([type, { name, flavor, boon }]) => [
    type,
    {
      id: type,
      title: `Natural Wonder Discovered: ${capitalizeFirst(name)}!`,
      body: `${capitalizeFirst(flavor)}. Claim ${name} for: ${boon}.`
    }
  ])
) as Record<NaturalWonderType, DiscoveryTipDef>;

const RELIC_DISCOVERY_TIPS = Object.fromEntries(Object.entries(RELIC_DEFINITIONS).map(([type, definition]) => [
  `RELIC_${type}`, { id: `RELIC_${type}`, title: `Concordance Relic Discovered: ${definition.name}`, body: `${definition.description} Garrison the site to activate it.` }
])) as Record<RelicDiscoveryTipId, DiscoveryTipDef>;

export const DISCOVERY_TIPS: Record<DiscoveryTipId, DiscoveryTipDef> = {
  ...RELIC_DISCOVERY_TIPS,
  DEPLETED_RELIC: { id: "DEPLETED_RELIC", title: "Depleted Relic Discovered", body: "This Concordance installation has exhausted its surviving reserve. The ruin can still be claimed, but capture cannot replenish it." },
  TOWN: {
    id: "TOWN",
    title: "First Town Discovered!",
    body: "Towns generate Coin, increase your Manpower cap and regeneration, and require Food to remain productive. Keep your towns fed to sustain your economy. Capture and garrison towns to expand your empire."
  },
  TOWN_TERRAIN_PROFILE: {
    id: "TOWN_TERRAIN_PROFILE",
    title: "Every Town Has a Civic Character",
    body: "Terrain shapes a town's coin, manpower capacity, and regeneration at every population tier. Trade Towns excel at coin, Standard Towns take no bonus or penalty, and Tundra Towns favor industry. Coastal Town adds extra coin and manpower on top of any terrain. Check the town's Coin and Manpower cards to plan its role."
  },
  DOCK: {
    id: "DOCK",
    title: "Dock Discovered!",
    body: "Docks generate Coin and connect to other docks across the sea, allowing your armies to attack and expand onto distant shores. Capture a dock to unlock maritime routes."
  },
  BARBARIAN: {
    id: "BARBARIAN",
    title: "Insurgents Discovered!",
    body: "Insurgents are the planet's own defense forces that survived the Court's purge of this world. They hold out in fortified camps, picket the land around them (marked with a raised fist) and raid your empire. Attack and clear their tiles to earn Coin. They cannot raise new troops, so every camp you take is gone for good. A town or harbour they seize only joins the land around their camp."
  },
  FOOD: {
    id: "FOOD",
    title: "Food Resource Discovered",
    body: "Grain and fishing tiles produce Food, which keeps your towns productive. Capture food to feed your towns and sustain supporting infrastructure."
  },
  TITANIUM: {
    id: "TITANIUM",
    title: "Titanium Resource Discovered",
    body: "Titanium deposits provide Titanium, a strategic resource used to build defensive structures. Capture Titanium to strengthen your defenses."
  },
  CRYSTAL: {
    id: "CRYSTAL",
    title: "Crystal Resource Discovered",
    body: "Crystal deposits provide Crystal, a rare strategic resource used to power Aether abilities. Capture Crystal to secure this valuable resource."
  },
  UMBRITE: {
    id: "UMBRITE",
    title: "Umbrite Resource Discovered",
    body: "Umbrite deposits provide Umbrite, a strategic resource used for offensive military structures and coordinating attacks with multiple Mustering Flags."
  },
  FIRST_MUSTER: {
    id: "FIRST_MUSTER",
    title: "First Muster Flag Placed!",
    body: "Muster Flags gather manpower to attack from. Distance to your target sets how long the strike takes. Cracking a garrisoned tile takes 60 manpower; a fort takes far more."
  },
  ENEMY_EMPIRE: {
    id: "ENEMY_EMPIRE",
    title: "First Contact!",
    // Fires on the first sighting of anyone's land, a House you may want as a friend included: no "enemy".
    body: "You've spotted land held by another power. Rival Houses can be offered a truce, or fealty, in Diplomacy. Mustering is now unlocked too: a Muster Flag on your border gathers manpower to attack."
  },
  OUT_OF_REACH_EXPAND: {
    id: "OUT_OF_REACH_EXPAND",
    title: "Beyond Your Reach",
    body: "Frontier outside your reach is lost if its supply route is cut. Towns, Docks and captured buildings can still be garrisoned here. Garrison a Town or Dock, or build a Relay Beacon, to extend your reach."
  },
  FIRST_DOCK: {
    id: "FIRST_DOCK",
    title: "Your First Dock",
    // Mechanics: packages/shared/src/dock-landing/dock-landing.ts (landing ground = linked dock + coast within 1).
    body: "This dock has sea lanes to docks on other islands. From here you can expand or attack across to those docks and the beaches around them. Select the dock to see its lanes."
  },
  WAYSTATION: {
    id: "WAYSTATION",
    title: "Waystation Discovered!",
    body: "Claim a Waystation tile, then press Activate on its hovering prompt to collect one random reward: a map reveal, population, a Manifest, a resource site, Coin, or manpower. The survey rig disappears once collected."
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
