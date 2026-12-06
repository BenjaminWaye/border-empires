import { describe, expect, it, vi } from "vitest";

import type { ActivityApiResponse } from "@border-empires/game-domain";

import { ensureSectorChannel } from "./discord-sector-channel.js";
import { IMPERIAL_SECTOR_CHANNEL_NAME, parseDiscordSectorSummaryConfig } from "./discord-sector-summary-config.js";
import { buildSectorSummaryMessage, contestDay, escapeDiscordMarkdown } from "./discord-sector-summary-message.js";
import { createDiscordSectorSummarySink } from "./discord-sector-summary.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const config = { botToken: "bot-token", guildId: "111111111111", categoryId: "222222222222", channelName: "imperial-sector", legacyChannelName: "free-sector", sectorName: "Imperial Sector" };
const hosted = (open: boolean) => ({ sectorId: "acme-42", ticketPublicKey: "key", ...(open ? { open: true as const } : {}) });

const activity = {
  generatedAt: "2026-12-04T06:00:00.000Z",
  dailyStory: [{ headline: "Bloodiest Battle", text: "House *Alpha* broke through @everyone." }],
  powerScore: []
} as unknown as ActivityApiResponse;

type Call = { url: string; method: string; body?: unknown; auth?: string };

const fakeFetch = (routes: Record<string, () => Response>) => {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, method, ...(init?.body ? { body: JSON.parse(init.body as string) } : {}), ...(headers.authorization ? { auth: headers.authorization } : {}) });
    const route = routes[`${method} ${url}`];
    if (!route) throw new Error(`unexpected ${method} ${url}`);
    return route();
  });
  return { calls, fetchImpl: fetchImpl as unknown as typeof fetch };
};

const json = (value: unknown, status = 200) => () => new Response(JSON.stringify(value), { status });
const GUILD_CHANNELS = "https://discord.com/api/v10/guilds/111111111111/channels";

describe("parseDiscordSectorSummaryConfig", () => {
  it("is off without a bot token and guild, and flags only one of the two as a mistake", () => {
    expect(parseDiscordSectorSummaryConfig({}, undefined)).toMatchObject({ enabled: false, misconfigured: false });
    expect(parseDiscordSectorSummaryConfig({ DISCORD_BOT_TOKEN: "t" }, undefined)).toMatchObject({ enabled: false, misconfigured: true });
  });

  it("names the free public sector's channel and each open hosted sector's after its id", () => {
    const env = { DISCORD_BOT_TOKEN: "t", DISCORD_GUILD_ID: "111111111111" };
    const name = (result: ReturnType<typeof parseDiscordSectorSummaryConfig>) => (result.enabled ? result.config.channelName : undefined);
    expect(name(parseDiscordSectorSummaryConfig(env, undefined))).toBe(IMPERIAL_SECTOR_CHANNEL_NAME);
    expect(name(parseDiscordSectorSummaryConfig(env, hosted(true)))).toBe("sector-acme-42");
    expect(name(parseDiscordSectorSummaryConfig({ ...env, DISCORD_SECTOR_CHANNEL_NAME: "the-reach" }, hosted(true)))).toBe("the-reach");
  });

  // Review of #3193: staging naming its channel imperial-sector must never rename production's free-sector.
  it("renames the old free-sector channel only for the default Imperial Sector channel", () => {
    const env = { DISCORD_BOT_TOKEN: "t", DISCORD_GUILD_ID: "111111111111" };
    const legacy = (result: ReturnType<typeof parseDiscordSectorSummaryConfig>) => (result.enabled ? result.config.legacyChannelName : "off");
    expect(legacy(parseDiscordSectorSummaryConfig(env, undefined))).toBe("free-sector");
    expect(legacy(parseDiscordSectorSummaryConfig({ ...env, NODE_ENV: "staging", DISCORD_SECTOR_CHANNEL_NAME: "imperial-sector" }, undefined))).toBeUndefined();
    expect(legacy(parseDiscordSectorSummaryConfig(env, hosted(true)))).toBeUndefined();
  });

  it("never posts a private hosted sector into the community guild", () => {
    expect(parseDiscordSectorSummaryConfig({ DISCORD_BOT_TOKEN: "t", DISCORD_GUILD_ID: "111111111111" }, hosted(false))).toMatchObject({ enabled: false, misconfigured: false });
  });

  // Regression: these used to throw at boot, crash-looping the game server over a Discord typo.
  it("turns itself off on malformed ids or channel names instead of throwing", () => {
    const base = { DISCORD_BOT_TOKEN: "t", DISCORD_GUILD_ID: "111111111111" };
    for (const env of [
      { ...base, DISCORD_GUILD_ID: "guild" },
      { ...base, DISCORD_SECTOR_CATEGORY_ID: "<#123456789>" },
      { ...base, DISCORD_SECTOR_CHANNEL_NAME: "Free Sector" }
    ]) {
      expect(parseDiscordSectorSummaryConfig(env, undefined)).toMatchObject({ enabled: false, misconfigured: true });
    }
  });

  it("never lets staging fall back to the public sector's channel", () => {
    const env = { DISCORD_BOT_TOKEN: "t", DISCORD_GUILD_ID: "111111111111", NODE_ENV: "staging" };
    expect(parseDiscordSectorSummaryConfig(env, undefined)).toMatchObject({ enabled: false, misconfigured: true });
    expect(parseDiscordSectorSummaryConfig({ ...env, DISCORD_SECTOR_CHANNEL_NAME: "staging-sector" }, undefined)).toMatchObject({ enabled: true, config: { channelName: "staging-sector" } });
  });
});

describe("ensureSectorChannel", () => {
  it("reuses the channel with the sector's name under the category", async () => {
    const { calls, fetchImpl } = fakeFetch({
      [`GET ${GUILD_CHANNELS}`]: json([
        { id: "1", name: "imperial-sector", type: 0, parent_id: "999999999999" },
        { id: "2", name: "imperial-sector", type: 0, parent_id: "222222222222" }
      ])
    });
    await expect(ensureSectorChannel({ config, fetchImpl })).resolves.toBe("2");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.auth).toBe("Bot bot-token");
  });

  it("creates the channel under the category when the sector has none yet", async () => {
    const { calls, fetchImpl } = fakeFetch({
      [`GET ${GUILD_CHANNELS}`]: json([{ id: "1", name: "general", type: 0 }]),
      [`POST ${GUILD_CHANNELS}`]: json({ id: "3", name: "imperial-sector", type: 0, parent_id: "222222222222" }, 201)
    });
    await expect(ensureSectorChannel({ config, fetchImpl })).resolves.toBe("3");
    expect(calls[1]!.body).toMatchObject({ name: "imperial-sector", type: 0, parent_id: "222222222222" });
  });

  it("keeps posting to the channel after a moderator makes it an Announcement channel", async () => {
    const { calls, fetchImpl } = fakeFetch({
      [`GET ${GUILD_CHANNELS}`]: json([{ id: "4", name: "imperial-sector", type: 5, parent_id: "222222222222" }])
    });
    await expect(ensureSectorChannel({ config, fetchImpl })).resolves.toBe("4");
    expect(calls).toHaveLength(1);
  });

  it("renames the old free-sector channel to imperial-sector, keeping its posts", async () => {
    const { calls, fetchImpl } = fakeFetch({
      [`GET ${GUILD_CHANNELS}`]: json([{ id: "5", name: "free-sector", type: 0, parent_id: "222222222222" }]),
      "PATCH https://discord.com/api/v10/channels/5": json({ id: "5", name: "imperial-sector", type: 0 })
    });
    await expect(ensureSectorChannel({ config, fetchImpl })).resolves.toBe("5");
    expect(calls[1]).toMatchObject({ method: "PATCH", body: { name: "imperial-sector" } });
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("still posts to the old channel when the rename is refused", async () => {
    const { fetchImpl } = fakeFetch({
      [`GET ${GUILD_CHANNELS}`]: json([{ id: "6", name: "free-sector", type: 0, parent_id: "222222222222" }]),
      "PATCH https://discord.com/api/v10/channels/6": json({ message: "Missing Permissions" }, 403)
    });
    await expect(ensureSectorChannel({ config, fetchImpl })).resolves.toBe("6");
  });
});

describe("buildSectorSummaryMessage", () => {
  it("counts contest days from the start, day 1 first", () => {
    expect(contestDay(0, 0)).toBe(1);
    expect(contestDay(0, DAY_MS - 1)).toBe(1);
    expect(contestDay(0, 11 * DAY_MS + 5)).toBe(12);
  });

  it("escapes House names and never pings", () => {
    expect(escapeDiscordMarkdown("*Alpha* [x](y)")).toBe("\\*Alpha\\* \\[x\\]\\(y\\)");
    // No channel/role widgets, mentions or bare-URL autolinks from a House name.
    expect(escapeDiscordMarkdown("<#123> @here https://x.example")).toBe("\\<\\#123\\> \\@here https\\://x.example");
    const startedAt = Date.parse(activity.generatedAt) - 2.5 * DAY_MS;
    const payload = buildSectorSummaryMessage({ activity, startedAt, standings: [{ rank: 2, name: "Beta", score: 80.4 }, { rank: 1, name: "_Alpha_", score: 1234.6 }], sectorName: "Imperial Sector", sectorNumber: 43 });
    expect(payload.allowed_mentions).toEqual({ parse: [] });
    const embed = payload.embeds[0]!;
    expect(embed.title).toBe("Sector #043 · Imperial Sector · Day 3");
    expect(embed.description).toContain("House \\*Alpha\\* broke through");
    expect(embed.fields).toEqual([{ name: "Standings", value: "1. \\_Alpha\\_ — 1,235\n2. Beta — 80" }]);
  });

  it("reports a quiet day rather than an empty post", () => {
    const payload = buildSectorSummaryMessage({ activity: { ...activity, dailyStory: [] }, startedAt: 0, standings: [], sectorName: "Chartered Sector" });
    expect(payload.embeds[0]!.title).toMatch(/^Chartered Sector · Day \d+$/);
    expect(payload.embeds[0]!.description).toBe("A quiet day.");
    expect(payload.embeds[0]!.fields).toBeUndefined();
  });
});

describe("createDiscordSectorSummarySink", () => {
  const board = (status: string) => json({ ok: true, seasonId: "s1", status, startedAt: Date.parse(activity.generatedAt) - DAY_MS, standings: [{ rank: 1, name: "Alpha", score: 10 }], sectorNumber: 7 });

  it("posts the day's summary to the sector's channel", async () => {
    const { calls, fetchImpl } = fakeFetch({
      "GET http://127.0.0.1:1/sector/board": board("active"),
      [`GET ${GUILD_CHANNELS}`]: json([{ id: "2", name: "imperial-sector", type: 0, parent_id: "222222222222" }]),
      "POST https://discord.com/api/v10/channels/2/messages": json({ id: "m1" })
    });
    const sink = createDiscordSectorSummarySink({ config, getBaseUrl: () => "http://127.0.0.1:1", fetchImpl });
    await expect(sink(activity)).resolves.toBe("posted");
    const post = calls.at(-1)!.body as { embeds: { title: string }[] };
    expect(post.embeds[0]!.title).toBe("Sector #007 · Imperial Sector · Day 2");
  });

  it("stays silent when the contest is pending or ended", async () => {
    for (const status of ["pending", "ended"]) {
      const { calls, fetchImpl } = fakeFetch({ "GET http://127.0.0.1:1/sector/board": board(status) });
      const sink = createDiscordSectorSummarySink({ config, getBaseUrl: () => "http://127.0.0.1:1", fetchImpl });
      await expect(sink(activity)).resolves.toBe("skipped_not_active");
      expect(calls).toHaveLength(1);
    }
  });

  // Regression: a 503 board (sim mid-restart) was logged as a quiet "no active contest" skip.
  it("retries an unavailable board and reports a failure, not a skip", async () => {
    const { calls, fetchImpl } = fakeFetch({ "GET http://127.0.0.1:1/sector/board": json({ ok: false, error: "season unavailable" }, 503) });
    const error = vi.fn();
    const info = vi.fn();
    const sink = createDiscordSectorSummarySink({ config, getBaseUrl: () => "http://127.0.0.1:1", fetchImpl, log: { error, info }, sleep: async () => undefined });
    await expect(sink(activity)).resolves.toBe("failed");
    expect(calls).toHaveLength(3);
    expect(error).toHaveBeenCalledTimes(1);
    expect(info).not.toHaveBeenCalled();
  });

  it("posts once the board recovers on a retry", async () => {
    let boardCalls = 0;
    const { fetchImpl } = fakeFetch({
      "GET http://127.0.0.1:1/sector/board": () => (++boardCalls === 1 ? json({ ok: false, error: "season unavailable" }, 503)() : board("active")()),
      [`GET ${GUILD_CHANNELS}`]: json([{ id: "2", name: "imperial-sector", type: 0, parent_id: "222222222222" }]),
      "POST https://discord.com/api/v10/channels/2/messages": json({ id: "m1" })
    });
    const sink = createDiscordSectorSummarySink({ config, getBaseUrl: () => "http://127.0.0.1:1", fetchImpl, sleep: async () => undefined });
    await expect(sink(activity)).resolves.toBe("posted");
  });

  it("logs a Discord error without throwing, and never logs the token", async () => {
    const { fetchImpl } = fakeFetch({
      "GET http://127.0.0.1:1/sector/board": board("active"),
      [`GET ${GUILD_CHANNELS}`]: json({ message: "Missing Permissions" }, 403)
    });
    const error = vi.fn();
    const sink = createDiscordSectorSummarySink({ config, getBaseUrl: () => "http://127.0.0.1:1", fetchImpl, log: { error } });
    await expect(sink(activity)).resolves.toBe("failed");
    expect(error).toHaveBeenCalledTimes(1);
    const logged = error.mock.calls[0]![0] as { err: Error };
    expect(`${JSON.stringify(logged)} ${logged.err.message} ${logged.err.stack ?? ""}`).not.toContain("bot-token");
  });
});
