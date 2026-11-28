// The requester's snapshot as an AI weighs an offer: the gateway's cached
// subscription snapshot (or a fresh subscribe), with coin and spare supply
// replaced by the simulation's current holdings (GetPlayerTradeHoldings).
//
// The cached snapshot is taken at login. Player updates are forwarded to the
// socket and never written back into it, so its coin is whatever the player
// held when they logged in. First-15 r2 (pt-diplomat): an AI declined "wants
// about 3 coin more than you can offer" to a player holding 10 coin, and the
// refusal started a 30-minute re-offer cooldown. A failed or missing live read
// falls back to the cached snapshot, counted so a silent fallback shows up.
import type { DiplomacyGoods } from "@border-empires/shared";

import type { PlayerTradeHoldingsResult } from "../sim-client/sim-client-trade-holdings.js";

type HoldingsSnapshot = { player?: { gold?: number; resourceTradeHoldings?: DiplomacyGoods["resources"] } | undefined };

export const requesterLiveHoldingsDiagnostics = { liveReads: 0, fallbacks: 0 };

export const createLiveRequesterSnapshot = <S extends HoldingsSnapshot>(deps: {
  snapshot: (playerId: string) => Promise<S | undefined>;
  liveHoldings: (playerId: string) => Promise<PlayerTradeHoldingsResult | undefined>;
  onFallback?: (playerId: string, reason: string) => void;
}): ((playerId: string) => Promise<S | undefined>) =>
  async (playerId) => {
    const [snapshot, live] = await Promise.all([
      deps.snapshot(playerId),
      // A sim client without the read (or one that throws) is a fallback, not a failed offer.
      Promise.resolve()
        .then(() => deps.liveHoldings(playerId))
        .then((held) => ({ held }), (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }))
    ]);
    if (!snapshot?.player) return snapshot;
    if (!("held" in live) || !live.held) {
      requesterLiveHoldingsDiagnostics.fallbacks += 1;
      deps.onFallback?.(playerId, "error" in live ? live.error : "not found");
      return snapshot;
    }
    requesterLiveHoldingsDiagnostics.liveReads += 1;
    // A copy: the cached snapshot is shared with every other reader.
    const { resourceTradeHoldings: _stale, ...player } = snapshot.player;
    return {
      ...snapshot,
      player: { ...player, gold: live.held.gold, ...(live.held.resourceTradeHoldings ? { resourceTradeHoldings: live.held.resourceTradeHoldings } : {}) }
    };
  };
