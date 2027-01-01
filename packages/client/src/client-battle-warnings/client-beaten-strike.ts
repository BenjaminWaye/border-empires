// A strike on the player that failed hands over the tile it came from. The server sends the defender no combat result for
// it, so when a camp struck an army beside it, lost and fell, nothing said "Camp taken" (six-player playtest 2027-01-01,
// pt-grandparent: "Did I win?").
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { campCoin } from "../client-attack-sheet-notes/client-camp-reward-note.js";
import { noteBattleEnd } from "../client-battle-banner/client-battle-banner.js";
import { battlePlace } from "../client-battle-banner/client-battle-place.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { noteMarchPrize } from "../client-march-summary/client-march-tally.js";
import { recordMusterCombatReport } from "../client-muster-combat-reports/client-muster-combat-reports.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { dismissBattleWarning, type BattleWarningStore } from "./client-battle-warnings.js";

/** A failed strike's tile changes hands this soon after the strike resolves, or it is some other fight. */
const SETTLE_GRACE_MS = 20_000;

type Seen = { ownerId?: Tile["ownerId"] | undefined; ownershipState?: Tile["ownershipState"] | undefined } | undefined;

type Update = { x: number; y: number; combatJson?: string };
/** The client's own state object: reports and march tallies are kept per object. */
type StrikeState = Pick<ClientState, "me" | "domainIds" | "tiles" | "joinSeasonId">;
type BeatenStrike = { x: number; y: number; at: number };

/**
 * The strikes on the player these updates say failed, by the tile each came from. A strike is otherwise known only from
 * its warning, which a page that was stalled or hidden while it ran never counted: the camp then fell without a word
 * (six-player playtest 2027-01-05, pt-predator).
 */
const beatenIn = (updates: readonly Update[], me: string): Map<string, BeatenStrike> => {
  const beaten = new Map<string, BeatenStrike>();
  for (const { x, y, combatJson } of updates) {
    if (!combatJson) continue;
    try {
      const fight = JSON.parse(combatJson) as { defenderOwnerId?: unknown; attackerWon?: unknown; originX?: unknown; originY?: unknown; at?: unknown } | null;
      if (fight?.defenderOwnerId === me && fight.attackerWon === false) beaten.set(`${String(fight.originX)},${String(fight.originY)}`, { x, y, at: typeof fight.at === "number" ? fight.at : 0 });
    } catch {
      // Not a fight this client can read: the strike's warning may still name it.
    }
  }
  return beaten;
};

/** The army that was struck gets the win on its flag, and its march ends on the camp it took. */
const creditFlag = (state: StrikeState, strike: BeatenStrike | undefined, camp: { x: number; y: number }, label: string, coin: number): void => {
  if (!strike || state.tiles.get(`${strike.x},${strike.y}`)?.muster?.ownerId !== state.me) return;
  const flagKey = `${strike.x},${strike.y}`;
  recordMusterCombatReport(state, { commandId: `beaten:${camp.x},${camp.y}:${strike.at}`, target: camp, attackerWon: true, pillagedGold: coin }, flagKey, { title: "Camp taken", detail: "Their attack on your army failed. No losses.", tone: "success" });
  noteMarchPrize(state, flagKey, camp, label);
};

export const announceBeatenStrikes = (
  store: BattleWarningStore,
  state: StrikeState,
  updates: readonly Update[],
  previousAt: (x: number, y: number) => Seen,
  currentOwnerAt: (x: number, y: number) => string | undefined,
  nowMs: number
): void => {
  const { me } = state;
  for (const [key, resolvesAt] of store.strikeOrigins) if (nowMs > resolvesAt + SETTLE_GRACE_MS) store.strikeOrigins.delete(key);
  if (!me || (store.me !== undefined && store.me !== me)) return;
  const beaten = beatenIn(updates, me);
  for (const { x, y } of updates) {
    const previous = previousAt(x, y);
    if ((!store.strikeOrigins.has(`${x},${y}`) && !beaten.has(`${x},${y}`)) || !previous?.ownerId || previous.ownerId === me || currentOwnerAt(x, y) !== me) continue;
    store.strikeOrigins.delete(`${x},${y}`);
    const tile: Tile = { x, y, terrain: "LAND", ownerId: previous.ownerId, ...(previous.ownershipState ? { ownershipState: previous.ownershipState } : {}) };
    const coin = campCoin(state, tile);
    showActionMarker(x, y, coin > 0 ? `Attack beaten · Camp taken · +${coin} coin` : "Attack beaten", nowMs, 0, true);
    if (coin > 0) creditFlag(state, beaten.get(`${x},${y}`), { x, y }, `Camp taken · +${coin} coin`, coin);
    if (coin === 0 || !flagsFillFromRegimentsOnly()) continue;
    // The same "Victory" as a camp the player attacked, in place of the strip above it.
    noteBattleEnd({ x, y, end: "won", place: battlePlace(tile), loss: 0, coin, note: "Their attack failed" }, nowMs);
    if (store.batch?.lostCount === 0) dismissBattleWarning(store);
  }
};
