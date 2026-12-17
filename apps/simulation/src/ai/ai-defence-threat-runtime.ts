// Attaches the defence threat (ai-defence-threat.ts) to every exported AI
// planner player view. Records won ATTACKs from the runtime event stream so
// "is attacking" survives between exports; "can hit harder" comes from the
// hostileNeighbours the export already carries.
import type { SimulationEvent } from "@border-empires/sim-protocol";

import { borderOwnerScanTruncatedTotal, createRecentAttackTracker, defenceThreatFor, type RecentAttackTracker } from "./ai-defence-threat.js";
import type { AiProducerRuntime } from "./ai-victory-standings.js";
import type { PlannerPlayerView } from "./planner-world-view.js";

export type DefenceThreatMetrics = {
  setSimAiDefenceThreatened: (playerId: string, threatened: boolean) => void;
  setSimAiRecentAttackTracker: (size: number, evictions: number, borderScanTruncated?: number) => void;
};

/** A won ATTACK that took the tile from another player: who lost it, to whom. */
export const tileLossFromEvent = (event: SimulationEvent): { defenderId: string; attackerId: string } | undefined => {
  if (event.eventType !== "COMBAT_RESOLVED" || !event.attackerWon || event.actionType !== "ATTACK") return undefined;
  const defenderId = event.combatResult?.defenderOwnerId;
  if (!defenderId || defenderId === event.playerId) return undefined;
  return { defenderId, attackerId: event.playerId };
};

export const withDefenceThreatView = (
  player: PlannerPlayerView,
  tracker: RecentAttackTracker,
  nowMs: number
): PlannerPlayerView => {
  if (!player.hostileNeighbours) return player;
  const defenceThreat = defenceThreatFor({
    ownAvailableManpower: Math.max(0, player.manpower) + (player.musterStagedManpower ?? 0),
    hostileNeighbours: player.hostileNeighbours,
    recentAttackerIds: tracker.attackersOf(player.id, nowMs),
    nonHostileIds: new Set(player.nonHostilePlayerIds ?? [])
  });
  return { ...player, defenceThreat };
};

export const createDefenceThreatRuntime = (
  runtime: AiProducerRuntime,
  options: { now?: () => number; metrics?: DefenceThreatMetrics; tracker?: RecentAttackTracker } = {}
): AiProducerRuntime => {
  const now = options.now ?? Date.now;
  const tracker = options.tracker ?? createRecentAttackTracker();
  runtime.onEvent((event) => {
    const loss = tileLossFromEvent(event);
    if (loss) tracker.record(loss.defenderId, loss.attackerId, now());
  });
  const attach = (players: PlannerPlayerView[]): PlannerPlayerView[] => {
    const nowMs = now();
    const result = players.map((player) => {
      const next = withDefenceThreatView(player, tracker, nowMs);
      if (next.defenceThreat) options.metrics?.setSimAiDefenceThreatened(player.id, next.defenceThreat.threatened);
      return next;
    });
    options.metrics?.setSimAiRecentAttackTracker(tracker.size(), tracker.evictions(), borderOwnerScanTruncatedTotal());
    return result;
  };
  return {
    queueDepths: () => runtime.queueDepths(),
    onEvent: (handler) => runtime.onEvent(handler),
    exportPlannerWorldView: (playerIds) => {
      const view = runtime.exportPlannerWorldView(playerIds);
      return { ...view, players: attach(view.players) };
    },
    exportPlannerPlayerViews: (playerIds) => attach(runtime.exportPlannerPlayerViews(playerIds)),
    exportTilesForKeys: (keys) => runtime.exportTilesForKeys(keys)
  };
};
