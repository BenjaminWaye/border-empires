// A short-lived marker on the map where something the player did was confirmed by the server: "+1 tile"
// on a claimed tile, "Hydrogarden started" on its tile, "Trade agreed" on the other House's land
// (first-15 playtest round 1: no "accepted!" moment, builds and claims closed with no confirmation).
// It replaces a top-of-screen toast: the owner asked for indicators on the map that fade, with an arrow
// at the screen edge when the tile is off-screen (2026-11-28). Callers raise a marker only on a server
// message, never when the order is sent. The one exception is showQueuePlaceMarker: a tile's place in the
// expansion queue is client-owned state, not a server confirmation (2026-12-13: it replaced a warn-tone
// "Expansion queued" popup that read like an error). client-action-marker-layer.ts draws them.
//
// A marker respects the notice gate (client-notice-gate.ts): while a sheet or modal covers the map, or the
// player is mid-tap, it waits, and its fade clock starts only once the map is clear. A deal agreed while
// the Diplomacy screen is open still shows when the player closes it. A marker that waits too long is dropped.

import { wrappedChebyshevDistance } from "@border-empires/shared";

/** How long a marker is on screen once shown: a pulse, the label, then a fade. */
export const ACTION_MARKER_MS = 4_000;
/** A longer line (a march's result) takes longer to read; players never reached its end (fast playtest run 7, pt-warlord). */
export const LONG_ACTION_MARKER_MS = 8_000;
const LONG_LABEL_CHARS = 28;
/** A lost fight reports only here, so it stays up as long as a win (missed in 4 s, fast playtest run 13, pt-oldphone). */
export const LOST_FIGHT_LABEL = "Beaten back";
export const actionMarkerLifeMs = (label: string, win = false): number => (win || label.startsWith(LOST_FIGHT_LABEL) || label.length > LONG_LABEL_CHARS ? LONG_ACTION_MARKER_MS : ACTION_MARKER_MS);
/** A marker held back by the notice gate longer than this is dropped unseen (stale news). */
export const ACTION_MARKER_WAIT_MS = 60_000;
/** At most this many markers at once; the oldest goes first. */
export const ACTION_MARKER_CAP = 8;
/** The fade-out takes this last share of a marker's life. */
const FADE_OUT_SHARE = 0.4;
const FADE_IN_MS = 150;

export type ActionMarker = {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly label: string;
  /** A prize won in a fight (a camp, an AFC): drawn larger, in gold, and kept up longer. */
  readonly win: boolean;
  /** When it was raised; a time still to come holds it back until then (a module that has not touched down yet). */
  readonly queuedAt: number;
  /** When the marker was first shown; undefined while the notice gate holds it. */
  startedAt: number | undefined;
};

export type ShownActionMarker = ActionMarker & { startedAt: number };

let nextId = 1;
const markers: ActionMarker[] = [];

/** Puts a marker on tile (x, y), `delayMs` from now. A newer marker on the same tile replaces the old one, once it is due. */
export const showActionMarker = (x: number, y: number, label: string, nowMs = Date.now(), delayMs = 0, win = false): void => {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !label.trim()) return;
  const same = markers.findIndex((marker) => marker.x === x && marker.y === y && marker.queuedAt <= nowMs);
  if (same >= 0 && delayMs === 0) markers.splice(same, 1);
  markers.push({ id: nextId++, x, y, label: label.trim(), win, queuedAt: nowMs + delayMs, startedAt: undefined });
  while (markers.length > ACTION_MARKER_CAP) markers.shift();
};

/** Won land with nothing else to say about it. */
const PLAIN_WIN_LABEL = "Victory";
const TILES_TAKEN = /^(\d+) tiles taken$/;
/** Wins this close share one marker. */
const WINS_MERGE_TILES = 5;

/**
 * A plain "Victory" on (x, y). A march takes several tiles of open land at once, and their labels lay on top of each
 * other over the fight (six-player playtest 2026-12-31, pt-warlord): wins nearby count up on one marker instead.
 */
export const showWinMarker = (x: number, y: number, label: string, nowMs = Date.now(), win = false): void => {
  if (label !== PLAIN_WIN_LABEL || win) return showActionMarker(x, y, label, nowMs, 0, win);
  const near = markers.findIndex((marker) => (marker.label === PLAIN_WIN_LABEL || TILES_TAKEN.test(marker.label)) && wrappedChebyshevDistance(marker.x, marker.y, x, y) <= WINS_MERGE_TILES);
  const [other] = near >= 0 ? markers.splice(near, 1) : [];
  const before = other ? Number(TILES_TAKEN.exec(other.label)?.[1] ?? 1) : 0;
  showActionMarker(x, y, before > 0 ? `${before + 1} tiles taken` : label, nowMs);
};

const QUEUE_PLACE_PREFIX = "Queued #";

/**
 * Marks a tile with its place in the expansion queue ("Queued #2"). Only one such marker lives at a time,
 * so rapid taps never push server confirmations ("+1 tile", "Trade agreed") out of the ACTION_MARKER_CAP pool.
 */
export const showQueuePlaceMarker = (x: number, y: number, place: number, nowMs = Date.now()): void => {
  for (let i = markers.length - 1; i >= 0; i -= 1) {
    if (markers[i]?.label.startsWith(QUEUE_PLACE_PREFIX)) markers.splice(i, 1);
  }
  showActionMarker(x, y, `${QUEUE_PLACE_PREFIX}${place}`, nowMs);
};

/**
 * The markers to draw now, oldest first. Drops finished and stale ones. While `held` (the notice gate is
 * closed) nothing new starts; once it opens, every waiting marker starts its clock at `nowMs`.
 */
export const liveActionMarkers = (nowMs: number, held: boolean): ShownActionMarker[] => {
  const live: ShownActionMarker[] = [];
  for (let i = markers.length - 1; i >= 0; i -= 1) {
    const marker = markers[i];
    if (!marker) continue;
    const done = marker.startedAt === undefined ? nowMs - marker.queuedAt > ACTION_MARKER_WAIT_MS : nowMs - marker.startedAt >= actionMarkerLifeMs(marker.label, marker.win);
    if (done) markers.splice(i, 1);
  }
  for (const marker of [...markers]) {
    if (marker.startedAt === undefined && !held && nowMs >= marker.queuedAt) {
      marker.startedAt = nowMs;
      const replaced = live.findIndex((other) => other.x === marker.x && other.y === marker.y);
      if (replaced >= 0) markers.splice(markers.indexOf(live.splice(replaced, 1)[0]!), 1);
    }
    if (marker.startedAt !== undefined) live.push(marker as ShownActionMarker);
  }
  return live;
};

/** 0..1 opacity: a quick fade in, full strength, then a fade over the last part of its life. */
export const actionMarkerOpacity = (marker: ShownActionMarker, nowMs: number): number => {
  const age = nowMs - marker.startedAt;
  const life = actionMarkerLifeMs(marker.label, marker.win);
  if (age < 0 || age >= life) return 0;
  const fadeInto = Math.min(1, age / FADE_IN_MS);
  const fadeStart = life * (1 - FADE_OUT_SHARE);
  const fadeOut = age <= fadeStart ? 1 : 1 - (age - fadeStart) / (life - fadeStart);
  return Math.max(0, Math.min(1, fadeInto * fadeOut));
};

/** How long the word on a fight has the map to itself before an unasked card may cover it. */
export const FIGHT_RESULT_READ_MS = 6_000;
/** A fight just ended and its result ("Camp taken", "Victory", "Beaten back") is on the map, or about to be. */
export const fightResultShowing = (nowMs: number): boolean =>
  markers.some((marker) => (marker.win || marker.label.startsWith(LOST_FIGHT_LABEL) || marker.label.startsWith(PLAIN_WIN_LABEL) || TILES_TAKEN.test(marker.label)) && nowMs - (marker.startedAt ?? marker.queuedAt) < FIGHT_RESULT_READ_MS);

/** Test helper. */
export const resetActionMarkers = (): void => {
  markers.length = 0;
};

/** Every marker, shown or waiting (the layer skips its frame work when there are none). */
export const pendingActionMarkers = (): readonly ActionMarker[] => markers;
