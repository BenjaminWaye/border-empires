import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";

import { fallbackInitialStateFromSeed, type SimulationSeedProfile } from "../seed-fallback.js";

const emptyInitialState = (playerId: string): PlayerSubscriptionSnapshot => ({
  playerId,
  tiles: []
});

const hasAuthoritativeBootstrapData = (snapshot: PlayerSubscriptionSnapshot | undefined): snapshot is PlayerSubscriptionSnapshot =>
  Boolean(snapshot && (snapshot.tiles.length > 0 || snapshot.player || snapshot.worldStatus));

export const resolveInitialState = ({
  playerId,
  authoritativeSnapshot,
  cachedSnapshot,
  simulationSeedProfile,
  allowCachedSnapshotFallback,
  allowSeedFallback
}: {
  playerId: string;
  authoritativeSnapshot: PlayerSubscriptionSnapshot | undefined;
  cachedSnapshot: PlayerSubscriptionSnapshot | undefined;
  simulationSeedProfile: SimulationSeedProfile;
  allowCachedSnapshotFallback: boolean;
  allowSeedFallback: boolean;
}): PlayerSubscriptionSnapshot => {
  if (hasAuthoritativeBootstrapData(authoritativeSnapshot)) return authoritativeSnapshot;
  if (allowCachedSnapshotFallback && hasAuthoritativeBootstrapData(cachedSnapshot)) return cachedSnapshot;
  if (allowSeedFallback) return fallbackInitialStateFromSeed(playerId, simulationSeedProfile);
  return emptyInitialState(playerId);
};

/**
 * Refreshes from the live subscribe cache the fields that go stale during a slow bootstrap_subscribe: tiles (else
 * EXPAND_TARGET_OWNED), and landless with its cause. A House knocked out after its bootstrap reply was built would
 * otherwise sign in with an explicit landless:false, and a landless House gets no later update to correct it, so
 * the map waited on land that never loads ("Map sync stalled", playtest run 6). Only these fields are swapped: the
 * live cache never sets includeWorldStatus, so swapping the whole object would blank worldStatus/leaderboard.
 */
export const withLiveSubscribeRefresh = (
  initialState: PlayerSubscriptionSnapshot,
  live: PlayerSubscriptionSnapshot | undefined
): PlayerSubscriptionSnapshot => {
  if (!live) return initialState;
  const landless = live.player?.landless;
  if (!initialState.player || typeof landless !== "boolean") return { ...initialState, tiles: live.tiles };
  return { ...initialState, tiles: live.tiles, player: { ...initialState.player, landless, landlessCause: live.player?.landlessCause ?? {} } };
};
