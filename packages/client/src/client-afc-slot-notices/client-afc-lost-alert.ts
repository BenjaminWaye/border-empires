// A lost AFC gets its own top-line alert (Run 7 playtest, PR 2): it used to reach the player only as a feed line
// and a "took 6 tiles" Chronicle row, so it read as ordinary lost ground. Bad news, so it takes the alert card.
import type { ClientState } from "../client-state/client-state.js";
import { showCaptureAlert } from "../client-alerts/client-alerts.js";
import { AFC_FREE_REBUILD_MESSAGE, holdsTerritoryWithoutAfc, notifyIfLastAfcLost } from "./client-afc-slot-notices.js";

type AfcLostState = Pick<ClientState, "tiles" | "me" | "captureAlert"> & Partial<Pick<ClientState, "offCardAlert">>;
type PushFeed = (message: string, type: string, severity: string) => void;

const tileOf = (key: string): { x: number; y: number } | undefined => {
  const [x, y] = key.split(",").map(Number);
  return x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
};

/** The player's AFC tiles from `keysBefore` that are no longer an AFC the player holds. */
export const lostAfcTiles = (state: Pick<ClientState, "tiles" | "me">, keysBefore: Iterable<string>): Array<{ x: number; y: number }> => {
  const lost: Array<{ x: number; y: number }> = [];
  for (const key of keysBefore) {
    const tile = state.tiles.get(key);
    if (tile?.afc?.ownerId === state.me && tile.ownerId === state.me) continue;
    const at = tile ? { x: tile.x, y: tile.y } : tileOf(key);
    if (at) lost.push(at);
  }
  return lost;
};

/**
 * After a tile update: "Lost your AFC at (x, y)" on the card. A last AFC lost while the player still holds land adds
 * the free-rebuild note (holdsTerritoryWithoutAfc: with no land left there is nothing to rebuild on); any other loss
 * gets a feed line of its own, so it stays on record after the card expires.
 */
export const announceLostAfcs = (state: AfcLostState, keysBefore: Iterable<string>, pushFeed: PushFeed): void => {
  const lost = lostAfcTiles(state, keysBefore);
  const first = lost[0];
  if (!first) return;
  const title = lost.length === 1 ? `Lost your AFC at (${first.x}, ${first.y})` : `Lost ${lost.length} AFCs`;
  const canRebuild = holdsTerritoryWithoutAfc(state);
  if (canRebuild) notifyIfLastAfcLost(state, pushFeed);
  else pushFeed(`${title}.`, "combat", "warn");
  showCaptureAlert(state, title, canRebuild ? AFC_FREE_REBUILD_MESSAGE : "", "error", undefined, first);
};
