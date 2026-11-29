// Land here without a second click (docs/sector-map-plan.md §4.2). Landing in
// another sector means loading the page again on that server, where the join
// card would ask a second time. So "Land here" on the Sector Map leaves a
// short-lived note in sessionStorage, and the page that loads reads it once:
// if it is this server, this contest, and the account has no House here, it
// sends JoinSeason at once. Anything else (expired, contest changed, another
// server) drops the note and shows the normal join card. A refusal (full, no
// landing site) comes back through the usual JoinSeason error paths.
//
// The player read the sector card's warning before pressing Land here, so the
// GDD's "the join screen is always shown" is met by the card (Q2, 2026-11-28).
import type { StorageLike } from "../client-hosted-sectors/client-hosted-sector-session.js";

export const LAND_INTENT_STORAGE_KEY = "be-sector-land-intent";
export const LAND_INTENT_TTL_MS = 120_000;

/** `target`: "public", or "hosted:<sectorId>" (the sector list row key). */
export type LandIntent = { target: string; seasonId: string; createdAt: number };

export const PUBLIC_SECTOR_TARGET = "public";
export const hostedSectorTarget = (sectorId: string): string => `hosted:${sectorId}`;

/** The target this page plays on: its hosted sector, or the public one. */
export const sectorTargetOf = (hostedSectorId: string | undefined): string =>
  hostedSectorId ? hostedSectorTarget(hostedSectorId) : PUBLIC_SECTOR_TARGET;

export const writeLandIntent = (storage: StorageLike | undefined, intent: LandIntent): void => {
  try {
    storage?.setItem(LAND_INTENT_STORAGE_KEY, JSON.stringify(intent));
  } catch {
    // Storage blocked: the join card simply asks again on arrival.
  }
};

export const clearLandIntent = (storage: StorageLike | undefined): void => {
  try {
    storage?.removeItem(LAND_INTENT_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
};

export const readLandIntent = (storage: StorageLike | undefined): LandIntent | undefined => {
  try {
    const raw = storage?.getItem(LAND_INTENT_STORAGE_KEY);
    if (!raw) return undefined;
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (typeof value.target !== "string" || typeof value.seasonId !== "string" || typeof value.createdAt !== "number") return undefined;
    return { target: value.target, seasonId: value.seasonId, createdAt: value.createdAt };
  } catch {
    return undefined;
  }
};

/** Valid for this page: same server, same contest (when both are known), and not older than two minutes. */
export const landIntentMatches = (intent: LandIntent, here: { target: string; seasonId: string }, nowMs: number): boolean => {
  const age = nowMs - intent.createdAt;
  if (!(age >= 0 && age <= LAND_INTENT_TTL_MS)) return false;
  if (intent.target !== here.target) return false;
  return !intent.seasonId || !here.seasonId || intent.seasonId === here.seasonId;
};

// The note is taken off storage the first time this page asks, whatever happens next: a note
// left behind (the page had a House here, or the join card never showed) must not land a later
// visit to that sector without its join card. undefined = not taken yet.
let pageIntent: LandIntent | null | undefined;

/** Reads the note once per page load and removes it from storage. Call early in boot. */
export const takePageLandIntent = (storage: StorageLike | undefined): LandIntent | undefined => {
  if (pageIntent === undefined) {
    pageIntent = readLandIntent(storage) ?? null;
    clearLandIntent(storage);
  }
  return pageIntent ?? undefined;
};

/** Tests only: forget what this page took. */
export const resetPageLandIntent = (): void => {
  pageIntent = undefined;
};

export type LandFromIntentInput = {
  storage: StorageLike | undefined;
  here: { target: string; seasonId: string };
  nowMs: number;
  /** Sends JoinSeason; false when it could not be sent yet (not signed in), so the note is kept for the next render. */
  joinSeason: () => boolean;
};

/** Called while the join card would be shown. True when JoinSeason was sent from the note; the note is used at most once. */
export const landFromIntent = ({ storage, here, nowMs, joinSeason }: LandFromIntentInput): boolean => {
  const intent = takePageLandIntent(storage);
  if (!intent) return false;
  if (!landIntentMatches(intent, here, nowMs)) {
    pageIntent = null;
    return false;
  }
  if (!joinSeason()) return false;
  pageIntent = null;
  return true;
};
