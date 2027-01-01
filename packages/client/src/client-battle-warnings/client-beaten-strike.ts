// A strike on the player that failed hands over the tile it came from. The server sends the defender no combat result for
// it, so when a camp struck an army beside it, lost and fell, nothing said "Camp taken" (six-player playtest 2027-01-01,
// pt-grandparent: "Did I win?").
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { campCoin } from "../client-attack-sheet-notes/client-camp-reward-note.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import type { BattleWarningStore } from "./client-battle-warnings.js";

/** A failed strike's tile changes hands this soon after the strike resolves, or it is some other fight. */
const SETTLE_GRACE_MS = 20_000;

type Seen = { ownerId?: Tile["ownerId"] | undefined; ownershipState?: Tile["ownershipState"] | undefined } | undefined;

export const announceBeatenStrikes = (
  store: BattleWarningStore,
  state: Pick<ClientState, "me" | "domainIds">,
  updates: ReadonlyArray<{ x: number; y: number }>,
  previousAt: (x: number, y: number) => Seen,
  currentOwnerAt: (x: number, y: number) => string | undefined,
  nowMs: number
): void => {
  const { me } = state;
  for (const [key, resolvesAt] of store.strikeOrigins) if (nowMs > resolvesAt + SETTLE_GRACE_MS) store.strikeOrigins.delete(key);
  if (!me || store.me !== me) return;
  for (const { x, y } of updates) {
    const previous = previousAt(x, y);
    if (!store.strikeOrigins.has(`${x},${y}`) || !previous?.ownerId || previous.ownerId === me || currentOwnerAt(x, y) !== me) continue;
    store.strikeOrigins.delete(`${x},${y}`);
    const coin = campCoin(state, { ownerId: previous.ownerId, ...(previous.ownershipState ? { ownershipState: previous.ownershipState } : {}) });
    showActionMarker(x, y, coin > 0 ? `Attack beaten · Camp taken · +${coin} coin` : "Attack beaten", nowMs, 0, true);
  }
};
