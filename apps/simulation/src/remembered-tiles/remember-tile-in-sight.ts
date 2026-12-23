import type { DomainTileState } from "@border-empires/game-domain";
import { isAiControlledActor } from "../runtime-player-factory.js";
import type { RememberedTilesStore } from "./remembered-tiles-store.js";

/** Remembers a tile a human viewer can see right now (RememberedTilesStore.rememberInSight). AI Houses keep no fog memory. */
export const rememberTileInSight = (
  rememberedTiles: Pick<RememberedTilesStore, "rememberInSight">,
  state: { tiles: ReadonlyMap<string, DomainTileState>; players: ReadonlyMap<string, { isAi?: boolean | undefined }> },
  viewerId: string,
  tileKey: string
): void => {
  const viewer = state.players.get(viewerId);
  const tile = state.tiles.get(tileKey);
  if (viewer && tile && !isAiControlledActor(viewerId, viewer.isAi)) rememberedTiles.rememberInSight(viewerId, tile);
};
