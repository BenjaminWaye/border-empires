import { expect, it } from "vitest";
import { headlineAhead, recapHtml, recapStats, recapTitle, type RecapInput } from "./client-visit-recap.js";
import { visitForecast, type ForecastInput } from "../client-visit-forecast/client-visit-forecast.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const base: ForecastInput = {
  active: [], queued: 0, planned: 0, expansions: { total: 0, paused: 0 }, towns: [], holds: [], truces: [],
  manpower: { current: 126, cap: 1_818, fullInMs: 14 * HOUR + 54 * MIN, nextBatchInMs: 2 * HOUR + 54 * MIN, nextBatchGain: 353 }, manifestInMs: 14 * HOUR + 38 * MIN
};
const html = (extra: Partial<RecapInput> = {}): string =>
  recapHtml({ forecast: visitForecast(base), results: ["+271 tiles", "2 towns taken", "8 built", "3 waystations"], manpower: 126, close: "tab", closeBlocked: false, ...extra });

// Owner, 2026-12-29: it said "See you in 14h 38m" with the next batch due in 2h 54m.
it("leads with the next manpower batch, in whole hours, with the exact time below", () => {
  expect(html()).toContain(">See you in 2h<");
  expect(html()).toContain("<p>Next manpower batch +353 in 2h 54m</p>");
  expect(html().match(/Next manpower batch/g)).toHaveLength(1);
  expect(html()).toContain("Coin for your next Manifest in about 14h 38m");
});

it("rounds the headline down to whole hours and days", () => {
  expect([40 * MIN, HOUR, 14 * HOUR + 38 * MIN, 53 * HOUR].map(headlineAhead)).toEqual(["40m", "1h", "14h", "2d"]);
});

it("turns every result into a figure, losses last", () => {
  expect(recapStats(["+1,271 tiles", "−3 tiles", "1 town lost", "+35 coin plundered", "8 built"])).toEqual([
    { sign: "+", value: 1_271, label: "tiles", loss: false },
    { sign: "+", value: 35, label: "coin plundered", loss: false },
    { sign: "", value: 8, label: "built", loss: false },
    { sign: "−", value: 3, label: "tiles", loss: true },
    { sign: "", value: 1, label: "town lost", loss: true }
  ]);
});

it("names the visit after the best thing in it", () => {
  const title = (...results: string[]): string => recapTitle(recapStats(results));
  expect(title("+271 tiles", "2 towns taken")).toBe("Conqueror");
  expect(title("+2 tiles", "1 attack won")).toBe("Victorious");
  expect(title("+2 tiles", "8 built")).toBe("A bigger empire");
  expect(title("8 built")).toBe("A stronger empire");
  expect(title("4 Manifests")).toBe("A stronger empire");
  expect(title("1 waystation")).toBe("Well played");
  expect(title("−2 tiles")).toBe("Until next time");
  expect(title()).toBe("Until next time");
  // Review of PR #3434: "A bigger empire" over −300 tiles.
  expect(title("+2 tiles", "−300 tiles", "8 built")).toBe("Hard fought");
  expect(title("1 attack won", "3 towns lost")).toBe("Hard fought");
  expect(title("2 towns taken", "−3 tiles")).toBe("Conqueror");
});

it("offers the way out each platform has", () => {
  expect(html({ close: "app" })).toContain("Close app");
  expect(html()).toContain("Close tab");
  expect(html({ close: "swipe" })).toContain("Swipe up to close the app");
  expect(html({ close: "swipe" })).not.toContain('data-hud-v2-done="exit"');
});

it("escapes names and shows three things ahead", () => {
  const items = ["<b>x</b>", "two", "three", "four"].map((text) => ({ kind: "queue" as const, text }));
  const out = html({ forecast: { items }, manpower: 0 });
  expect(out).toContain("See you soon");
  expect(out).toContain("&lt;b&gt;x");
  expect(out).toContain("+1 more");
  expect(out).not.toContain("four");
  expect(out).not.toContain("unspent");
});
