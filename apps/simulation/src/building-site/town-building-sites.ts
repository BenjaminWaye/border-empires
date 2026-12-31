// The buildings whose place matters on one town's plots, for the site bonus (packages/shared/src/building-site/). Two readers for the
// two tile shapes: the live economy's DomainTileState and the wire-shaped state the login path reads. Only the town's
// own plots count, so a town's coin never depends on a change in another town's ring.
import type { DomainTileState } from "@border-empires/game-domain";
import { supportRingCandidates, supportRingRadiusForTier, townArsenalTotals, townSiteTotals, type ArsenalTotals, type BuildingSite, type SiteResourceAt, type TownSiteTotals } from "@border-empires/shared";
import { supportTileBelongsToTown } from "../economy-network/economy-network-support-ring.js";
import { supportTileBelongsToTown as wireSupportTileBelongsToTown } from "../live-support-tile-assignment.js";
import { parseStructure, type RuntimeState } from "../snapshot-tile-cache.js";

type WireTile = RuntimeState["tiles"][number];
const COIN_SITE_TYPES: ReadonlySet<string> = new Set(["MANUFACTORY", "TRADE_NEXUS"]);
const ARSENAL_SITE_TYPES: ReadonlySet<string> = new Set(["TITANIUM_WEAPONS_FACTORY", "UMBRITE_WEAPONS_FACTORY"]);
const keyFor = (x: number, y: number): string => `${x},${y}`;

const townSitesOfTypes = (
  playerId: string,
  townTile: DomainTileState,
  tiles: ReadonlyMap<string, DomainTileState>,
  types: ReadonlySet<string>,
  dormantKeys: ReadonlySet<string> = new Set()
): BuildingSite[] => {
  const sites: BuildingSite[] = [];
  const add = (tile: DomainTileState): void => {
    const structure = tile.economicStructure;
    if (structure?.ownerId !== playerId || structure.status !== "active" || !types.has(structure.type)) return;
    if (dormantKeys.has(keyFor(tile.x, tile.y))) return;
    if (tile !== townTile && !supportTileBelongsToTown(playerId, tile, townTile, tiles)) return;
    sites.push({ x: tile.x, y: tile.y, type: structure.type });
  };
  add(townTile);
  for (const { tile } of supportRingCandidates(tiles, townTile.x, townTile.y, supportRingRadiusForTier(townTile.town?.populationTier))) {
    if (tile.ownerId === playerId && tile.ownershipState === "SETTLED") add(tile);
  }
  return sites;
};

export const townCoinSites = (
  playerId: string,
  townTile: DomainTileState,
  tiles: ReadonlyMap<string, DomainTileState>,
  dormantKeys: ReadonlySet<string> = new Set()
): TownSiteTotals =>
  townSiteTotals(townSitesOfTypes(playerId, townTile, tiles, COIN_SITE_TYPES, dormantKeys), (x, y) => tiles.get(keyFor(x, y))?.resource);

/** The town's Weapons Factories: how many stand there, and what they are worth in plain copies. */
export type TownArsenal = { counts: ArsenalTotals; strength: ArsenalTotals };

const arsenalOf = (sites: readonly BuildingSite[], resourceAt: SiteResourceAt): TownArsenal => {
  const titanium = sites.filter((site) => site.type === "TITANIUM_WEAPONS_FACTORY").length;
  return { counts: { titanium, umbrite: sites.length - titanium }, strength: townArsenalTotals(sites, resourceAt) };
};

export const townArsenal = (
  playerId: string,
  townTile: DomainTileState,
  tiles: ReadonlyMap<string, DomainTileState>
): TownArsenal => arsenalOf(townSitesOfTypes(playerId, townTile, tiles, ARSENAL_SITE_TYPES), (x, y) => tiles.get(keyFor(x, y))?.resource);

const wireTownSitesOfTypes = (
  playerId: string,
  townTile: WireTile,
  tiles: ReadonlyMap<string, WireTile>,
  types: ReadonlySet<string>,
  dormantKeys: ReadonlySet<string> = new Set()
): BuildingSite[] => {
  const sites: BuildingSite[] = [];
  const add = (tile: WireTile): void => {
    if (tile.ownerId !== playerId || tile.ownershipState !== "SETTLED" || dormantKeys.has(keyFor(tile.x, tile.y))) return;
    const structure = parseStructure<{ type?: string; status?: string }>(tile.economicStructureJson);
    if (structure?.status !== "active" || !structure.type || !types.has(structure.type)) return;
    if (tile !== townTile && !wireSupportTileBelongsToTown(tile, townTile.x, townTile.y, playerId, tiles)) return;
    sites.push({ x: tile.x, y: tile.y, type: structure.type });
  };
  add(townTile);
  for (const { tile } of supportRingCandidates(tiles, townTile.x, townTile.y, supportRingRadiusForTier(townTile.townPopulationTier))) add(tile);
  return sites;
};

export const wireTownCoinSites = (
  playerId: string,
  townTile: WireTile,
  tiles: ReadonlyMap<string, WireTile>,
  dormantKeys: ReadonlySet<string> = new Set()
): TownSiteTotals =>
  townSiteTotals(wireTownSitesOfTypes(playerId, townTile, tiles, COIN_SITE_TYPES, dormantKeys), (x, y) => tiles.get(keyFor(x, y))?.resource);

export const wireTownArsenal = (
  playerId: string,
  townTile: WireTile,
  tiles: ReadonlyMap<string, WireTile>,
  dormantKeys: ReadonlySet<string> = new Set()
): TownArsenal => arsenalOf(wireTownSitesOfTypes(playerId, townTile, tiles, ARSENAL_SITE_TYPES, dormantKeys), (x, y) => tiles.get(keyFor(x, y))?.resource);
