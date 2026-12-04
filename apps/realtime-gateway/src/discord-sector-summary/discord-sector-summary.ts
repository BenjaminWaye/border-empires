// Posts this server's daily Sector Contest summary to its Discord channel.
// Runs as one of the daily digest's sinks (daily-activity-digest-poll.ts), so
// it shares the 07:00 Stockholm timer and the /api/activity fetch. The contest
// state comes from the gateway's own public /sector/board over loopback.
import type { ActivityApiResponse } from "@border-empires/game-domain";

import type { SectorBoardReply } from "../http-routes/register-sector-board-route.js";
import { ensureSectorChannel, postDiscordMessage } from "./discord-sector-channel.js";
import type { DiscordSectorSummaryConfig } from "./discord-sector-summary-config.js";
import { buildSectorSummaryMessage } from "./discord-sector-summary-message.js";

export type DiscordSectorSummaryLog = {
  info?: (payload: unknown, message?: string) => void;
  error?: (payload: unknown, message?: string) => void;
};

export type DiscordSectorSummaryDeps = {
  config: DiscordSectorSummaryConfig;
  /** The gateway's own loopback address, as the digest poll uses. */
  getBaseUrl: () => string;
  fetchImpl?: typeof fetch;
  log?: DiscordSectorSummaryLog;
};

export type DiscordSectorSummaryOutcome = "posted" | "skipped_not_active" | "failed";

export const createDiscordSectorSummarySink = (deps: DiscordSectorSummaryDeps) => {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const channelDeps = { config: deps.config, fetchImpl };
  return async (activity: ActivityApiResponse): Promise<DiscordSectorSummaryOutcome> => {
    try {
      const boardResponse = await fetchImpl(`${deps.getBaseUrl()}/sector/board`, { signal: AbortSignal.timeout(15_000) });
      const board = (await boardResponse.json()) as SectorBoardReply;
      // Only a running contest gets a report: a pending lobby has no story yet,
      // and an ended one was already settled by its crowning.
      if (!board.ok || board.status !== "active" || board.startedAt === undefined) {
        deps.log?.info?.({ status: board.ok ? board.status : "unavailable" }, "discord sector summary: no active contest, skipped");
        return "skipped_not_active";
      }
      const channelId = await ensureSectorChannel(channelDeps);
      await postDiscordMessage(channelDeps, channelId, buildSectorSummaryMessage({ activity, startedAt: board.startedAt, standings: board.standings }));
      deps.log?.info?.({ channel: deps.config.channelName }, "discord sector summary posted");
      return "posted";
    } catch (error) {
      deps.log?.error?.({ err: error, channel: deps.config.channelName }, "discord sector summary failed");
      return "failed";
    }
  };
};
