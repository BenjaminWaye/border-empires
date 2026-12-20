// A lost AFC gets its own top-line alert (Run 7 playtest, PR 2): it used to reach the player only as a feed line
// and a "took 6 tiles" Chronicle row, so it read as ordinary lost ground. Bad news, so it takes the alert card.
import type { ClientState } from "../client-state/client-state.js";
import { showCaptureAlert } from "../client-alerts/client-alerts.js";
import { AFC_FREE_REBUILD_MESSAGE, holdsTerritoryWithoutAfc } from "./client-afc-slot-notices.js";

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

const coords = (at: { x: number; y: number }): string => `(${at.x}, ${at.y})`;

/** "Lost your AFC at (1, 2)", "Lost your AFCs at (1, 2), (3, 4)", or the first plus "and N more" past three. */
export const lostAfcTitle = (lost: ReadonlyArray<{ x: number; y: number }>): string => {
  const [first] = lost;
  if (!first) return "";
  if (lost.length === 1) return `Lost your AFC at ${coords(first)}`;
  if (lost.length <= 3) return `Lost your AFCs at ${lost.map(coords).join(", ")}`;
  return `Lost your AFCs at ${coords(first)} and ${lost.length - 1} more`;
};

/**
 * After a tile update: the lost AFC on the card and as a feed line that keeps its coordinates after the card
 * expires. A last AFC lost while the player still holds land adds the free-rebuild note (holdsTerritoryWithoutAfc:
 * with no land left there is nothing to rebuild on).
 */
export const announceLostAfcs = (state: AfcLostState, keysBefore: Iterable<string>, pushFeed: PushFeed): void => {
  const lost = lostAfcTiles(state, keysBefore);
  const first = lost[0];
  if (!first) return;
  const title = lostAfcTitle(lost);
  const detail = holdsTerritoryWithoutAfc(state) ? AFC_FREE_REBUILD_MESSAGE : "";
  pushFeed(detail ? `${title}. ${detail}` : `${title}.`, "combat", "warn");
  showCaptureAlert(state, title, detail, "error", undefined, first);
};
