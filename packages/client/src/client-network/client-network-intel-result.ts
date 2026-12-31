import { isRevealEmpireStatsView, surveySweepPingsFromPayload } from "./client-network-codec.js";
import { SURVEY_SWEEP_PING_MS, surveySweepLabel } from "../client-survey-sweep-pings/client-survey-sweep-pings.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { revealEmpireStatsFeedText } from "../client-empire-intel/client-empire-intel.js";
import type { ClientState } from "../client-state/client-state.js";
import { pushFeedEntry } from "../client-alerts/client-alerts.js";
import { surveySweepFeedEntry } from "./client-network-survey-sweep-feed.js";
import { handleScoutDroneMessage } from "../client-scout-drone/client-scout-drone-state.js";
import { handleMusterCaptureMessage } from "../client-muster-capture/client-muster-capture.js";
import { handleHouseFallenMessage } from "../client-house-fallen/client-house-fallen.js";
import type { FeedType, FeedSeverity } from "../client-types.js";

export function handleIntelResult(msg: Record<string, unknown>, state: ClientState, pushFeed: (text: string, type?: FeedType, severity?: FeedSeverity) => void, renderHud: () => void): boolean {
    if (msg.type === "REVEAL_EMPIRE_STATS_RESULT") {
      const stats = isRevealEmpireStatsView(msg.stats) ? { ...msg.stats, playerName: state.playerNames.get(msg.stats.playerId) ?? msg.stats.playerName } : undefined;
      if (stats) {
        state.revealedEmpireStatsByPlayer.set(stats.playerId, stats);
        state.activeRevealEmpireStatsPopup = stats;
        pushFeed(revealEmpireStatsFeedText(stats), "combat", "success");
      }
      renderHud();
      return true;
    }
    if (msg.type === "SURVEY_SWEEP_RESULT") {
      const nowMs = Date.now();
      const pings = surveySweepPingsFromPayload(msg.pings);
      state.surveySweepPings = state.surveySweepPings.filter((ping) => ping.expiresAt > nowMs);
      state.surveySweepPings.push(...pings.map((ping) => ({ ...ping, createdAt: nowMs, expiresAt: nowMs + SURVEY_SWEEP_PING_MS })));
      const center = msg.center as { x?: unknown; y?: unknown } | undefined;
      if (typeof center?.x === "number" && typeof center.y === "number") showActionMarker(center.x, center.y, surveySweepLabel(pings), nowMs);
      pushFeedEntry(state, surveySweepFeedEntry(pings, nowMs));
      renderHud();
      return true;
    }
    // SCOUT_DRONE / SCOUT_SIGHTED: the player's scout drone and rival scouts at the border (client-scout-drone/).
    if (handleScoutDroneMessage(msg, state, (entry) => pushFeedEntry(state, entry), renderHud)) return true;
    // MUSTER_CAPTURED / MUSTER_LOST: a muster flag taken with its tile (client-muster-capture/).
    if (handleMusterCaptureMessage(msg, state, (entry) => pushFeedEntry(state, entry), renderHud)) return true;
    // HOUSE_FALLEN: the player took a House's last land (client-house-fallen/).
    if (handleHouseFallenMessage(msg, state, (entry) => pushFeedEntry(state, entry), renderHud)) return true;

  return false;
}
