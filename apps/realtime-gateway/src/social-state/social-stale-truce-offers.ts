// Truce offers whose truce changed under them. An offer is worded and priced as
// an extension or a new truce when it is made (truceOfferIsStale); once the
// truce lapses, is broken or a Court armistice starts, it can never be accepted.
// Run 7 playtest: such offers sat in Sent ("waiting 167h") and blocked a fresh
// offer with "offer already pending". Every social-state sweep now withdraws
// them and tells the sender; offers being paid out or refunded are left to
// their settlement, which refuses and refunds a stale one.
import { truceOfferIsStale } from "./social-truce-extension.js";
import { activeTruceBetween, type SocialActiveTruce, type SocialStateSink, type SocialTruceRequest } from "./social-state-types.js";

export type StaleTruceOfferDrop = { requestId: string; fromPlayerId: string; toPlayerId: string; extendsTruce: boolean };

export type StaleTruceOfferDropperDeps = {
  now: () => number;
  truceRequests: Map<string, SocialTruceRequest>;
  trucesByPair: Map<string, SocialActiveTruce>;
  settlingRequestIds: ReadonlySet<string>;
  sink: Pick<SocialStateSink, "deleteTruceRequest"> | undefined;
  /** Players whose clients must refresh (flushed by takeStaleOfferSync). */
  stalePlayerIds: Set<string>;
  /** Each sender's lines, joined, sent with that flush; bounded by players and emptied on every flush. */
  noticeByPlayerId: Map<string, string>;
  /** Counter hook: one call per withdrawn offer. */
  onDropped?: ((drop: StaleTruceOfferDrop) => void) | undefined;
};

/** The sender's line. It names the ended truce too, since an announcement replaces the client's own "truce has ended" line. */
export const staleTruceOfferNotice = (request: Pick<SocialTruceRequest, "toName" | "toPlayerId" | "extendsTruce">): string => {
  const other = request.toName ?? request.toPlayerId;
  return request.extendsTruce
    ? `Your truce with ${other} ended; your extension offer was withdrawn.`
    : `Your truce offer to ${other} was withdrawn: a truce is already running.`;
};

/** An offer being paid out or refunded runs to the end of its settlement. */
export const truceOfferIsSettling = (request: SocialTruceRequest, settlingRequestIds: ReadonlySet<string>): boolean =>
  Boolean(request.settlementPhase) || settlingRequestIds.has(request.id);

/** Withdraws every stale, unsettled truce offer; returns how many it removed. */
export const createStaleTruceOfferDropper = (deps: StaleTruceOfferDropperDeps): (() => number) => () => {
  let dropped = 0;
  for (const [requestId, request] of deps.truceRequests) {
    if (truceOfferIsSettling(request, deps.settlingRequestIds)) continue;
    const running = activeTruceBetween(request.fromPlayerId, request.toPlayerId, deps.trucesByPair, deps.now());
    if (!truceOfferIsStale(request, running)) continue;
    deps.truceRequests.delete(requestId);
    deps.sink?.deleteTruceRequest(requestId);
    deps.stalePlayerIds.add(request.fromPlayerId).add(request.toPlayerId);
    const earlier = deps.noticeByPlayerId.get(request.fromPlayerId);
    deps.noticeByPlayerId.set(request.fromPlayerId, `${earlier ? `${earlier} ` : ""}${staleTruceOfferNotice(request)}`);
    deps.onDropped?.({ requestId, fromPlayerId: request.fromPlayerId, toPlayerId: request.toPlayerId, extendsTruce: Boolean(request.extendsTruce) });
    dropped += 1;
  }
  return dropped;
};

/**
 * The offer that stops a new one between the pair, if any. One stuck refunding
 * doesn't: it can no longer become a truce, and its refund closes it. One still
 * being paid does: it may yet succeed, and a second offer could charge the pair twice.
 */
export const pendingTruceOfferBetween = (
  requests: Iterable<SocialTruceRequest>,
  playerAId: string,
  playerBId: string
): SocialTruceRequest | undefined => {
  for (const request of requests) {
    if (request.settlementPhase === "refunding") continue;
    const between = (request.fromPlayerId === playerAId && request.toPlayerId === playerBId)
      || (request.fromPlayerId === playerBId && request.toPlayerId === playerAId);
    if (between) return request;
  }
  return undefined;
};
