// Pure planning that ties a clip to the Sector's daily update (no I/O).
//
// The daily update (the Discord Sector summary, apps/realtime-gateway/src/
// discord-sector-summary/) goes out at 07:00 Europe/Stockholm and tells the
// daily story of GET /api/activity: the 24 hours before it. A "story day" is
// that same window, 07:00 to 07:00 Stockholm, named by the date it starts.
// The recorder files every capture under its story day, films the update's
// places when the day closes at 07:00, and the clip follows the update's order.

import { rankShots, SAME_PLACE_TILES } from "./clip-plan.mjs";

export const STORY_DAY = Object.freeze({ timeZone: "Europe/Stockholm", startHour: 7 });

const DAY_MS = 86_400_000;

const wallClock = (ms, timeZone) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
  const part = (type) => parts.find((entry) => entry.type === type)?.value;
  return { date: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
};

/** YYYY-MM-DD shifted by whole days. */
export const shiftDate = (date, days) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The story day `ms` falls in: the Stockholm date, or the date before it until 07:00. */
export const storyDayKey = (ms, { timeZone = STORY_DAY.timeZone, startHour = STORY_DAY.startHour } = {}) => {
  const { date, hour } = wallClock(ms, timeZone);
  return hour < startHour ? shiftDate(date, -1) : date;
};

/** The last story day that has closed at `ms`: the one the latest daily update told. */
export const previousStoryDay = (ms, zone) => shiftDate(storyDayKey(ms, zone), -1);

/** Day 1 is the first 24 hours after the contest starts (the Discord summary's contestDay). */
export const contestDay = (startedAt, nowMs) => Math.max(1, Math.floor((nowMs - startedAt) / DAY_MS) + 1);

const pad3 = (number) => String(number).padStart(3, "0");

/** "Sector #007 · Imperial Sector · Day 4", as the update is titled; parts drop out when the board lacks them. */
export const storyTitle = ({ board, closedAt, sectorName = "Imperial Sector" }) => {
  if (!board) return undefined;
  const sector = Number.isSafeInteger(board.sectorNumber) && board.sectorNumber > 0 ? `Sector #${pad3(board.sectorNumber)} · ${sectorName}` : sectorName;
  return Number.isFinite(board.startedAt) && Number.isFinite(closedAt) ? `${sector} · Day ${contestDay(board.startedAt, closedAt)}` : sector;
};

const isTile = (event) => Number.isFinite(event?.x) && Number.isFinite(event?.y);

/**
 * The update's stories in its own order, as { event, order }. Each located
 * story is a place to film unless an earlier story already covers that
 * place. Raw hotspot/battle rows (`fallback`, ranked) are filmed only when
 * no story has a place: a quiet day still gets a shot.
 */
export const storyBeats = (dailyStory, fallback = [], { maxShots = 4, radius = SAME_PLACE_TILES } = {}) => {
  const beats = [];
  const filmed = [];
  for (const [order, story] of (dailyStory ?? []).entries()) {
    const event = { key: `${story.type}:${story.x ?? "-"},${story.y ?? "-"}`, kind: story.type, headline: story.headline, text: story.text, significance: Number(story.significance) || 0, ...(isTile(story) ? { x: story.x, y: story.y } : {}) };
    const covered = isTile(event) && filmed.some((place) => Math.abs(place.x - event.x) <= radius && Math.abs(place.y - event.y) <= radius);
    const film = isTile(event) && !covered && filmed.length < maxShots;
    if (film) filmed.push(event);
    beats.push({ event, order, film });
  }
  if (filmed.length === 0) {
    for (const event of rankShots(fallback, { radius }).slice(0, maxShots)) beats.push({ event, order: beats.length, film: true, fallback: true });
  }
  return beats;
};

/** The front (a place filmed all day) within `radius` tiles of an event, preferring the one with the most frames. */
export const frontFor = (event, fronts, { radius = SAME_PLACE_TILES } = {}) =>
  [...fronts]
    .filter((front) => Math.abs(front.x - event.x) <= radius && Math.abs(front.y - event.y) <= radius)
    .sort((a, b) => b.frames.length - a.frames.length || a.id.localeCompare(b.id))[0];

/**
 * Where to film a front this tick: an existing front within `radius` keeps
 * its own centre (so its timelapse doesn't jump); a new place starts a front
 * while there is room under `maxFronts`.
 */
export const planFronts = (events, fronts, { perTick = 3, maxFronts = 8, radius = SAME_PLACE_TILES } = {}) => {
  const planned = fronts.map((front) => ({ id: front.id, x: front.x, y: front.y }));
  let added = 0;
  for (const event of rankShots(events, { radius })) {
    if (added >= perTick || planned.length >= maxFronts) break;
    if (planned.some((front) => Math.abs(front.x - event.x) <= radius && Math.abs(front.y - event.y) <= radius)) continue;
    planned.push({ id: `${event.x}-${event.y}`, x: event.x, y: event.y });
    added += 1;
  }
  return planned;
};

export const DEFAULT_HASHTAGS = ["#strategygame", "#indiegame", "#browsergame", "#mapgame", "#4x"];

/** The text under the video: the update's title and stories in its order, a call to play, hashtags. */
export const storyCaption = ({ title, stories, day, playUrl, hashtags = DEFAULT_HASHTAGS }) => {
  const lines = [title ?? `24 hours of war, ${day}`];
  for (const story of stories) lines.push(`• ${story.headline}: ${story.text}`);
  lines.push("", `Play free in your browser: ${playUrl}`, hashtags.join(" "));
  return lines.join("\n");
};

/**
 * The story part of a clip, in the update's order: each filmed place is a
 * push-in, followed by its front's timelapse when the front has at least
 * `minFrontFrames`; the stories with nothing filmed are read out together on
 * one card after them (at most `maxUnfilmed`).
 */
export const storySegments = ({ stories = [], shots = [], fronts = [] }, { minFrontFrames = 6, maxUnfilmed = 2 } = {}) => {
  const segments = [];
  for (const shot of shots) {
    segments.push({ type: "push", shot });
    const front = shot.frontId === undefined ? undefined : fronts.find((entry) => entry.id === shot.frontId);
    if (front && front.frames.length >= minFrontFrames) segments.push({ type: "front", shot, front });
  }
  const filmedKeys = new Set(shots.map((shot) => shot.event.key));
  const unfilmed = stories.filter((story) => !filmedKeys.has(story.key)).slice(0, maxUnfilmed);
  if (unfilmed.length > 0) segments.push({ type: "headlines", stories: unfilmed });
  return segments;
};
