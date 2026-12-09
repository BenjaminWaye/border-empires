import { type SocialActionResult, type SocialActiveTruce, type SocialPlayerRecord, type SocialStateSink, type SocialTruceRequest } from "./social-state-types.js";

// A fealty bond already keeps the peace, so Houses bound by oath have no truce
// to sign, extend or run (player report 2026-12-09: a vassal sworn for a week
// still sent a truce offer every day, and accepting it worked).

export const TRUCE_BONDED: SocialActionResult = { ok: false, code: "TRUCE_BONDED", message: "you are bound by fealty; no truce is needed" };

export const bondedTruceError = (actor: SocialPlayerRecord, targetId: string): SocialActionResult | undefined =>
  actor.allies.has(targetId) ? TRUCE_BONDED : undefined;

type BondedTruceState = {
  playersById: ReadonlyMap<string, SocialPlayerRecord>;
  truceRequests: Map<string, SocialTruceRequest>;
  trucesByPair: Map<string, SocialActiveTruce>;
  settlingRequestIds: ReadonlySet<string>;
  sink: Pick<SocialStateSink, "deleteTruceRequest" | "removeActiveTruce"> | undefined;
  /** Players whose clients must refresh (flushed by the maintenance tick). */
  stalePlayerIds: Set<string>;
  onTruceEnded: (truce: SocialActiveTruce) => void;
};

const bonded = (playersById: ReadonlyMap<string, SocialPlayerRecord>, a: string, b: string): boolean =>
  Boolean(playersById.get(a)?.allies.has(b));

/**
 * Drops truce offers and running truces between Houses bound by fealty: ones
 * that predate the bond, and ones saved before truces were refused between
 * bonded Houses. An offer mid-settlement is left to finish. Returns how many it dropped.
 */
export const dropBondedTruces = (state: BondedTruceState): number => {
  let dropped = 0;
  for (const [requestId, request] of state.truceRequests) {
    if (request.settlementPhase || state.settlingRequestIds.has(requestId)) continue;
    if (!bonded(state.playersById, request.fromPlayerId, request.toPlayerId)) continue;
    state.truceRequests.delete(requestId);
    state.sink?.deleteTruceRequest(requestId);
    state.stalePlayerIds.add(request.fromPlayerId).add(request.toPlayerId);
    dropped += 1;
  }
  for (const [key, truce] of state.trucesByPair) {
    if (!bonded(state.playersById, truce.playerAId, truce.playerBId)) continue;
    state.trucesByPair.delete(key);
    state.sink?.removeActiveTruce(truce.playerAId, truce.playerBId);
    state.stalePlayerIds.add(truce.playerAId).add(truce.playerBId);
    state.onTruceEnded(truce);
    dropped += 1;
  }
  return dropped;
};
