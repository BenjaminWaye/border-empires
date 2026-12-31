import { applySeasonVictorySnapshot } from "../client-alerts/client-alerts.js";
import { observeOwnRank } from "../client-rank-notice/client-rank-notice.js";
import type { ClientState } from "../client-state/client-state.js";
import type { SeasonStatsView } from "../client-types.js";

/** GLOBAL_STATUS_UPDATE: the live standings push. */
export const applyGlobalStatusUpdate = (state: ClientState, msg: Record<string, unknown>, nowMs: number = Date.now()): void => {
  state.leaderboard = (msg.leaderboard as typeof state.leaderboard) ?? state.leaderboard;
  observeOwnRank(state, nowMs);
  applySeasonVictorySnapshot(state, msg.seasonVictory as typeof state.seasonVictory | undefined, msg.seasonWinner as typeof state.seasonWinner, state.me);
  if (typeof msg.acceptLatencyP95Ms === "number") state.bridgeDebugAcceptLatencyP95Ms = msg.acceptLatencyP95Ms;
  if (msg.seasonStats) state.seasonStats = msg.seasonStats as SeasonStatsView;
  if (Array.isArray(msg.scoreHistory)) state.seasonScoreHistory = msg.scoreHistory as typeof state.seasonScoreHistory;
};
