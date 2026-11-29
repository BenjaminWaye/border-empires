// @vitest-environment happy-dom
// First-15 playtest round 4 (2026-11-29). Each case failed before the fix:
//   - pt-snacker: "No food nearby: tap the marked ground, then Explore and Go" three times in a row at step 5/17.
//     Every flight found tiles and a waystation but no grain or fish; the player reopened the app between
//     visits, which reset the guide's flight cap, and burned 8 → 3 drone charges.
//   - pt-optimiser: the Farm Plot step marked (452, 64), "Beyond your reach", whose menu had no Farm Plot.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tileKey, type ScoutDroneFlight } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { setGuestIdentityUid } from "../client-debug/client-debug.js";
import { buildGuideInput, resetGuideInputCacheForTests } from "./tutorial-guide-input.js";
import { resetGuideInputSignalsForTests } from "./tutorial-guide-input-signals.js";
import { markGuideStepsCompleted, readGuideProgress, resetGuideStorageMemoryForTests, setGuideStatus } from "./tutorial-guide-storage.js";
import { GUIDE_STEPS } from "./tutorial-guide-steps.js";
import { renderTutorialGuide, resetTutorialGuideForTests } from "./tutorial-guide.js";
import { guideFoodFallbackCounts, guideFoodStepAction } from "./tutorial-guide-food-fallback.js";
import { guideFoodMarkValid } from "./tutorial-guide-food-marks.js";

const ME = "p1";
const EMAIL = "snacker@example.com";
const HOME = { x: 50, y: 50 };
const START = Date.UTC(2026, 10, 29, 13, 49, 41);

const card = () => document.getElementById("tutorial-guide-root");
const cardTitle = () => card()?.querySelector(".tg-title")?.textContent ?? "";
const cardNote = () => card()?.querySelector(".tg-note")?.textContent ?? "";

const doneBefore = (id: string): string[] => GUIDE_STEPS.slice(0, GUIDE_STEPS.findIndex((s) => s.id === id)).map((s) => s.id);

type State = ReturnType<typeof createInitialState>;

const addLand = (state: State, radius: number): void => {
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const key = tileKey(HOME.x + dx, HOME.y + dy);
      state.discoveredTiles.add(key);
      if (!state.tiles.has(key)) state.tiles.set(key, { x: HOME.x + dx, y: HOME.y + dy, terrain: "LAND" } as Tile);
    }
  state.tilesRevision += 1;
};

/** The snacker at step 5: own landing settlement, land seen around it, no grain or fish anywhere, drone ready. */
const snackerState = (): State => {
  const state = createInitialState();
  state.me = ME;
  state.authEmail = EMAIL;
  state.homeTile = HOME;
  state.tiles.set(tileKey(HOME.x, HOME.y), {
    ...HOME, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT" } as never
  } as Tile);
  addLand(state, 3);
  return state;
};

const flight = (launchedAt: number, landsAt: number): ScoutDroneFlight => ({
  launchedAt, landsAt, targetX: 0, targetY: 0, steps: [{ x: HOME.x, y: HOME.y, at: launchedAt }], turnIndex: 0, endReason: "TARGET"
});

/** Closing and reopening the app: page memory goes, localStorage stays. */
const reload = (): void => {
  document.body.innerHTML = "";
  resetGuideStorageMemoryForTests();
  resetGuideInputSignalsForTests();
  resetGuideInputCacheForTests();
  resetTutorialGuideForTests();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  window.localStorage.clear();
  setGuestIdentityUid(undefined);
  reload();
  setGuideStatus("active", EMAIL);
});

afterEach(() => vi.useRealTimers());

describe("food step after a fruitless drone flight (pt-snacker, round 4)", () => {
  it("asks for one Explore, then ends on one line instead of asking again across three visits", () => {
    markGuideStepsCompleted(doneBefore("foothold-take-food"), EMAIL);
    const state = snackerState();
    const exploreAsks: string[] = [];
    const visit = (): string => {
      renderTutorialGuide(state, false);
      const title = cardTitle();
      if (/Explore and Go/.test(title)) exploreAsks.push(title);
      return title;
    };

    // Visit 1: the step asks for its one flight, and the mark is ground the player has never seen.
    expect(visit()).toMatch(/^No food nearby: tap the marked ground, then Explore and Go/);
    const marks = renderTutorialGuide(state, false);
    expect(marks).toHaveLength(1);
    expect(state.discoveredTiles.has(tileKey(marks[0]!.x, marks[0]!.y))).toBe(false);
    state.scoutDroneFlight = flight(Date.now(), Date.now() + 90_000);
    expect(visit()).toMatch(/^Your drone is flying/);

    // Each later visit: the last flight landed with "+47 tiles, 1 waystation" and no food. The player reopens the app.
    for (let session = 2; session <= 3; session++) {
      vi.setSystemTime(Date.now() + 180_000);
      addLand(state, 3 + session * 4);
      reload();
      visit();
      expect(readGuideProgress(EMAIL).steps).toContain("foothold-take-food");
      // The player flies the drone anyway: the food step never comes back to ask again.
      state.scoutDroneFlight = flight(Date.now(), Date.now() + 90_000);
      visit();
    }

    expect(exploreAsks).toHaveLength(1);
    expect(guideFoodFallbackCounts().get("foothold-take-food:exhausted") ?? 0).toBeLessThanOrEqual(1);
  });

  it("says why the step ended on the next card", () => {
    markGuideStepsCompleted(doneBefore("foothold-take-food"), EMAIL);
    const state = snackerState();
    renderTutorialGuide(state, false);
    state.scoutDroneFlight = flight(Date.now(), Date.now() + 60_000);
    renderTutorialGuide(state, false);
    vi.setSystemTime(Date.now() + 120_000);
    reload();
    renderTutorialGuide(state, false);
    expect(cardTitle()).not.toMatch(/food|Explore/i);
    expect(cardNote()).toBe("No food land yet: Farm Plots will feed your town");
    expect(guideFoodFallbackCounts().get("foothold-take-food:exhausted")).toBe(1);
  });

  it("does not end a food step the player has never had on the card", () => {
    markGuideStepsCompleted(doneBefore("foothold-take-town"), EMAIL);
    const state = snackerState();
    state.afcRecovery = { requiredSince: START } as never; // no drone for a moment (AFC lost)
    renderTutorialGuide(state, false);
    expect(readGuideProgress(EMAIL).steps).not.toContain("foothold-take-food");
  });
});

describe("Farm Plot mark outside reach (pt-optimiser, round 4)", () => {
  const TOWN = { x: 452, y: 63 };
  const OUT = { x: 452, y: 64 };
  const IN = { x: 451, y: 63 };

  /** A garrisoned town with two open plain plots, (452, 64) outside the server's reach border. */
  const optimiserState = (inReachPlot: boolean): State => {
    const state = createInitialState();
    state.me = ME;
    state.authEmail = EMAIL;
    state.homeTile = TOWN;
    const set = (t: Partial<Tile> & { x: number; y: number }) => state.tiles.set(tileKey(t.x, t.y), { terrain: "LAND", ...t } as Tile);
    set({ ...TOWN, ownerId: ME, ownershipState: "SETTLED", town: { name: "Willownook", type: "MARKET", populationTier: "TOWN" } as never });
    set({ ...OUT, ownerId: ME, ownershipState: "SETTLED" });
    if (inReachPlot) set({ ...IN, ownerId: ME, ownershipState: "SETTLED" });
    for (const key of state.tiles.keys()) state.discoveredTiles.add(key);
    state.tilesRevision += 1;
    state.serverReach = new Set([tileKey(TOWN.x, TOWN.y), tileKey(IN.x, IN.y)]);
    state.serverReachRevision = 1;
    return state;
  };

  const step = (id: string) => GUIDE_STEPS.find((s) => s.id === id)!;

  it("never marks the plot beyond reach on the Farm Plot steps", () => {
    const input = buildGuideInput(optimiserState(false));
    for (const id of ["grow-farm", "build-food-slot"]) expect(step(id).highlight!(input)).not.toContainEqual(OUT);
    expect(step("grow-farm").title(input)).not.toMatch(/Tap the marked plot/);
  });

  it("marks the open plot inside reach instead", () => {
    resetGuideInputCacheForTests();
    const input = buildGuideInput(optimiserState(true));
    expect(step("grow-farm").highlight!(input)).toEqual([IN]);
    expect(guideFoodStepAction(input, "build-food-slot")).toBe("plot");
    expect(step("build-food-slot").highlight!(input)).toEqual([IN]);
  });

  it("does not mark, or wait on, a town plot beyond reach for Garrison", () => {
    resetGuideInputCacheForTests();
    const state = optimiserState(false);
    state.tiles.set(tileKey(OUT.x, OUT.y), { ...OUT, terrain: "LAND", ownerId: ME, ownershipState: "FRONTIER" } as Tile);
    state.tilesRevision += 1;
    const input = buildGuideInput(state);
    expect(input.grow().garrisonTargets).toEqual([]);
    expect(step("grow-farm").highlight!(input)).not.toContainEqual(OUT);
  });

  it("checks every food-step mark with the shared validity check", () => {
    resetGuideInputCacheForTests();
    const state = optimiserState(true);
    const input = buildGuideInput(state);
    const ctx = { tiles: state.tiles, me: ME, reach: state.serverReach!, discovered: state.discoveredTiles };
    expect(guideFoodMarkValid(ctx, "plot", IN)).toBe(true);
    expect(guideFoodMarkValid(ctx, "plot", OUT)).toBe(false);
    expect(guideFoodMarkValid(ctx, "plot", TOWN)).toBe(false);
    for (const at of step("build-food-slot").highlight!(input)) expect(guideFoodMarkValid(ctx, "plot", at)).toBe(true);
  });
});
