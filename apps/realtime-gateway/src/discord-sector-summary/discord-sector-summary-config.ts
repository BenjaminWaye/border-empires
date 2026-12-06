// Settings for the daily Sector Contest summary on Discord. Every sector runs
// on its own server, so each server's gateway owns one channel in the shared
// community guild: it finds the channel by name (creating it under the
// category if missing) and posts there. Adding a sector needs no Discord
// setup beyond giving its server these variables.
//
// Needs a bot, not a webhook: a webhook is bound to one existing channel and
// can't create one. The bot needs View Channels, Send Messages and Embed Links,
// and Manage Channels on the sector category only. It is driven over plain
// REST, so there is no bot process or Discord gateway connection to host.
import { CHARTERED_SECTOR_NAME, IMPERIAL_SECTOR_NAME } from "@border-empires/shared";

import type { HostedSectorConfig } from "../hosted-sector/hosted-sector-ticket.js";

export type DiscordSectorSummaryConfig = {
  botToken: string;
  guildId: string;
  /** New channels go under this category; absent = top level of the guild. */
  categoryId?: string;
  /**
   * Where the posts go: a fixed channel (DISCORD_SECTOR_CHANNEL_NAME, or an
   * open hosted sector's `sector-<id>`), or for the Imperial Sector one channel
   * per contest named from its Sector number, `sector-043-imperial`, so one
   * Imperial contest's reports never mix with the next one's.
   */
  channel: { kind: "fixed"; name: string } | { kind: "numbered"; suffix: string };
  /** How the posts name the sector: "Imperial Sector" or "Chartered Sector" (sector-identity.ts). */
  sectorName: string;
};

/**
 * Either the settings, or why the summary is off. `misconfigured` is a
 * setting that is present but wrong: logged as an error, never a boot failure,
 * because a daily Discord post must not take the game down.
 */
export type DiscordSectorSummaryConfigResult =
  | { enabled: true; config: DiscordSectorSummaryConfig }
  | { enabled: false; reason: string; misconfigured: boolean };

/** The Imperial Sector's channels (the always-running sector, with no HOSTED_SECTOR_ID): `sector-043-imperial`. */
export const IMPERIAL_SECTOR_CHANNEL_SUFFIX = "imperial";

/** The channel for this contest, or undefined when it is per contest and the Sector number is not known. */
export const sectorChannelName = (channel: DiscordSectorSummaryConfig["channel"], sectorNumber: number | undefined): string | undefined =>
  channel.kind === "fixed"
    ? channel.name
    : sectorNumber === undefined
      ? undefined
      : `sector-${String(sectorNumber).padStart(3, "0")}-${channel.suffix}`;

/** For logs: the fixed name, or the pattern a per-contest name follows. */
export const sectorChannelLabel = (channel: DiscordSectorSummaryConfig["channel"]): string =>
  channel.kind === "fixed" ? channel.name : `sector-<number>-${channel.suffix}`;

const SNOWFLAKE = /^\d{5,25}$/;
// Discord text-channel names are lowercase, no spaces, at most 100 characters.
const CHANNEL_NAME = /^[a-z0-9][a-z0-9_-]{0,99}$/;

const off = (reason: string, misconfigured = false): DiscordSectorSummaryConfigResult => ({ enabled: false, reason, misconfigured });

/**
 * Off unless DISCORD_BOT_TOKEN and DISCORD_GUILD_ID are both set. A private
 * hosted sector never posts: the community guild is public, and a private
 * contest must not leak into it. Staging posts only to a channel named
 * explicitly, so it can never share the Imperial Sector's channels.
 */
export const parseDiscordSectorSummaryConfig = (
  env: NodeJS.ProcessEnv,
  hostedSector: HostedSectorConfig | undefined
): DiscordSectorSummaryConfigResult => {
  const botToken = (env.DISCORD_BOT_TOKEN ?? "").trim();
  const guildId = (env.DISCORD_GUILD_ID ?? "").trim();
  if (!botToken && !guildId) return off("DISCORD_BOT_TOKEN and DISCORD_GUILD_ID are unset");
  if (!botToken || !guildId) return off("DISCORD_BOT_TOKEN and DISCORD_GUILD_ID must both be set", true);
  if (hostedSector && !hostedSector.open) return off("private hosted sector");
  if (!SNOWFLAKE.test(guildId)) return off("DISCORD_GUILD_ID must be a Discord id (digits only)", true);
  const categoryId = (env.DISCORD_SECTOR_CATEGORY_ID ?? "").trim();
  if (categoryId && !SNOWFLAKE.test(categoryId)) return off("DISCORD_SECTOR_CATEGORY_ID must be a Discord id (digits only)", true);
  const explicitName = (env.DISCORD_SECTOR_CHANNEL_NAME ?? "").trim();
  if (!explicitName && env.NODE_ENV === "staging") return off("staging needs an explicit DISCORD_SECTOR_CHANNEL_NAME", true);
  const fixedName = explicitName || (hostedSector ? `sector-${hostedSector.sectorId}` : "");
  if (fixedName && !CHANNEL_NAME.test(fixedName)) return off("DISCORD_SECTOR_CHANNEL_NAME must be lowercase letters, digits, - or _", true);
  const channel: DiscordSectorSummaryConfig["channel"] = fixedName ? { kind: "fixed", name: fixedName } : { kind: "numbered", suffix: IMPERIAL_SECTOR_CHANNEL_SUFFIX };
  const sectorName = hostedSector ? CHARTERED_SECTOR_NAME : IMPERIAL_SECTOR_NAME;
  return { enabled: true, config: { botToken, guildId, channel, sectorName, ...(categoryId ? { categoryId } : {}) } };
};
