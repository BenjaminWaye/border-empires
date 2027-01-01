// A strike on the player that failed hands over the tile it came from. The server sends the defender no combat result for
// it, so when a camp struck an army beside it, lost and fell, nothing said "Camp taken" (six-player playtest 2027-01-01,
// pt-grandparent: "Did I win?").
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { isPlanetaryDefenseCampTile } from "../client-planetary-defense-style.js";
import type { BattleWarningStore } from "./client-battle-warnings.js";

/** A failed strike's tile changes hands this soon after the strike resolves, or it is some other fight. */
const SETTLE_GRACE_MS = 20_000;

type Seen = { ownerId?: string | undefined; ownershipState?: string | undefined } | undefined;

export const announceBeatenStrikes = (
  store: BattleWarningStore,
  me: string | undefined,
  updates: ReadonlyArray<{ x: number; y: number }>,
  previousAt: (x: number, y: number) => Seen,
  currentOwnerAt: (x: number, y: number) => string | undefined,
  nowMs: number
): void => {
  for (const [key, resolvesAt] of store.strikeOrigins) if (nowMs > resolvesAt + SETTLE_GRACE_MS) store.strikeOrigins.delete(key);
  if (!me || store.me !== me) return;
  for (const { x, y } of updates) {
    const previous = previousAt(x, y);
    if (!store.strikeOrigins.has(`${x},${y}`) || !previous?.ownerId || previous.ownerId === me || currentOwnerAt(x, y) !== me) continue;
    store.strikeOrigins.delete(`${x},${y}`);
    showActionMarker(x, y, isPlanetaryDefenseCampTile({ ownerId: previous.ownerId, ownershipState: previous.ownershipState ?? null }) ? "Attack beaten · Camp taken" : "Attack beaten", nowMs, 0, true);
  }
};
