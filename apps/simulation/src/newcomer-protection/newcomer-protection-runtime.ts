import type { DomainTileState } from "@border-empires/game-domain";
import { NEWCOMER_PROTECTION_MS, isNewcomerProtected, newcomerProtectedUntil } from "@border-empires/shared";

type Tiles = ReadonlyMap<string, DomainTileState>;
type NewcomerAfc = Pick<NonNullable<DomainTileState["afc"]>, "newcomerProtection">;

/** What a landing AFC carries: protection on a human player's first landing of the season, nothing on a redeploy or an AI House's. */
export const landingProtection = (player: { id: string; isAi: boolean; redeploys?: number | undefined }, firstLanding: boolean, nowMs: number): NewcomerAfc =>
  player.isAi || !firstLanding || (player.redeploys ?? 0) > 0 ? {} : { newcomerProtection: { ownerId: player.id, until: nowMs + NEWCOMER_PROTECTION_MS } };

/**
 * The first town a protected House garrisons shares its AFC's protection, to the same moment. Called on every tile
 * write; anything but a town becoming garrisoned returns at once.
 */
export const withNewcomerTownProtection = (
  previous: DomainTileState | undefined,
  next: DomainTileState,
  tiles: Tiles,
  owned: (playerId: string) => { ownedAfcTileKeys: Iterable<string>; ownedTownTierByTile: ReadonlyMap<string, unknown> },
  nowMs: number
): DomainTileState => {
  if (!next.town || !next.ownerId || next.ownershipState !== "SETTLED") return next;
  if (previous?.ownerId === next.ownerId && previous.ownershipState === "SETTLED") return next;
  const held = owned(next.ownerId);
  for (const key of held.ownedTownTierByTile.keys()) {
    const other = tiles.get(key);
    if (other && (other.x !== next.x || other.y !== next.y) && other.ownershipState === "SETTLED") return next;
  }
  for (const key of held.ownedAfcTileKeys) {
    const until = newcomerProtectedUntil(tiles.get(key) ?? {}, nowMs);
    if (until !== undefined) return { ...next, town: { ...next.town, newcomerProtection: { ownerId: next.ownerId, until } } };
  }
  return next;
};

/** The House attacked another: its towns and AFCs lose their protection. Returns the tiles written. */
export const endNewcomerProtection = (
  tileKeys: Iterable<string>,
  tiles: Tiles,
  nowMs: number,
  write: (tileKey: string, tile: DomainTileState) => void
): DomainTileState[] => {
  const ended: DomainTileState[] = [];
  for (const key of [...tileKeys]) {
    const tile = tiles.get(key);
    if (!tile || !isNewcomerProtected(tile, nowMs)) continue;
    const next: DomainTileState = { ...tile };
    if (tile.town) {
      const { newcomerProtection: _town, ...town } = tile.town;
      next.town = town;
    }
    if (tile.afc) {
      const { newcomerProtection: _afc, ...afc } = tile.afc;
      next.afc = afc;
    }
    write(key, next);
    ended.push(tiles.get(key) ?? next);
  }
  return ended;
};
