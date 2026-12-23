import { CAPTURE_HOLD_MS } from "@border-empires/shared";

// Crest moments: when a House takes a tile, its Prism (paid) crest rises
// over the tile and blazes in its accent colour, seen by everyone watching
// that ground -- the attacker, and the rival who just lost it
// (client-crest-moment-layer.ts draws them). Cosmetic only: it says nothing
// the map does not already show.
//
// A capture is spotted where tile updates merge (client-tile-merge.ts): a
// tile gaining a new capture-hold deadline that started moments ago. A held
// tile seen later, on reconnect or when the camera pans to it, is not fresh
// and shows nothing.

/** How long one moment lasts on screen. */
export const CREST_MOMENT_MS = 2_600;
/** A capture whose hold began longer ago than this is old news. */
export const CREST_MOMENT_FRESH_MS = 8_000;
/** One House's captures this close together share one moment (a town and its plots, an "all connected" attack). */
export const CREST_MOMENT_OWNER_GAP_MS = 1_500;
/** Bounded: at most this many moments wait or play at once. */
export const CREST_MOMENT_MAX = 6;

export type CrestMoment = { readonly id: number; readonly x: number; readonly y: number; readonly ownerId: string; readonly startedAt: number };

let moments: CrestMoment[] = [];
let nextId = 1;
/** Whether a House would show a moment (it shows a Prism crest); set by the moment layer. */
let ownerShowsMoment: (ownerId: string) => boolean = () => true;

/** The moment layer registers which Houses show a moment, so the others never take a slot. */
export const setCrestMomentOwnerFilter = (filter: ((ownerId: string) => boolean) | undefined): void => {
  ownerShowsMoment = filter ?? (() => true);
};

/** Records a capture seen in a tile update; ignores a hold that is not fresh, or a House's capture right after its last. */
export const noteCaptureForCrestMoment = (x: number, y: number, ownerId: string | undefined, holdUntil: number, nowMs: number = Date.now()): void => {
  if (!ownerId || !ownerShowsMoment(ownerId)) return;
  const startedAt = holdUntil - CAPTURE_HOLD_MS;
  if (startedAt < nowMs - CREST_MOMENT_FRESH_MS || startedAt > nowMs + CREST_MOMENT_FRESH_MS) return;
  if (moments.some((moment) => moment.ownerId === ownerId && nowMs - moment.startedAt < CREST_MOMENT_OWNER_GAP_MS)) return;
  moments.push({ id: nextId++, x, y, ownerId, startedAt: nowMs });
  if (moments.length > CREST_MOMENT_MAX) moments = moments.slice(-CREST_MOMENT_MAX);
};

/** The moments still playing, oldest first; finished ones are dropped. */
export const liveCrestMoments = (nowMs: number = Date.now()): readonly CrestMoment[] => {
  if (moments.some((moment) => nowMs - moment.startedAt >= CREST_MOMENT_MS)) moments = moments.filter((moment) => nowMs - moment.startedAt < CREST_MOMENT_MS);
  return moments;
};

/** Whether any moment is waiting or playing: most frames have none. */
export const hasCrestMoments = (): boolean => moments.length > 0;

/** Test-only: forget every moment. */
export const resetCrestMoments = (): void => {
  moments = [];
  ownerShowsMoment = () => true;
};
