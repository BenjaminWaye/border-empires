// What a march could lose. A fight beaten back costs the tile it launched from, and the march picks that tile itself,
// so its sheet named none: a player lost an Ancillary Depot to a warning that never mentioned it (fix check
// 2026-12-24). A fight launches from land next to its target, so the player's own buildings there are the ones at stake.
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import type { ClientState } from "../client-state/client-state.js";
import { structureLabelForRemoval } from "../client-structure-time-labels/client-structure-time-labels.js";
import { launchTileHeldByFort, MARCH_LAUNCH_TILE_RISK } from "./client-launch-tile-risk.js";

type Point = { x: number; y: number };

/** The town, AFC or building a lost tile takes with it; undefined on bare land. */
const stakeOnTile = (tile: Tile): string | undefined => {
  if (tile.town) return tile.town.name || "your town";
  return tile.afc ? "your AFC" : structureLabelForRemoval(tile)?.label;
};

/** The march warning, naming the first building at stake and counting the rest. Towns and AFCs come first. */
export const marchLaunchTileRisk = (
  state: Pick<ClientState, "tiles" | "me">,
  fightTiles: readonly Point[],
  keyFor: (x: number, y: number) => string,
  nowMs = Date.now()
): string => {
  const atStake = new Map<string, { label: string; tile: Tile }>();
  for (const fight of fightTiles) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const key = keyFor(wrapX(fight.x + dx, WORLD_WIDTH), wrapY(fight.y + dy, WORLD_HEIGHT));
        const tile = state.tiles.get(key);
        if (!tile || tile.ownerId !== state.me || launchTileHeldByFort(tile, nowMs)) continue;
        const label = stakeOnTile(tile);
        if (label) atStake.set(key, { label, tile });
      }
    }
  }
  const stakes = [...atStake.values()];
  const first = stakes.find(({ tile }) => tile.town || tile.afc) ?? stakes[0];
  if (!first) return MARCH_LAUNCH_TILE_RISK;
  const more = stakes.length > 1 ? ` and ${stakes.length - 1} more` : "";
  return `${MARCH_LAUNCH_TILE_RISK}\nCould lose ${first.label} (${first.tile.x}, ${first.tile.y})${more}`;
};
