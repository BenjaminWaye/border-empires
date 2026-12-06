// Pure planning for the marketing clips (no browser, no ffmpeg, no I/O):
// which places on the map are worth a zoomed-in shot, the zoom steps of a
// push-in, the timing of a timelapse, and the post caption. record.mjs and
// build-clip.mjs do the side effects; this file is what the tests pin.
//
// Every event comes from the public GET /api/activity response, which already
// ranks the day's stories (apps/realtime-gateway/src/activity-api/daily-story.ts)
// and carries tile coordinates for the places they happened. Nothing here adds
// tracking on the server.

/** Two events closer than this (in tiles, on either axis) are the same place: one shot covers both. */
export const SAME_PLACE_TILES = 12;

const isTile = (value) => Number.isFinite(value?.x) && Number.isFinite(value?.y);

const slug = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/**
 * Every event in an /api/activity response that has a place on the map, as
 * { key, kind, headline, text, x, y, significance }. Daily-story events keep
 * their own significance (non-negative, comparable only within one day); the
 * raw battle and hotspot rows, which have no headline of their own, rank
 * below any story at the same place and are only used when no story covers it.
 */
export const locatedEvents = (activity) => {
  const events = [];
  for (const event of activity?.dailyStory ?? []) {
    if (!isTile(event)) continue;
    events.push({
      key: `${event.type}:${event.x},${event.y}`,
      kind: event.type,
      headline: event.headline,
      text: event.text,
      x: event.x,
      y: event.y,
      significance: Number(event.significance) || 0
    });
  }
  const battle = activity?.biggestBattle24h;
  if (isTile(battle)) {
    const defender = battle.defenderName ?? "the wilds";
    events.push({
      key: `BATTLE:${battle.x},${battle.y}:${battle.at ?? ""}`,
      kind: "BATTLE",
      headline: "Bloodiest battle",
      text: `${battle.attackerName} against ${defender}`,
      x: battle.x,
      y: battle.y,
      significance: 0
    });
  }
  for (const spot of activity?.frontlineHotspots ?? []) {
    if (!isTile(spot)) continue;
    const sides = (spot.contestedByNames ?? []).filter(Boolean);
    events.push({
      key: `HOTSPOT:${spot.x},${spot.y}`,
      kind: "HOTSPOT",
      headline: "Contested ground",
      text: sides.length > 1 ? `${sides.slice(0, -1).join(", ")} and ${sides.at(-1)}` : `Changed hands ${spot.flips24h} times`,
      x: spot.x,
      y: spot.y,
      significance: -1 + Math.min(0.9, (Number(spot.flips24h) || 0) / 100)
    });
  }
  return events;
};

const samePlace = (a, b, radius) => Math.abs(a.x - b.x) <= radius && Math.abs(a.y - b.y) <= radius;

/** Highest significance first; one event per place, so two stories about one front get one shot. */
export const rankShots = (events, { radius = SAME_PLACE_TILES } = {}) => {
  const ordered = [...events].sort((a, b) => b.significance - a.significance || a.key.localeCompare(b.key));
  const kept = [];
  for (const event of ordered) {
    if (kept.some((other) => samePlace(other, event, radius))) continue;
    kept.push(event);
  }
  return kept;
};

/**
 * Events not yet filmed: not in `seenKeys`, and not at a place already filmed
 * today (`seenPlaces`), so a hotspot that keeps flipping all day is shot once.
 */
export const unfilmedShots = (events, { seenKeys, seenPlaces, radius = SAME_PLACE_TILES }) =>
  rankShots(events, { radius }).filter(
    (event) => !seenKeys.has(event.key) && !seenPlaces.some((place) => samePlace(place, event, radius))
  );

/** A folder-safe id for an event's shot directory, stable for the same event. */
export const shotId = (event) => `${slug(event.kind)}-${event.x}-${event.y}`;

/**
 * Camera zoom levels (the client's pixels per tile) for a push-in from `from`
 * to `to`. Geometric, so each step looks like the same amount of zoom.
 */
export const pushInZooms = ({ from, to, steps }) => {
  if (!(from > 0) || !(to > 0) || !Number.isInteger(steps) || steps < 2) throw new Error("pushInZooms needs from > 0, to > 0 and at least 2 steps");
  const ratio = (to / from) ** (1 / (steps - 1));
  return Array.from({ length: steps }, (_, index) => Math.round(from * ratio ** index * 10) / 10);
};

/** The UTC day a capture belongs to, as YYYY-MM-DD: one folder and one clip per day. */
export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * How long each timelapse frame stays on screen so `frameCount` frames fill
 * `targetSeconds`, clamped so a short day isn't a slideshow and a long one
 * isn't a blur. Returns { frameSeconds, totalSeconds }.
 */
export const timelapseTiming = (frameCount, { targetSeconds = 12, minFrameSeconds = 1 / 15, maxFrameSeconds = 0.5 } = {}) => {
  if (frameCount <= 0) return { frameSeconds: 0, totalSeconds: 0 };
  const frameSeconds = Math.min(maxFrameSeconds, Math.max(minFrameSeconds, targetSeconds / frameCount));
  return { frameSeconds, totalSeconds: frameSeconds * frameCount };
};

/**
 * Frames to use when there are more than the timelapse can show: an even
 * spread that always keeps the first and the last.
 */
export const sampleFrames = (frames, maxFrames) => {
  if (frames.length <= maxFrames) return [...frames];
  if (maxFrames < 2) return frames.slice(-1);
  const step = (frames.length - 1) / (maxFrames - 1);
  return Array.from({ length: maxFrames }, (_, index) => frames[Math.round(index * step)]);
};

export const DEFAULT_HASHTAGS = ["#strategygame", "#indiegame", "#browsergame", "#mapgame", "#4x"];

/** The text to paste under the video: the lead story, the other shots, a call to play, hashtags. */
export const postCaption = (shots, { day, playUrl, hashtags = DEFAULT_HASHTAGS }) => {
  const lines = [];
  const [lead, ...rest] = shots;
  lines.push(lead ? lead.text || lead.headline : `24 hours of war, ${day}`);
  for (const shot of rest) lines.push(`• ${shot.headline}: ${shot.text}`);
  lines.push("");
  lines.push(`Play free in your browser: ${playUrl}`);
  lines.push(hashtags.join(" "));
  return lines.join("\n");
};

/**
 * What the recorder must not film again, from the shot records of today and
 * of yesterday. The activity feed covers the trailing 24 hours, so at UTC
 * midnight it still lists battles filmed into yesterday's folder; only
 * today's shots count against today's budget.
 */
export const filmedState = (todayShots, yesterdayShots = []) => {
  const all = [...todayShots, ...yesterdayShots];
  return { seenKeys: new Set(all.map((shot) => shot.event.key)), seenPlaces: all.map((shot) => shot.event), count: todayShots.length };
};

/**
 * Where the day's wide frame looks: the top-ranked battle. (An average of
 * several battles can land on empty map between them, and the wide frame
 * covers only ~45x80 tiles.) Undefined when the feed has no located event.
 */
export const wideCentreFor = (events) => {
  const [top] = rankShots(events);
  return top ? { x: top.x, y: top.y } : undefined;
};

/** JSON lines, skipping a line a crash left half-written instead of losing the whole file. */
export const parseJsonLines = (text) =>
  text
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
