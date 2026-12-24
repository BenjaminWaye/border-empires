import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

export const findNearestBarbarian = (
  cx: number,
  cy: number,
  radius: number,
  state: Pick<ClientState, "tiles">,
  keyFor: (x: number, y: number) => string
): { x: number; y: number } | undefined => {
  for (let r = 0; r <= radius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = wrapX(cx + dx, WORLD_WIDTH);
        const y = wrapY(cy + dy, WORLD_HEIGHT);
        const tile = state.tiles.get(keyFor(x, y));
        if (tile?.ownerId === "barbarian-1") return { x, y };
      }
    }
  }
  return undefined;
};
