import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import { withTimeout } from "../promise-timeout.js";

const SEED_JOINED_PLAYER_TIMEOUT_MS = 4_000;

export type SeedJoinedPlayerDeps = {
  playerSubscriptions: {
    snapshotForPlayer: (playerId: string) => PlayerSubscriptionSnapshot | undefined;
    updateSnapshot: (playerId: string, updater: (snapshot: PlayerSubscriptionSnapshot) => PlayerSubscriptionSnapshot) => void;
  };
  subscribePlayer: (playerId: string, subscriptionKey?: string) => Promise<PlayerSubscriptionSnapshot>;
  recordGatewayEvent: (level: "info" | "warn" | "error", event: string, payload: Record<string, unknown>) => void;
};

/**
 * Login subscribes before JOIN_SEASON, so a newcomer's cached snapshot has no `player`. Live updates only patch an
 * existing one (applyPlayerMessageToSnapshot), so for the whole first session their technologies and AFC upgrades
 * were missing from attack odds, truce prices and AI Houses' answers. Fetches the player once, right after the join.
 * Best-effort: a failure is recorded and the join goes on.
 */
export const seedJoinedPlayer = async (deps: SeedJoinedPlayerDeps, playerId: string): Promise<void> => {
  const cached = deps.playerSubscriptions.snapshotForPlayer(playerId);
  if (!cached || cached.player) return;
  try {
    const fresh = await withTimeout(
      deps.subscribePlayer(playerId, JSON.stringify({ mode: "bootstrap-only", emitBootstrapEvent: false, trigger: "gateway_join_season" })),
      SEED_JOINED_PLAYER_TIMEOUT_MS,
      "join season player"
    );
    const { player } = fresh;
    deps.recordGatewayEvent(player ? "info" : "warn", "gateway_join_season_player_seeded", { playerId, hasPlayerPayload: Boolean(player) });
    if (player) deps.playerSubscriptions.updateSnapshot(playerId, (snapshot) => (snapshot.player ? snapshot : { ...snapshot, player }));
  } catch (error) {
    deps.recordGatewayEvent("warn", "gateway_join_season_player_seed_failed", { playerId, error: error instanceof Error ? error.message : String(error) });
  }
};
