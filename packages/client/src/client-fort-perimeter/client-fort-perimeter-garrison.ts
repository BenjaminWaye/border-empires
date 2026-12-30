import { FORT_PERIMETER_BY_VARIANT, WORLD_HEIGHT, WORLD_WIDTH, type FortVariant } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

/**
 * What a finished fort goes on to spend: the server garrisons the plain land you hold inside its perimeter, whatever
 * the auto-garrison switches say (fort-perimeter-auto-settle.ts). A "free" Fort drained about 200 manpower a player
 * was saving, unannounced (fast playtest run 13, pt-grandparent). Undefined when nothing around it waits.
 */
export const fortPerimeterGarrisonText = (
  state: Pick<ClientState, "tiles" | "me" | "settleManpowerCost">,
  tile: Pick<Tile, "x" | "y">,
  variant: FortVariant
): string | undefined => {
  const { radius } = FORT_PERIMETER_BY_VARIANT[variant];
  let waiting = 0;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const at = state.tiles.get(`${(tile.x + dx + WORLD_WIDTH) % WORLD_WIDTH},${(tile.y + dy + WORLD_HEIGHT) % WORLD_HEIGHT}`);
      if (at?.ownerId === state.me && at.ownershipState === "FRONTIER" && !at.town && !at.dockId && !at.resource) waiting += 1;
    }
  }
  if (waiting === 0) return undefined;
  return `then garrisons ${waiting} ${waiting === 1 ? "tile" : "tiles"} around it (${Math.round(waiting * state.settleManpowerCost)} manpower)`;
};
