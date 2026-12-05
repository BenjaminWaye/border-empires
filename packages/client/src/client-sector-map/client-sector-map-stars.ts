// The galaxy's stars on the Sector Map (docs/sector-map-plan.md §8, owner
// direction 2026-12-04). Every star no sector holds is an unclaimed world: the
// map draws it grey, and picking it offers to fund a new sector on it. Which
// stars are taken comes from the hosting service (GET /hosting/galaxy), read
// when the map opens and at most every REFRESH_MS after; until it answers, the
// galaxy is its base size with only the listed sectors' stars taken.
import { GALAXY_BASE_STAR_COUNT, GALAXY_MAX_STAR_INDEX, galaxyStarPoint, isGalaxyStarIndex } from "@border-empires/shared";

import type { SectorListRow } from "../client-sector-list/client-sector-list.js";
import { projectToBox, type SectorMapView } from "./client-sector-map-clusters.js";

export type GalaxyStars = { starCount: number; held: ReadonlySet<number> };

const EMPTY_GALAXY: GalaxyStars = { starCount: GALAXY_BASE_STAR_COUNT, held: new Set() };
/** A star list longer than this is not believed (the galaxy grows 400 stars at a time from 1,200). */
const MAX_HELD = 100_000;
const REFRESH_MS = 20_000;
const FETCH_TIMEOUT_MS = 8_000;

/** Reads GET /hosting/galaxy's body; undefined when it is not a galaxy. */
export const parseGalaxyStars = (body: unknown): GalaxyStars | undefined => {
  if (!body || typeof body !== "object") return undefined;
  const { starCount, held } = body as { starCount?: unknown; held?: unknown };
  if (!isGalaxyStarIndex(starCount) || starCount < GALAXY_BASE_STAR_COUNT || !Array.isArray(held) || held.length > MAX_HELD) return undefined;
  return { starCount, held: new Set(held.filter((star): star is number => isGalaxyStarIndex(star))) };
};

export const fetchGalaxyStars = async (deps: { apiOrigin: string; fetchImpl?: typeof fetch }): Promise<GalaxyStars | undefined> => {
  const fetchImpl = deps.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  try {
    const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined;
    const response = await fetchImpl(`${deps.apiOrigin}/hosting/galaxy`, signal ? { signal } : undefined);
    return response.ok ? parseGalaxyStars(await response.json()) : undefined;
  } catch {
    return undefined;
  }
};

// One galaxy for the page: both Sector Map hosts (the join card and the in-game map) draw the same stars.
let source: (() => Promise<GalaxyStars | undefined>) | undefined;
let current: GalaxyStars | undefined;
let loadedAt = 0;
let loading = false;
const listeners = new Set<() => void>();

/** Set once at boot where the hosting service is known (client-bootstrap-panel-mounts.ts). */
export const registerGalaxyStarsSource = (next: (() => Promise<GalaxyStars | undefined>) | undefined): void => {
  source = next;
  current = undefined;
  loadedAt = 0;
};

export const galaxyStarsNow = (): GalaxyStars => current ?? EMPTY_GALAXY;

/** Reads the galaxy again unless a read is running or the last one is fresh; listeners hear when it lands. */
export const refreshGalaxyStars = (now: number = Date.now()): void => {
  if (!source || loading || (current && now - loadedAt < REFRESH_MS)) return;
  loading = true;
  void source().then((galaxy) => {
    loading = false;
    loadedAt = now;
    if (!galaxy) return;
    current = galaxy;
    for (const listener of [...listeners]) listener();
  });
};

/** Returns the unsubscribe. */
export const onGalaxyStars = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const STAR_KEY_PREFIX = "star:";
/** The Sector Map's selection key for an unclaimed star. */
export const starKey = (star: number): string => `${STAR_KEY_PREFIX}${star}`;
export const starOfKey = (key: string): number | undefined => {
  const digits = key.startsWith(STAR_KEY_PREFIX) ? key.slice(STAR_KEY_PREFIX.length) : "";
  // Digits only: Number("") is 0, and "star:" is no star.
  if (!/^\d+$/.test(digits)) return undefined;
  const star = Number(digits);
  return isGalaxyStarIndex(star) && star < GALAXY_MAX_STAR_INDEX ? star : undefined;
};

/** Stars a listed sector sits on: taken even before the galaxy read says so. */
const listedStars = (rows: readonly SectorListRow[]): Set<number> => {
  const stars = new Set<number>();
  for (const row of rows) if (row.starIndex !== undefined) stars.add(row.starIndex);
  return stars;
};

/** Every star of the galaxy, sorted into the unclaimed ones and the ones some sector holds. */
export const galaxyStarStates = (galaxy: GalaxyStars, rows: readonly SectorListRow[]): { free: number[]; held: number[] } => {
  const listed = listedStars(rows);
  const free: number[] = [];
  const held: number[] = [];
  for (let star = 0; star < galaxy.starCount; star += 1) (galaxy.held.has(star) || listed.has(star) ? held : free).push(star);
  return { free, held };
};

/** Where a star is drawn in the map's box (percent), for this view. */
export const starPlace = (view: SectorMapView, star: number): { left: number; top: number } => {
  const point = galaxyStarPoint(star);
  return projectToBox(view, point.x, point.y);
};

/** How near (pixels) a tap must be to a star to pick it: about a fingertip. */
export const STAR_PICK_RADIUS_PX = 18;

/** The free star nearest a tap at (left, top) percent of a `boxPx`-wide box, within STAR_PICK_RADIUS_PX. */
export const nearestFreeStar = (free: readonly number[], view: SectorMapView, boxPx: number, left: number, top: number): number | undefined => {
  if (boxPx <= 0) return undefined;
  const limit = (STAR_PICK_RADIUS_PX / boxPx) * 100;
  let best: number | undefined;
  let bestDistance = limit;
  for (const star of free) {
    const place = starPlace(view, star);
    const distance = Math.hypot(place.left - left, place.top - top);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = star;
    }
  }
  return best;
};
