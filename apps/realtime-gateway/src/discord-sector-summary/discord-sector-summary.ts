// Posts this server's daily Sector Contest summary to its Discord channel.
// Runs as one of the daily digest's sinks (daily-activity-digest-poll.ts), so
// it shares the 07:00 Stockholm timer and the /api/activity fetch. The contest
// state comes from the gateway's own public /sector/board over loopback.
import type { ActivityApiResponse } from "@border-empires/game-domain";

import type { SectorBoardReply } from "../http-routes/register-sector-board-route.js";
import { ensureSectorChannel, postDiscordMessage } from "./discord-sector-channel.js";
import { sectorChannelLabel, sectorChannelName, type DiscordSectorSummaryConfig } from "./discord-sector-summary-config.js";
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
  /** Override sleep for tests (used between board retries). */
  sleep?: (ms: number) => Promise<void>;
};

export type DiscordSectorSummaryOutcome = "posted" | "skipped_not_active" | "failed";

// /sector/board answers 503 while the simulation is unreachable (a restart or
// deploy at 07:00): retry like the digest's activity fetch before giving up.
const BOARD_RETRY_DELAYS_MS = [1_000, 3_000];

type ActiveBoard = Extract<SectorBoardReply, { ok: true }>;

const fetchBoard = async (url: string, fetchImpl: typeof fetch, sleep: (ms: number) => Promise<void>): Promise<ActiveBoard> => {
  let lastError: unknown;
  for (let attempt = 0; attempt <= BOARD_RETRY_DELAYS_MS.length; attempt++) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
      const board = (await response.json()) as SectorBoardReply;
      if (response.ok && board.ok) return board;
      lastError = new Error(`/sector/board unavailable (HTTP ${response.status})`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < BOARD_RETRY_DELAYS_MS.length) await sleep(BOARD_RETRY_DELAYS_MS[attempt]!);
  }
  throw lastError;
};

export const createDiscordSectorSummarySink = (deps: DiscordSectorSummaryDeps) => {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const channelDeps = { config: deps.config, fetchImpl };
  return async (activity: ActivityApiResponse): Promise<DiscordSectorSummaryOutcome> => {
    try {
      // An unreachable board is a failure (error log), never a quiet skip.
      const board = await fetchBoard(`${deps.getBaseUrl()}/sector/board`, fetchImpl, sleep);
      // Only a running contest gets a report: a pending lobby has no story yet,
      // and an ended one is over.
      if (board.status !== "active" || board.startedAt === undefined) {
        deps.log?.info?.({ status: board.status }, "discord sector summary: no active contest, skipped");
        return "skipped_not_active";
      }
      // A per-contest channel needs the Sector number: without it, nothing is posted rather than
      // posting into another contest's channel. Logged as a failure, so it is seen and retried tomorrow.
      const channelName = sectorChannelName(deps.config.channel, board.sectorNumber);
      if (channelName === undefined) throw new Error("the board gave no Sector number for this contest's channel");
      const channelId = await ensureSectorChannel(channelDeps, channelName);
      await postDiscordMessage(channelDeps, channelId, buildSectorSummaryMessage({ activity, startedAt: board.startedAt, standings: board.standings, sectorName: deps.config.sectorName, sectorNumber: board.sectorNumber }));
      deps.log?.info?.({ channel: channelName }, "discord sector summary posted");
      return "posted";
    } catch (error) {
      deps.log?.error?.({ err: error, channel: sectorChannelLabel(deps.config.channel) }, "discord sector summary failed");
      return "failed";
    }
  };
};
