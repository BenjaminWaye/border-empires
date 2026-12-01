// The one drone flight each food step may ask for, remembered across reloads.
//
// First-15 playtest round 4 (pt-snacker, 2026-11-29): "No food nearby: tap the marked ground, then Explore
// and Go" came up three times in a row at step 5/17. Each flight found tiles and a waystation but no grain
// or fish, and the player burned 8 → 3 drone charges. The step's flight cap counted flights in page memory
// (tutorial-guide-input.ts's flightsSeen), and a check-in player reopens the app between visits: every
// reload started the count again at 0, so the cap never came.
//
// Now each food step records, in localStorage, the newest flight it has seen when it first comes up (the
// baseline), and then the first flight launched after that. Once that flight has landed the step's Explore
// ask is spent, whatever the flight found: food in reach is picked up by the step's first fallback anyway.
// Bounded: one entry per food step id, reset when the player or the guide's season changes.

import type { ScoutDroneFlight } from "@border-empires/shared";
import { debugAuthIdentityKeyForEmail } from "../client-debug/client-debug.js";
import { readGuideProgress } from "./tutorial-guide-storage.js";

/** The guide steps that ask for food (tutorial-guide-steps.ts). */
export const GUIDE_FOOD_STEP_IDS = ["foothold-take-food", "build-food-slot"] as const;
export type GuideFoodStepId = (typeof GUIDE_FOOD_STEP_IDS)[number];

export const isGuideFoodStepId = (id: string | undefined): id is GuideFoodStepId => (GUIDE_FOOD_STEP_IDS as readonly string[]).includes(id ?? "");

/**
 * "unseen": the step has never been on the card. "unused": it has, and hasn't had its flight. "flying": its flight
 * is in the air. "spent": its flight has landed.
 */
export type GuideFoodExploreStatus = "unseen" | "unused" | "flying" | "spent";

type StepRecord = { baseline: number; flight?: { launchedAt: number; landsAt: number } };
type FoodExploreRecord = { me: string; seasonId: string; steps: Partial<Record<GuideFoodStepId, StepRecord>> };

const STORAGE_KEY = "be-tutorial-guide-food-explore";
const scopedKey = (authEmail?: string | null): string => `${STORAGE_KEY}:${debugAuthIdentityKeyForEmail(authEmail)}`;

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

const sanitizeStep = (value: unknown): StepRecord | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as { baseline?: unknown; flight?: { launchedAt?: unknown; landsAt?: unknown } };
  if (!isNumber(raw.baseline)) return undefined;
  const flight = raw.flight && isNumber(raw.flight.launchedAt) && isNumber(raw.flight.landsAt) ? { launchedAt: raw.flight.launchedAt, landsAt: raw.flight.landsAt } : undefined;
  return flight ? { baseline: raw.baseline, flight } : { baseline: raw.baseline };
};

const readStored = (key: string): FoodExploreRecord | undefined => {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { me?: unknown; seasonId?: unknown; steps?: Record<string, unknown> };
    if (typeof parsed.me !== "string" || typeof parsed.seasonId !== "string") return undefined;
    const steps: FoodExploreRecord["steps"] = {};
    for (const id of GUIDE_FOOD_STEP_IDS) {
      const step = sanitizeStep(parsed.steps?.[id]);
      if (step) steps[id] = step;
    }
    return { me: parsed.me, seasonId: parsed.seasonId, steps };
  } catch {
    return undefined;
  }
};

// Read every frame by the guide: localStorage once per account, then this mirror (one entry per sign-in).
const memory = new Map<string, FoodExploreRecord | undefined>();

const recordFor = (authEmail: string | null | undefined, me: string): FoodExploreRecord => {
  const key = scopedKey(authEmail);
  if (!memory.has(key)) memory.set(key, readStored(key));
  const seasonId = readGuideProgress(authEmail).seasonId;
  const stored = memory.get(key);
  return stored && stored.me === me && stored.seasonId === seasonId ? stored : { me, seasonId, steps: {} };
};

const write = (authEmail: string | null | undefined, record: FoodExploreRecord): void => {
  const key = scopedKey(authEmail);
  memory.set(key, record);
  try {
    window.localStorage.setItem(key, JSON.stringify(record));
  } catch {
    // Restricted storage: the record still holds for this page.
  }
};

export type GuideFoodExploreState = { authEmail?: string | null; me: string; scoutDroneFlight?: ScoutDroneFlight | undefined };

/** Each guide frame, with the step on the card (undefined while waiting): sets the step's baseline, then catches its flight. */
export const noteGuideFoodStep = (state: GuideFoodExploreState, stepId: string | undefined): void => {
  if (!state.me || !isGuideFoodStepId(stepId)) return;
  const record = recordFor(state.authEmail, state.me);
  const step = record.steps[stepId];
  const flight = state.scoutDroneFlight;
  if (!step) {
    write(state.authEmail, { ...record, steps: { ...record.steps, [stepId]: { baseline: flight?.launchedAt ?? 0 } } });
    return;
  }
  if (step.flight || !flight || flight.launchedAt <= step.baseline) return;
  write(state.authEmail, { ...record, steps: { ...record.steps, [stepId]: { ...step, flight: { launchedAt: flight.launchedAt, landsAt: flight.landsAt } } } });
};

/** `live`: the drone's current flight; when it is the step's own, its landing time wins (a flight can be extended). */
export const guideFoodExploreStatus = (
  authEmail: string | null | undefined,
  me: string,
  stepId: GuideFoodStepId,
  nowMs: number,
  live?: ScoutDroneFlight
): GuideFoodExploreStatus => {
  const step = recordFor(authEmail, me).steps[stepId];
  if (!step) return "unseen";
  const flight = step.flight;
  if (!flight) return "unused";
  const landsAt = live && live.launchedAt === flight.launchedAt ? live.landsAt : flight.landsAt;
  return landsAt > nowMs ? "flying" : "spent";
};

/** The step has been on the card (its baseline is recorded). */
export const guideFoodStepSeen = (authEmail: string | null | undefined, me: string, stepId: GuideFoodStepId): boolean =>
  recordFor(authEmail, me).steps[stepId] !== undefined;

/** Test-only: forgets the in-memory mirror (a page reload), keeping localStorage. */
export const resetGuideFoodExploreMemoryForTests = (): void => {
  memory.clear();
};
