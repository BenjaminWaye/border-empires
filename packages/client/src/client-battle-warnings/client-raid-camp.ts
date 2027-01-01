// The camp a raid came from. One raided a town from half under its nameplate, and the player saw "Under attack" four
// times over five minutes before finding it (six-player playtest 2027-01-01, pt-warlord). The warning names it and its
// tap goes there, where Attack is.
import { wrappedChebyshevDistance } from "@border-empires/shared";
import { isPlanetaryDefenseCampTile, isPlanetaryDefenseOwnerId } from "../client-planetary-defense-style.js";
import type { ClientState } from "../client-state/client-state.js";

type Point = { x: number; y: number };
/** Further than this, a camp is not the one behind the raid. */
const RAID_CAMP_TILES = 15;

const nearestCamp = (tiles: ClientState["tiles"], at: Point): Point | undefined => {
  let best: { at: Point; distance: number } | undefined;
  for (const tile of tiles.values()) {
    if (!isPlanetaryDefenseCampTile(tile)) continue;
    const distance = wrappedChebyshevDistance(tile.x, tile.y, at.x, at.y);
    if (distance <= RAID_CAMP_TILES && (!best || distance < best.distance)) best = { at: { x: tile.x, y: tile.y }, distance };
  }
  return best?.at;
};

/** Looks over the map once per raided tile, since the banner is redrawn every frame. */
export const createRaidCampFinder = (): ((state: Pick<ClientState, "tiles">, attackerId: string | undefined, at: Point) => Point | undefined) => {
  let found: { key: string; camp: Point | undefined } | undefined;
  return (state, attackerId, at) => {
    if (!isPlanetaryDefenseOwnerId(attackerId)) return undefined;
    const key = `${at.x},${at.y}`;
    // Taken meanwhile: look again.
    if (found?.key !== key || (found.camp && !isPlanetaryDefenseCampTile(state.tiles.get(`${found.camp.x},${found.camp.y}`)))) found = { key, camp: nearestCamp(state.tiles, at) };
    return found.camp;
  };
};
