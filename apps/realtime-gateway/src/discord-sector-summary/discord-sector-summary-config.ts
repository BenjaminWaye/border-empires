// Settings for the daily Sector Contest summary on Discord. Every sector runs
// on its own server, so each server's gateway owns one channel in the shared
// community guild: it finds the channel by name (creating it under the
// category if missing) and posts there. Adding a sector needs no Discord
// setup beyond giving its server these variables.
//
// Needs a bot, not a webhook: a webhook is bound to one existing channel and
// can't create one. The bot needs View Channels, Send Messages, Embed Links and
// Manage Channels in the guild (or on the category). It is driven over plain
// REST only, so there is no bot process or Discord gateway connection to host.
import type { HostedSectorConfig } from "../hosted-sector/hosted-sector-ticket.js";

export type DiscordSectorSummaryConfig = {
  botToken: string;
  guildId: string;
  /** New channels go under this category; absent = top level of the guild. */
  categoryId?: string;
  channelName: string;
};

/** The free public sector, which has no HOSTED_SECTOR_ID. */
export const FREE_SECTOR_CHANNEL_NAME = "free-sector";

const SNOWFLAKE = /^\d{5,25}$/;
// Discord text-channel names are lowercase, no spaces, at most 100 characters.
const CHANNEL_NAME = /^[a-z0-9][a-z0-9_-]{0,99}$/;

/**
 * Unset DISCORD_BOT_TOKEN or DISCORD_GUILD_ID means the summary is off (staging
 * by default). Malformed ids stop the boot rather than posting somewhere
 * unexpected. A private hosted sector never posts: the community guild is
 * public, and a private contest must not leak into it.
 */
export const parseDiscordSectorSummaryConfig = (
  env: NodeJS.ProcessEnv,
  hostedSector: HostedSectorConfig | undefined
): DiscordSectorSummaryConfig | undefined => {
  const botToken = (env.DISCORD_BOT_TOKEN ?? "").trim();
  const guildId = (env.DISCORD_GUILD_ID ?? "").trim();
  if (!botToken || !guildId) return undefined;
  if (!SNOWFLAKE.test(guildId)) throw new Error("DISCORD_GUILD_ID must be a Discord id (digits only)");
  const categoryId = (env.DISCORD_SECTOR_CATEGORY_ID ?? "").trim();
  if (categoryId && !SNOWFLAKE.test(categoryId)) throw new Error("DISCORD_SECTOR_CATEGORY_ID must be a Discord id (digits only)");
  if (hostedSector && !hostedSector.open) return undefined;
  const channelName = (env.DISCORD_SECTOR_CHANNEL_NAME ?? "").trim() || (hostedSector ? `sector-${hostedSector.sectorId}` : FREE_SECTOR_CHANNEL_NAME);
  if (!CHANNEL_NAME.test(channelName)) throw new Error("DISCORD_SECTOR_CHANNEL_NAME must be lowercase letters, digits, - or _");
  return { botToken, guildId, channelName, ...(categoryId ? { categoryId } : {}) };
};
