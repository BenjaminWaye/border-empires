import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { SCOUT_DRONE_VISION_RADIUS, SCOUT_FINDING_SITES_MAX_TILES, type ScoutFind, type ScoutFindingSites, type ScoutFindingTile, type ScoutReportFindings } from "@border-empires/shared";

import { revealedResourceValueForPlayer } from "../tech-domain-bridge/tech-resource-reveal.js";

// What a scout drone saw on its way out (docs/explore-scout-plan.md §4):
// towns, docks, unclaimed waystations, relics, resource tiles,
// Planetary Defense tiles and other empires. Each tile counts once per
// flight. Only tiles this flight's own reveal showed the viewer for the first
// time count, and their own and allied land is skipped, so the report lists
// only what is new to them (Playtest Run 7: it "found" the neighbour next door
// on every flight). The reveal knows the terrain, so hills, mountains, forest
// and landmarks revealed with the tile beside them need no rules here.
// Each find group also keeps where it was (capped), so the Chronicle can jump to it.

export type ScoutFindings = {
  /** The drone is over a tile and its reveal has moved there: returns what that newly found. */
  readonly observe: (x: number, y: number, viewer: DomainPlayer) => ScoutFind[];
  /** This flight's reveal showed the viewer a tile they had never explored; the next `observe` looks at it. */
  readonly noteFirstSighting: (tileKey: string) => void;
  readonly seenTileCount: () => number;
  readonly counts: () => ScoutReportFindings;
};

/** Whether a player has explored a tile (explored-tiles-store.ts): the Cartographer achievement's count. */
export type ScoutExploredLookup = (playerId: string, x: number, y: number) => boolean;

const wrap = (v: number, size: number): number => ((v % size) + size) % size;

const keep = (list: ScoutFindingTile[], x: number, y: number): void => {
  if (list.length < SCOUT_FINDING_SITES_MAX_TILES) list.push({ x, y });
};

const keepKeyed = (groups: Record<string, ScoutFindingTile[]>, key: string, x: number, y: number): void => {
  keep((groups[key] ??= []), x, y);
};

const copyKeyed = (groups: Record<string, ScoutFindingTile[]>): Record<string, ScoutFindingTile[]> =>
  Object.fromEntries(Object.entries(groups).map(([key, tiles]) => [key, tiles.map((t) => ({ ...t }))]));

export const createScoutFindings = (
  tiles: () => ReadonlyMap<string, DomainTileState>,
  width: number,
  height: number,
  /** Count only tiles passed to noteFirstSighting. False without explored memory: everything in the vision square. */
  newGroundOnly = false
): ScoutFindings => {
  // Tiles in the drone's vision square along the flight, and any its reveal showed beyond it.
  const seen = new Set<string>();
  // First sightings the next `observe` looks at, and how many the flight has had.
  let pending: string[] = [];
  let firstSightings = 0;
  const result: ScoutReportFindings = { towns: 0, docks: 0, waystations: 0, resourceTiles: 0, planetaryDefenseTiles: 0, empiresSighted: [] };
  const relics: ScoutFindingTile[] = [];
  let relicCount = 0;
  const sites: ScoutFindingSites = { towns: [], docks: [], waystations: [], planetaryDefense: [], resources: {}, empires: {} };
  const empires = new Set<string>();
  const resourceCounts = new Map<string, number>();
  const r = SCOUT_DRONE_VISION_RADIUS;
  // Lower rank = more notable. Ties go to the latest tile seen: the flight is observed outbound,
  // so a later tile is farther from home, and a known town by the border never hides a new find.
  let focus: { x: number; y: number; rank: number } | undefined;
  const consider = (rank: number, x: number, y: number): void => {
    if (!focus || rank <= focus.rank) focus = { x, y, rank };
  };
  const inspect = (key: string, viewer: DomainPlayer, found: ScoutFind[]): void => {
    const tile = tiles().get(key);
    if (!tile) return;
    const { x: tx, y: ty } = tile;
    const owner = tile.ownerId;
    if (owner && (owner === viewer.id || viewer.allies.has(owner))) return;
    if (owner?.startsWith("barbarian-")) {
      // One pop for Planetary Defense ground per flight, not one per tile.
      if (result.planetaryDefenseTiles === 0) found.push({ kind: "defense", x: tx, y: ty });
      result.planetaryDefenseTiles += 1;
      keep(sites.planetaryDefense, tx, ty);
      consider(6, tx, ty);
    } else if (owner) {
      if (!empires.has(owner)) {
        empires.add(owner);
        result.empiresSighted.push(owner);
        consider(5, tx, ty);
        found.push({ kind: "empire", x: tx, y: ty });
      }
      keepKeyed(sites.empires, owner, tx, ty);
    }
    if (tile.naturalWonder) {
      // The report listed grain and orchids and left out the relic it flew over (playtest 2026-12-31, pt-explorer).
      relicCount += 1;
      keep(relics, tx, ty);
      consider(-1, tx, ty);
      found.push({ kind: "relic", x: tx, y: ty });
    }
    if (tile.town) {
      result.towns += 1;
      keep(sites.towns, tx, ty);
      consider(0, tx, ty);
      found.push({ kind: "town", x: tx, y: ty });
    }
    if (tile.dockId) {
      result.docks += 1;
      keep(sites.docks, tx, ty);
      consider(1, tx, ty);
      found.push({ kind: "dock", x: tx, y: ty });
    }
    if (tile.waystation) {
      result.waystations += 1;
      keep(sites.waystations, tx, ty);
      consider(2, tx, ty);
      found.push({ kind: "waystation", x: tx, y: ty });
    }
    const resource = revealedResourceValueForPlayer(tile.resource, viewer);
    if (resource) {
      result.resourceTiles += 1;
      consider(4, tx, ty);
      resourceCounts.set(resource, (resourceCounts.get(resource) ?? 0) + 1);
      keepKeyed(sites.resources, resource, tx, ty);
      found.push({ kind: "resource", x: tx, y: ty, resource });
    }
  };
  return {
    observe: (x, y, viewer) => {
      const found: ScoutFind[] = [];
      for (let dy = -r; dy <= r; dy += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          const key = `${wrap(x + dx, width)},${wrap(y + dy, height)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          if (!newGroundOnly) inspect(key, viewer, found);
        }
      }
      for (const key of pending) {
        seen.add(key);
        inspect(key, viewer, found);
      }
      pending = [];
      return found;
    },
    noteFirstSighting: (tileKey) => {
      if (!newGroundOnly) return;
      pending.push(tileKey);
      firstSightings += 1;
    },
    seenTileCount: () => seen.size,
    counts: () => ({
      ...result,
      ...(relicCount > 0 ? { relics: relicCount } : {}),
      empiresSighted: [...result.empiresSighted],
      resourcesSighted: Array.from(resourceCounts, ([resource, count]) => ({ resource, count })),
      sites: {
        towns: sites.towns.map((t) => ({ ...t })),
        docks: sites.docks.map((t) => ({ ...t })),
        waystations: sites.waystations.map((t) => ({ ...t })),
        ...(relicCount > 0 ? { relics: relics.map((t) => ({ ...t })) } : {}),
        planetaryDefense: sites.planetaryDefense.map((t) => ({ ...t })),
        resources: copyKeyed(sites.resources),
        empires: copyKeyed(sites.empires)
      },
      // Every tile the drone saw, out and home: the report card's "+N Tiles" (review 2026-11-21: a client-side
      // count of newly discovered tiles mixed in other reveals and reset on reload).
      tilesSeen: seen.size,
      // The tiles this flight explored for the first time: the same count the Cartographer achievement
      // adds, so "+N Tiles" and its counter agree (playtest 2026-11-26: +160 vs 901 to 929).
      ...(newGroundOnly ? { tilesExplored: firstSightings } : {}),
      ...(focus ? { focusX: focus.x, focusY: focus.y } : {})
    })
  };
};

export const scoutFindingsReport = (findings: ScoutFindings): ScoutReportFindings => findings.counts();
