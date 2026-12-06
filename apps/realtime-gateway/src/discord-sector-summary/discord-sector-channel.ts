// The Discord REST calls the sector summary needs: list the guild's channels,
// create or rename one, post a message. Plain fetch with a bot token.
import type { DiscordSectorSummaryConfig } from "./discord-sector-summary-config.js";

const DISCORD_API = "https://discord.com/api/v10";
const GUILD_TEXT_CHANNEL = 0;
// A moderator may turn the channel into an Announcement channel; it still takes posts.
const POSTABLE_CHANNEL_TYPES = new Set([GUILD_TEXT_CHANNEL, 5]);

export type DiscordMessagePayload = {
  embeds: Record<string, unknown>[];
  allowed_mentions: { parse: never[] };
};

export class DiscordApiError extends Error {
  readonly status: number;
  constructor(status: number, route: string, body: string) {
    super(`Discord ${route} returned HTTP ${status}: ${body.slice(0, 200)}`);
    this.status = status;
  }
}

type DiscordChannel = { id: string; name: string; type: number; parent_id?: string | null };

export type DiscordSectorChannelDeps = {
  config: DiscordSectorSummaryConfig;
  fetchImpl: typeof fetch;
};

const call = async (deps: DiscordSectorChannelDeps, method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<unknown> => {
  const response = await deps.fetchImpl(`${DISCORD_API}${path}`, {
    method,
    headers: {
      authorization: `Bot ${deps.config.botToken}`,
      "content-type": "application/json",
      "user-agent": "DiscordBot (https://borderempires.com, 1)"
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new DiscordApiError(response.status, `${method} ${path.replace(/\d{5,}/g, ":id")}`, await response.text().catch(() => ""));
  return response.json();
};

/**
 * The sector's channel id: the text channel with the configured name (under
 * the category, when one is set), created if there is none. Found by name each
 * time it's needed rather than stored, so a channel renamed or deleted by a
 * moderator is simply made again, and a restart needs no saved state.
 */
export const ensureSectorChannel = async (deps: DiscordSectorChannelDeps): Promise<string> => {
  const { guildId, channelName, categoryId } = deps.config;
  const channels = (await call(deps, "GET", `/guilds/${guildId}/channels`)) as DiscordChannel[];
  const named = (name: string): DiscordChannel | undefined =>
    channels.find((channel) => POSTABLE_CHANNEL_TYPES.has(channel.type) && channel.name === name && (!categoryId || channel.parent_id === categoryId));
  const existing = named(channelName);
  if (existing) return existing.id;
  // The channel under its earlier name keeps its history: renamed, not replaced.
  // If the rename is refused it is still posted to, under the old name.
  const legacy = deps.config.legacyChannelName ? named(deps.config.legacyChannelName) : undefined;
  if (legacy) {
    await call(deps, "PATCH", `/channels/${legacy.id}`, { name: channelName }).catch(() => undefined);
    return legacy.id;
  }
  const created = (await call(deps, "POST", `/guilds/${guildId}/channels`, {
    name: channelName,
    type: GUILD_TEXT_CHANNEL,
    topic: "Daily report from this Sector Contest.",
    ...(categoryId ? { parent_id: categoryId } : {})
  })) as DiscordChannel;
  return created.id;
};

export const postDiscordMessage = async (
  deps: DiscordSectorChannelDeps,
  channelId: string,
  payload: DiscordMessagePayload
): Promise<void> => {
  await call(deps, "POST", `/channels/${channelId}/messages`, payload);
};
