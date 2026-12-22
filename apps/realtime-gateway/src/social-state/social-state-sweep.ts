import { OFFER_EXPIRED_COOLDOWN_MS } from "./social-offer-cooldowns.js";
import type { SocialActiveTruce, SocialCompletedAllianceBreak, SocialStateSink, SocialTruceRequest } from "./social-state-types.js";

type SocialSweepDependencies = {
  now: () => number;
  sink: Pick<SocialStateSink, "pruneExpired"> | undefined;
  truceRequests: Map<string, SocialTruceRequest>;
  trucesByPair: Map<string, SocialActiveTruce>;
  completedAllianceBreaks: Map<string, SocialCompletedAllianceBreak>;
  truceLockoutUntilByPlayerId: Map<string, number>;
  /** Offers the simulation is paying out right now; they finish even past their expiry. */
  settlingRequestIds: ReadonlySet<string>;
  /** Players whose clients must refresh (flushed by the maintenance tick). */
  staleOfferPlayerIds: Set<string>;
  startExpiredOfferCooldown: (fromPlayerId: string, toPlayerId: string, durationMs: number) => void;
  /** Chronicle row for a truce offer that ran out unanswered. */
  onTruceOfferExpired: (request: SocialTruceRequest) => void;
  /** Chronicle row for a truce that ran out. */
  onTruceEnded: (truce: SocialActiveTruce) => void;
  /** Further sweeps (offer cooldowns, bonded truces); each returns true when it removed something. */
  extraSweeps: ReadonlyArray<() => boolean>;
};

/** Builds the sweep every social operation runs first: drops whatever has expired, then persists the prune. */
export const createSocialSweep = (deps: SocialSweepDependencies): (() => void) => () => {
  const current = deps.now();
  let pruned = false;
  for (const [requestId, request] of deps.truceRequests) {
    if (request.expiresAt <= current && !request.settlementPhase && !deps.settlingRequestIds.has(requestId)) {
      deps.truceRequests.delete(requestId);
      deps.onTruceOfferExpired(request);
      deps.startExpiredOfferCooldown(request.fromPlayerId, request.toPlayerId, OFFER_EXPIRED_COOLDOWN_MS);
      deps.staleOfferPlayerIds.add(request.fromPlayerId).add(request.toPlayerId);
      pruned = true;
    }
  }
  for (const [key, truce] of deps.trucesByPair) {
    if (truce.endsAt <= current) {
      deps.trucesByPair.delete(key);
      // Chronicle row for both sides, and a TRUCE_UPDATE on the next maintenance flush so their clients drop it.
      deps.onTruceEnded(truce);
      deps.staleOfferPlayerIds.add(truce.playerAId).add(truce.playerBId);
      pruned = true;
    }
  }
  for (const [key, notice] of deps.completedAllianceBreaks) {
    if (notice.notificationExpiresAt <= current) {
      deps.completedAllianceBreaks.delete(key);
      pruned = true;
    }
  }
  for (const [playerId, lockoutUntil] of deps.truceLockoutUntilByPlayerId) {
    if (lockoutUntil <= current) {
      deps.truceLockoutUntilByPlayerId.delete(playerId);
      pruned = true;
    }
  }
  for (const sweep of deps.extraSweeps) if (sweep()) pruned = true;
  if (pruned) deps.sink?.pruneExpired(current);
};
