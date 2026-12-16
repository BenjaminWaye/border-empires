// Pure planning that ties a clip to the Sector's daily update (no I/O).
//
// The daily update (the Discord Sector summary, apps/realtime-gateway/src/
// discord-sector-summary/) goes out at 07:00 Europe/Stockholm and tells the
// daily story of GET /api/activity: the 24 hours before it. A "story day" is
// that same window, 07:00 to 07:00 Stockholm, named by the date it starts.
// The recorder files every capture under its story day, films the update's
// places when the day closes at 07:00, and the clip follows the update's order.

import { rankShots } from "./clip-plan.mjs";

/**
 * Two places closer than this (tiles, either axis) are one place. A front
 * frame at zoom 32 shows about ±8 tiles across the 540px viewport, so a story
 * within 6 tiles of a front's centre is on screen in that front's frames.
 */
export const PLACE_RADIUS = 6;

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
export const storyBeats = (dailyStory, fallback = [], { maxShots = 4, radius = PLACE_RADIUS } = {}) => {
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
export const frontFor = (event, fronts, { radius = PLACE_RADIUS } = {}) =>
  [...fronts]
    .filter((front) => Math.abs(front.x - event.x) <= radius && Math.abs(front.y - event.y) <= radius)
    .sort((a, b) => b.frames.length - a.frames.length || a.id.localeCompare(b.id))[0];

/**
 * Where to film fronts this tick: the busiest places in the current feed, up
 * to `maxFronts`. A place within `radius` of an existing front is filmed at
 * that front's own centre (so its timelapse doesn't jump); at most `perTick`
 * new fronts start per tick. A front that drops out of the feed's top places
 * stops being filmed, so the day's early fighting can't hold every slot.
 */
export const planFronts = (events, fronts, { perTick = 3, maxFronts = 8, radius = PLACE_RADIUS } = {}) => {
  const near = (a, b) => Math.abs(a.x - b.x) <= radius && Math.abs(a.y - b.y) <= radius;
  const planned = [];
  let added = 0;
  for (const event of rankShots(events, { radius })) {
    if (planned.length >= maxFronts) break;
    if (planned.some((front) => near(front, event))) continue;
    const existing = fronts.find((front) => near(front, event));
    if (existing) planned.push({ id: existing.id, x: existing.x, y: existing.y, ...(existing.camera ? { camera: existing.camera } : {}) });
    else if (added < perTick) {
      planned.push({ id: `${event.x}-${event.y}`, x: event.x, y: event.y });
      added += 1;
    }
  }
  return planned;
};

export const DEFAULT_HASHTAGS = ["#strategygame", "#indiegame", "#mobilegame", "#mapgame", "#4x"];

/** Where the clip sends people: the stores, not the browser game. */
export const STORE_LINKS = Object.freeze([
  { label: "App Store", url: "https://apps.apple.com/us/app/border-empires/id6825524099" },
  { label: "Google Play", url: "https://play.google.com/store/apps/details?id=com.borderempires.game" }
]);

/** Instagram's caption limit; Facebook's is far higher. */
export const CAPTION_MAX = 2_200;

/**
 * The text under the video: the update's title and stories in its order, a
 * call to play, hashtags. Stories are dropped from the end until it fits.
 */
export const storyCaption = ({ title, stories, day, links = STORE_LINKS, hashtags = DEFAULT_HASHTAGS }) => {
  const build = (count) =>
    [
      title ?? `24 hours of war, ${day}`,
      ...stories.slice(0, count).map((story) => (story.text ? `• ${story.headline}: ${story.text}` : `• ${story.headline}`)),
      "",
      "Free on iPhone and Android:",
      ...links.map((link) => `${link.label}: ${link.url}`),
      hashtags.join(" ")
    ].join("\n");
  let count = stories.length;
  while (count > 0 && build(count).length > CAPTION_MAX) count -= 1;
  return build(count);
};

/** How much a front changed over the day: the mean per-channel difference
 * (0-255) between two same-sized raw RGB renders of its first and last frame. */
export const frameChange = (first, last) => {
  if (first.length === 0 || first.length !== last.length) return 0;
  let total = 0;
  for (let index = 0; index < first.length; index += 1) total += Math.abs(first[index] - last[index]);
  return total / first.length;
};

/**
 * Whether anything valuable happened in a front's frame between two of its
 * frames (`valuables` from the recorder): a town, building or resource got a
 * new owner, or a town or building went up (a kind other than "resource" new
 * on a tile). True or false, or undefined when fewer than two frames carry
 * valuables (recorded before the client had the hook) and nothing can be said.
 */
export const frontHadAction = (frames) => {
  const recorded = frames.filter((frame) => Array.isArray(frame.valuables));
  if (recorded.length < 2) return undefined;
  for (let index = 1; index < recorded.length; index += 1) {
    const before = new Map(recorded[index - 1].valuables.map((tile) => [`${tile.x},${tile.y}`, tile]));
    for (const tile of recorded[index].valuables) {
      const earlier = before.get(`${tile.x},${tile.y}`);
      const earlierKinds = new Set(earlier?.kinds ?? []);
      if (tile.kinds.some((kind) => kind !== "resource" && !earlierKinds.has(kind))) return true;
      if (earlier && (earlier.ownerId ?? null) !== (tile.ownerId ?? null)) return true;
    }
  }
  return false;
};

/**
 * The clip's story beats. Places are ordered by how much their front changed
 * (`change`, front id -> frameChange), so the clip opens on the most visible
 * fighting: that front's timelapse comes first, as the hook, then its push-in
 * names it. Every other place is a push-in followed by its front's timelapse.
 * Places with no usable front keep the update's order, after those with one.
 * A day whose update names fewer than `minPlaces` places is filled up with
 * the busiest other fronts the recorder filmed (where something valuable
 * changed hands first, then most changed), each a timelapse of its own
 * marked `extra`, so a quiet update still shows several battles.
 * The update's stories with no place to film end on one card.
 */
export const storySegments = (
  { stories = [], shots = [], fronts = [], change = new Map() },
  { minFrontFrames = 6, maxUnfilmed = 2, minPlaces = 4, minExtraFrames = 18 } = {}
) => {
  const places = shots.map((shot, order) => {
    const front = shot.frontId === undefined ? undefined : fronts.find((entry) => entry.id === shot.frontId);
    return { shot, order, front: front && front.frames.length >= minFrontFrames ? front : undefined };
  });
  const hadAction = (place) => (place.front && frontHadAction(place.front.frames) === true ? 1 : 0);
  const score = (place) => (place.front ? (change.get(place.front.id) ?? 0) : -1);
  places.sort((a, b) => hadAction(b) - hadAction(a) || score(b) - score(a) || a.order - b.order);
  const segments = [];
  for (const [index, { shot, front }] of places.entries()) {
    if (index === 0 && front) {
      segments.push({ type: "front", shot, front, opener: true }, { type: "push", shot });
      continue;
    }
    segments.push({ type: "push", shot });
    if (front) segments.push({ type: "front", shot, front, quiet: frontHadAction(front.frames) === false });
  }
  const used = new Set(places.map((place) => place.shot.frontId));
  // Two places can share one front: count the distinct ground the update already shows.
  const shown = new Set(places.map((place) => place.front?.id ?? `shot-${place.order}`)).size;
  const extras = fronts
    .filter((front) => !used.has(front.id) && front.frames.length >= minExtraFrames)
    .map((front) => ({ front, action: frontHadAction(front.frames) }))
    .sort((a, b) => (b.action === true) - (a.action === true) || (change.get(b.front.id) ?? 0) - (change.get(a.front.id) ?? 0) || b.front.frames.length - a.front.frames.length)
    .slice(0, Math.max(0, minPlaces - shown));
  // No place of the update has a front to open on: the best extra opens instead of the fixed wide view.
  if (segments[0]?.opener !== true && extras.length > 0) segments.unshift({ type: "front", front: extras.shift().front, opener: true });
  for (const { front, action } of extras) segments.push({ type: "front", front, extra: true, quiet: action === false });
  const filmedKeys = new Set(shots.map((shot) => shot.event.key));
  const unfilmed = stories.filter((story) => !filmedKeys.has(story.key)).slice(0, maxUnfilmed);
  if (unfilmed.length > 0) segments.push({ type: "headlines", stories: unfilmed });
  return segments;
};
