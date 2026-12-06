// The daily Discord post for one Sector Contest: the same "daily story" the
// Slack digest and World Pulse use (activity-api/daily-story.ts), plus the
// Sector's number and name, the contest day and the top 5 Houses.
// Player-facing: "Sector", never "season"; AI Houses appear like any other House.
import type { ActivityApiResponse } from "@border-empires/game-domain";
import { sectorTitle } from "@border-empires/shared";

import type { DiscordMessagePayload } from "./discord-sector-channel.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const EMBED_COLOR = 0xc9a227;
// Discord's embed limits: description 4096, field value 1024 characters.
const DESCRIPTION_MAX = 4096;
const FIELD_VALUE_MAX = 1024;

export type SectorSummaryStanding = { rank: number; name: string; score: number };

export type SectorSummaryInput = {
  activity: Pick<ActivityApiResponse, "generatedAt" | "dailyStory">;
  startedAt: number;
  standings: readonly SectorSummaryStanding[];
  /** "Imperial Sector" or "Chartered Sector". */
  sectorName: string;
  /** The contest's Sector number, when the board gives one. */
  sectorNumber?: number | undefined;
};

/** Day 1 is the first 24 hours after the contest starts. */
export const contestDay = (startedAt: number, nowMs: number): number => Math.max(1, Math.floor((nowMs - startedAt) / DAY_MS) + 1);

// House names are player-chosen, and the story text quotes them. Escape
// Discord markdown so a name can't bold, hide (spoiler) or link anything:
// "<" stops <#channel>/<@&role>/<t:...> widgets, "@" mentions, and ":" breaks
// bare-URL autolinks ("https\://...") and custom emoji.
export const escapeDiscordMarkdown = (text: string): string => text.replace(/([\\*_~`|<>[\]()#@:-])/g, "\\$1");

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export const buildSectorSummaryMessage = (input: SectorSummaryInput): DiscordMessagePayload => {
  const generatedAtMs = Date.parse(input.activity.generatedAt);
  const day = contestDay(input.startedAt, Number.isFinite(generatedAtMs) ? generatedAtMs : Date.now());
  const story = input.activity.dailyStory.map((event) => `**${escapeDiscordMarkdown(event.headline)}.** ${escapeDiscordMarkdown(event.text)}`);
  const standings = [...input.standings]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 5)
    .map((entry) => `${entry.rank}. ${escapeDiscordMarkdown(entry.name)} — ${Math.round(entry.score).toLocaleString("en-US")}`);
  const embed: Record<string, unknown> = {
    // "Sector #043 · Imperial Sector · Day 3": the name players see on the Sector Map.
    title: `${sectorTitle(input.sectorName, input.sectorNumber)} · Day ${day}`,
    description: clip(story.length > 0 ? story.join("\n\n") : "A quiet day.", DESCRIPTION_MAX),
    color: EMBED_COLOR,
    ...(Number.isFinite(generatedAtMs) ? { timestamp: new Date(generatedAtMs).toISOString() } : {}),
    ...(standings.length > 0 ? { fields: [{ name: "Standings", value: clip(standings.join("\n"), FIELD_VALUE_MAX) }] } : {})
  };
  // Nothing in a summary should ever ping: a House named "@everyone" stays text.
  return { embeds: [embed], allowed_mentions: { parse: [] } };
};
