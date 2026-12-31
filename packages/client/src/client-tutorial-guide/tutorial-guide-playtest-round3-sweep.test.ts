// @vitest-environment happy-dom
// First-15 playtest round 3 guide regressions (2026-11-29). Each case failed before its fix.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { tileKey } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { refreshOnboardingChecklistHighlight } from "../client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import { resetOnboardingChecklistOverlayForTests } from "../client-onboarding-checklist/client-onboarding-checklist-overlay.js";
import { evaluateGuide, GUIDE_STEPS, type GuideInput } from "./tutorial-guide-steps.js";
import { EMPTY_GUIDE_GROW, guideGrowLandShown, guideGrowOf, resetGuideGrowForTests } from "./tutorial-guide-grow-input.js";
import { guideBuildPlots } from "./tutorial-guide-build-plots.js";
import { resetGuideInputSignalsForTests } from "./tutorial-guide-input-signals.js";
import { resetGuideInputCacheForTests } from "./tutorial-guide-input.js";
import { resetGuideStorageMemoryForTests, setGuideStatus } from "./tutorial-guide-storage.js";
import { resetTutorialGuideForTests } from "./tutorial-guide.js";

const ME = "p1";
const TOWN = { x: 50, y: 50 };
const empty = { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] };

const stepInput = (overrides: Partial<GuideInput> = {}): GuideInput => ({
  checklist: { step: "DONE", townFound: true, townExpanded: true, foodFound: false, foodExpanded: false, foodSlotsFound: 1, foodSlotsClaimed: 1, foodSlotsTarget: 4, highlightTiles: [], relayBeaconSite: { x: 3, y: 3 } },
  footholdTargets: { town: empty, food: empty },
  manufactoryResearched: true,
  manufactoryUnlocked: true,
  afcUpgradeReady: false,
  afcUpgradeInstalled: true,
  foodSlotFree: true,
  rivalHouseMet: false,
  diplomacyUsed: false,
  panned: true,
  zoomed: true,
  openPanel: null,
  hudV2: true,
  activityDashboardOpen: false,
  manifestCount: 1,
  ownsBuiltStructure: false,
  ownsRelayBeacon: false,
  beaconSite: () => undefined,
  buildTargetTiles: [TOWN],
  musterUnlocked: false,
  ownsMusterFlag: false,
  musterTargetTiles: [],
  attackLaunched: false,
  attackTargetTiles: () => [],
  truceStage: "none",
  camp: { inFog: false, sighted: false, won: false, bordersMine: false, selected: false, flagTiles: [], landRoute: false, marching: false },
  grow: () => EMPTY_GUIDE_GROW,
  allianceStanding: "SWEAR",
  allianceSeen: false,
  // No drone charge and nothing to explore: the food step can only ask for a Relay Beacon.
  scout: "none",
  exploreTarget: () => undefined,
  nothingToExplore: () => true,
  scoutFlights: 0,
  ...overrides
});

const doneBefore = (id: string): Set<string> => new Set(GUIDE_STEPS.slice(0, GUIDE_STEPS.findIndex((s) => s.id === id)).map((s) => s.id));
const stepAt = (input: GuideInput, done: Set<string>) => {
  const view = evaluateGuide(input, done);
  if (view.kind !== "step") throw new Error("expected a step");
  return view;
};

// Round 3 fixed "build a Relay Beacon" repeating after beacons stood; round 4 (tutorial-guide-food-fallback.ts)
// dropped the food steps' beacon ask altogether: with nothing left to ask for they end on one line.
describe("food step: no Relay Beacon loop (pt-grandparent, pt-spender, pt-oldphone, pt-craftseeker)", () => {
  it("never asks for a beacon, with or without one standing", () => {
    for (const ownsRelayBeacon of [false, true]) {
      const view = stepAt(stepInput({ ownsRelayBeacon }), doneBefore("foothold-take-food"));
      expect(view.step.id).toBe("foothold-take-food");
      expect(view.title).not.toMatch(/Relay Beacon/);
    }
  });

  it("is done once it has been up and nothing is left to ask for", () => {
    const view = stepAt(stepInput({ ownsRelayBeacon: true, foodExplore: () => "unused" }), doneBefore("foothold-take-food"));
    expect(view.newlyCompleted).toContain("foothold-take-food");
    expect(view.step.id).not.toBe("foothold-take-food");
  });

  it("still asks to Garrison food in reach after a beacon", () => {
    const food = { ...empty, garrison: [{ x: 51, y: 50 }] };
    const view = stepAt(stepInput({ ownsRelayBeacon: true, footholdTargets: { town: empty, food } }), doneBefore("foothold-take-food"));
    expect(view.step.id).toBe("foothold-take-food");
    expect(view.title).toMatch(/Garrison/);
  });
});

describe("grow path Expand To step (pt-spender, pt-newcomer)", () => {
  beforeEach(() => resetGuideGrowForTests());

  const own = (x: number): Tile => ({ x, y: 0, terrain: "LAND", ownerId: ME, ownershipState: "FRONTIER" }) as Tile;
  const growState = () => ({ ...createInitialState(), me: ME, homeTile: { x: 0, y: 0 }, tiles: new Map([[tileKey(0, 0), own(0)]]) });

  it("counts land grown by two 1-tile Expand To orders while the step is up", () => {
    const state = growState();
    guideGrowLandShown(state, true);
    state.tiles.set(tileKey(1, 0), own(1));
    state.tilesRevision += 1;
    expect(guideGrowOf(state, [], false).landGained).toBe(1);
    state.tiles.set(tileKey(2, 0), own(2));
    state.tilesRevision += 1;
    const grow = guideGrowOf(state, [], false);
    expect(grow.landGained).toBe(2);
    const growStep = GUIDE_STEPS.find((s) => s.id === "grow-expand")!;
    expect(growStep.isDone(stepInput({ grow: () => grow }))).toBe(true);
    expect(growStep.isDone(stepInput({ grow: () => ({ ...grow, landGained: 1 }) }))).toBe(false);
  });

  it("counts nothing from before the step came up", () => {
    const state = growState();
    state.tiles.set(tileKey(1, 0), own(1));
    state.tiles.set(tileKey(2, 0), own(2));
    expect(guideGrowOf(state, [], false).landGained).toBe(0);
    guideGrowLandShown(state, true);
    expect(guideGrowOf(state, [], false).landGained).toBe(0);
  });
});

describe("Manufactory step with every plot by the town taken (pt-oldphone)", () => {
  const town = (): Tile => ({ x: 5, y: 5, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN" } }) as unknown as Tile;
  const ring = (plot: (x: number, y: number) => Partial<Tile>): Map<string, Tile> => {
    const tiles = new Map<string, Tile>([[tileKey(5, 5), town()]]);
    for (let dx = -1; dx <= 1; dx += 1)
      for (let dy = -1; dy <= 1; dy += 1) if (dx || dy) tiles.set(tileKey(5 + dx, 5 + dy), { x: 5 + dx, y: 5 + dy, terrain: "LAND", ...plot(5 + dx, 5 + dy) } as Tile);
    return tiles;
  };
  const built = { ownerId: ME, ownershipState: "SETTLED", economicStructure: { type: "FARM_PLOT", status: "active" } } as unknown as Partial<Tile>;
  const plotState = (tiles: Map<string, Tile>) => ({ ...createInitialState(), me: ME, tiles });
  const manufactoryView = (input: GuideInput) => {
    const view = stepAt(input, new Set([...doneBefore("build-first")]));
    expect(view.step.id).toBe("build-first");
    return view;
  };

  it("marks a plot to Garrison instead of a town with no open plot", () => {
    const tiles = ring((x, y) => (x === 6 && y === 6 ? { ownerId: ME, ownershipState: "FRONTIER" } : built));
    const plots = guideBuildPlots(plotState(tiles), [{ x: 5, y: 5 }]);
    expect(plots).toEqual({ towns: [], claim: { x: 6, y: 6, action: "Garrison" } });
    const view = manufactoryView(stepInput({ buildTargetTiles: [{ x: 5, y: 5 }], buildPlots: () => plots }));
    expect(view.title).toBe("Your town has no open plot: tap the marked land, then Garrison");
    expect(view.highlightTiles).toEqual([{ x: 6, y: 6 }]);
  });

  it("marks the town as before while a plot is open", () => {
    const tiles = ring((x, y) => (x === 6 && y === 6 ? { ownerId: ME, ownershipState: "SETTLED" } : built));
    const plots = guideBuildPlots(plotState(tiles), [{ x: 5, y: 5 }]);
    expect(plots.towns).toEqual([{ x: 5, y: 5 }]);
    const view = manufactoryView(stepInput({ buildTargetTiles: [{ x: 5, y: 5 }], buildPlots: () => plots }));
    expect(view.title).toBe("Tap your marked town and build a Manufactory");
    expect(view.highlightTiles).toEqual([{ x: 5, y: 5 }]);
  });
});

describe("first sight: the card is open while a scout drone is out, for a new player (pt-newcomer)", () => {
  const scoutCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../client-scout-drone/client-scout-drone-hud.css"), "utf8");
  const EMAIL = "sweep@example.com";
  const mapState = () => {
    const state = createInitialState();
    state.authSessionReady = true;
    state.profileSetupRequired = false;
    state.changelog.open = false;
    state.activityDashboard.open = false;
    state.needsSeasonJoin = false;
    state.joinSeasonOverlayOpen = false;
    state.respawnOverlayOpen = false;
    state.seasonWinner = undefined;
    state.me = ME;
    state.authEmail = EMAIL;
    state.firstChunkAt = 1;
    state.tiles.set(tileKey(0, 0), { x: 0, y: 0, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT" } } as unknown as Tile);
    state.tilesRevision += 1;
    return state;
  };

  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = "";
    document.body.className = "";
    document.head.innerHTML = "";
    resetGuideStorageMemoryForTests();
    resetGuideInputSignalsForTests();
    resetGuideInputCacheForTests();
    resetTutorialGuideForTests();
    resetOnboardingChecklistOverlayForTests();
    const style = document.createElement("style");
    style.textContent = scoutCss;
    document.head.appendChild(style);
  });

  // Round 4 (pt-newcomer at 1:10): the card still started as "?"; scout phases no longer fold it at all.
  it("shows the card when it first comes up while the drone is out", () => {
    setGuideStatus("active", EMAIL);
    document.body.classList.add("scout-focus"); // Explore tapped while the AFC was still landing
    refreshOnboardingChecklistHighlight(mapState());
    const root = document.getElementById("tutorial-guide-root")!;
    expect(getComputedStyle(root.querySelector(".tg-card")!).display).not.toBe("none");
  });

  // Regression (fast playtest run 4, pt-grandparent): 300 manpower for a Farm Plot, then grain at 20 a tile.
  it("asks for the beacon before a Farm Plot when known food is just out of reach, then comes back to the food", () => {
    const site = { x: 3, y: 3 };
    const overrides: Partial<GuideInput> = { beaconSite: () => site, farmPlot: () => ({ site: { x: 51, y: 50 }, underway: false }), footholdTargets: { town: empty, food: { ...empty, outOfReach: 3 } } };
    const done = doneBefore("foothold-take-food");
    expect(stepAt(stepInput(overrides), done).step.id).toBe("reach-beacon");
    const food = { ...empty, garrison: [{ x: 52, y: 50 }] };
    expect(stepAt(stepInput({ ...overrides, ownsRelayBeacon: true, footholdTargets: { town: empty, food } }), done).step.id).toBe("foothold-take-food");
    // No food known: the plot is still the answer.
    expect(stepAt(stepInput({ ...overrides, footholdTargets: { town: empty, food: empty } }), done).title).toMatch(/Farm Plot/);
  });
});
