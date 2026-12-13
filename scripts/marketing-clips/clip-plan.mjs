// Pure planning for the marketing clips (no browser, no ffmpeg, no I/O):
// which places on the map are worth a zoomed-in shot, the zoom steps of a
// push-in and the timing of a timelapse. story-plan.mjs ties a clip to the
// daily update; record.mjs and build-clip.mjs do the side effects.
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

/**
 * Where the day's wide frame looks: the top-ranked battle. (An average of
 * several battles can land on empty map between them, and the wide frame
 * covers only ~45x80 tiles.) Undefined when the feed has no located event.
 */
/** Rows of the world and of each polar mountain band (WORLD_HEIGHT and POLAR_BAND in packages/shared). */
export const WORLD_ROWS = 320;
export const POLAR_ROWS = 11;

/**
 * A camera centre for (x, y) whose frame keeps off the polar mountains, which
 * fill a frame's top or bottom third near y 0 or 320 (the world wraps there).
 * The tilted camera sees farther up than down: measured on the 2026-12-12/13
 * frames, about 1.1 and 0.8 times the flat half-height. The subject stays at
 * least `keep` tiles inside the frame, so a place by a pole is shifted as far
 * as that allows rather than out of shot.
 */
export const offPoles = ({ x, y }, { zoom, viewHeight = 960, keep = 0, worldRows = WORLD_ROWS, polarRows = POLAR_ROWS }) => {
  const half = viewHeight / 2 / zoom;
  const up = Math.ceil(half * 1.1);
  const down = Math.ceil(half * 0.8);
  const lowest = polarRows + up;
  const highest = worldRows - polarRows - down;
  if (lowest > highest) return { x, y };
  const clamped = Math.min(Math.max(y, lowest), highest);
  const shifted = clamped > y ? Math.min(clamped, y + Math.max(0, up - keep)) : Math.max(clamped, y - Math.max(0, down - keep));
  return { x, y: Math.round(shifted) };
};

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
