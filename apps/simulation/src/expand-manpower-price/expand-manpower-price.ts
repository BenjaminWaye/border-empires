import type { DomainTileState } from "@border-empires/game-domain";
import { expandManpowerCostAt, type ExpandPriceAnchor } from "@border-empires/shared";
import { multiplicativeEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";

/** The techs and AFC picks (domain ids) that can change EXPAND's price. */
export type ExpandPricingPlayer = {
  techIds?: Iterable<string> | undefined;
  domainIds?: Iterable<string> | undefined;
};

/** Scales EXPAND's distance surcharge (Expansion Doctrine, AFC Dominion IV, halves it). */
export const expandDistanceCostMultForPlayer = (player: ExpandPricingPlayer): number =>
  multiplicativeEffectForPlayer({ techIds: player.techIds ?? [], domainIds: player.domainIds }, "expandDistanceCostMult");

/**
 * The manpower an EXPAND onto (x, y) costs this player: the base price within
 * 3 tiles of their nearest settled town, AFC or dock, +5 a tile beyond
 * (expand-manpower-cost.ts), the surcharge scaled by Expansion Doctrine.
 *
 * The runtime charges this, the client is shown this (it gets the same
 * anchors and multiplier on PLAYER_UPDATE) and the AI planners judge EXPAND
 * against it, so all of them must price through this one rule.
 */
export const expandManpowerPriceAt = (
  player: ExpandPricingPlayer,
  anchors: Iterable<ExpandPriceAnchor>,
  x: number,
  y: number
): number => expandManpowerCostAt(x, y, anchors, expandDistanceCostMultForPlayer(player));

export type ExpandPriceAnchorSources = {
  townTileKeys: Iterable<string>;
  afcTileKeys: Iterable<string>;
  docks: ReadonlyArray<{ tileKey: string }>;
  tiles: ReadonlyMap<string, Pick<DomainTileState, "x" | "y" | "ownerId" | "ownershipState">>;
};

/**
 * This player's home anchors for EXPAND pricing: their SETTLED town, AFC and
 * dock tiles, gated like reach anchors (runtime-reach-anchors.ts) so a
 * captured-but-unsettled town or dock is not home yet. Relay Beacons are not
 * home (owner decision 2026-12-05). Cost: towns + AFCs + every dock in the
 * world (hundreds at most), per call.
 */
export const expandPriceAnchorsForPlayer = (playerId: string, sources: ExpandPriceAnchorSources): ExpandPriceAnchor[] => {
  const anchors: ExpandPriceAnchor[] = [];
  const add = (tileKey: string): void => {
    const tile = sources.tiles.get(tileKey);
    if (tile && tile.ownerId === playerId && tile.ownershipState === "SETTLED") anchors.push({ x: tile.x, y: tile.y });
  };
  for (const key of sources.townTileKeys) add(key);
  for (const key of sources.afcTileKeys) add(key);
  for (const dock of sources.docks) add(dock.tileKey);
  return anchors;
};
