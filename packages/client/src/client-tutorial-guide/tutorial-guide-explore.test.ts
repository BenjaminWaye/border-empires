import { describe, expect, it } from "vitest";
import { tileKey, WORLD_WIDTH } from "@border-empires/shared";
import type { ScoutDroneFlight } from "@border-empires/shared";
import { GUIDE_EXPLORE_OVERSHOOT, GUIDE_EXPLORE_SEARCH_RADIUS, guideExploreTarget, guideScoutStatus } from "./tutorial-guide-explore-target.js";
import { evaluateGuide, GUIDE_STEPS, type GuideInput } from "./tutorial-guide-steps.js";
import { guideTargetAction, type GuideTargetSet } from "./tutorial-guide-foothold-targets.js";
import { createInitialState } from "../client-state/client-state.js";
import { buildGuideInput, resetGuideInputCacheForTests } from "./tutorial-guide-input.js";
import { EMPTY_GUIDE_GROW } from "./tutorial-guide-grow-input.js";

const HOME = { x: 50, y: 50 };

/** Everything within `radius` of home discovered, plus extra keys. */
const discoveredAround = (radius: number, extra: string[] = []): Set<string> => {
  const set = new Set(extra);
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) set.add(tileKey(HOME.x + dx, HOME.y + dy));
  return set;
};

const emptySet = (): GuideTargetSet => ({ outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] });

const input = (overrides: Partial<GuideInput> = {}): GuideInput => ({
  checklist: {
    step: "EXPAND_TOWN",
    townFound: false,
    townExpanded: false,
    foodFound: false,
    foodExpanded: false,
    foodSlotsFound: 0,
    foodSlotsClaimed: 0,
    foodSlotsTarget: 4,
    highlightTiles: []
  },
  footholdTargets: { town: emptySet(), food: emptySet() },
  manufactoryResearched: false,
  manufactoryUnlocked: false,
  afcUpgradeReady: false,
  afcUpgradeInstalled: false,
  foodSlotFree: true,
  rivalHouseMet: false,
  diplomacyUsed: false,
  panned: true,
  zoomed: true,
  openPanel: null,
  hudV2: true,
  activityDashboardOpen: false,
  manifestCount: 0,
  ownsBuiltStructure: false,
  ownsRelayBeacon: false,
  beaconSite: () => undefined,
  buildTargetTiles: [],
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
  scout: "ready",
  exploreTarget: () => ({ x: 70, y: 50 }),
  nothingToExplore: () => false,
  scoutFlights: 0,
  ...overrides
});

const flight = (landsAt: number): ScoutDroneFlight => ({ launchedAt: 0, landsAt, targetX: 0, targetY: 0, steps: [{ x: 0, y: 0, at: 0 }], turnIndex: 0, endReason: "TARGET" });

describe("guide explore target", () => {
  it("points past the nearest unexplored tile, along the same line, at ground still unexplored", () => {
    // Seen out to radius 5, except that the east is unknown from x = 56.
    const target = guideExploreTarget(discoveredAround(5), HOME);
    const distance = Math.max(Math.abs(target!.x - HOME.x), Math.abs(target!.y - HOME.y));
    expect(distance).toBe(6 + GUIDE_EXPLORE_OVERSHOOT);
  });

  it("wraps across the world seam", () => {
    const target = guideExploreTarget(new Set([tileKey(0, 0)]), { x: 0, y: 0 });
    expect(target).toBeDefined();
    expect(target!.x).toBeGreaterThanOrEqual(0);
    expect(target!.x).toBeLessThan(WORLD_WIDTH);
  });

  it("falls back to the nearest unexplored tile when the pushed-out one has been seen", () => {
    // Only (56, 44) is unknown inside a fully seen square: the pushed-out tile is seen.
    const seen = discoveredAround(GUIDE_EXPLORE_SEARCH_RADIUS + GUIDE_EXPLORE_OVERSHOOT);
    seen.delete(tileKey(56, 44));
    expect(guideExploreTarget(seen, HOME)).toEqual({ x: 56, y: 44 });
  });

  it("has nothing to point at once all ground near home is seen, or before home is known", () => {
    expect(guideExploreTarget(discoveredAround(GUIDE_EXPLORE_SEARCH_RADIUS), HOME)).toBeUndefined();
    expect(guideExploreTarget(new Set(), undefined)).toBeUndefined();
  });

  it("reads the drone as out while it flies, ready on landing, and absent without an AFC", () => {
    expect(guideScoutStatus(flight(2_000), true, 1_000)).toBe("out");
    expect(guideScoutStatus(flight(500), true, 1_000)).toBe("ready");
    expect(guideScoutStatus(undefined, false, 1_000)).toBe("none");
  });
});

describe("guide steps with the scout drone", () => {
  it("asks a new House to Explore right after looking around, marking the target", () => {
    const view = evaluateGuide(input(), new Set());
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.step.id).toBe("look-explore");
    expect(view.chapterTitle).toBe("Explore");
    expect(view.title).toBe("Tap the marked unexplored ground, then Explore and Go");
    expect(view.highlightTiles).toEqual([{ x: 70, y: 50 }]);
  });

  it("ticks Explore off once the drone is in the air, or once nothing near home is left unexplored", () => {
    const view = evaluateGuide(input({ scout: "out" }), new Set());
    expect(view.kind === "step" && view.newlyCompleted).toContain("look-explore");
    const exhausted = evaluateGuide(input({ exploreTarget: () => undefined, nothingToExplore: () => true }), new Set());
    expect(exhausted.kind === "step" && exhausted.newlyCompleted).toContain("look-explore");
  });

  it("does not tick Explore off before home is known (no target yet, but not exhausted): completion is sticky", () => {
    const view = evaluateGuide(input({ exploreTarget: () => undefined, nothingToExplore: () => false }), new Set());
    expect(view.kind === "step" && view.newlyCompleted).not.toContain("look-explore");
    expect(view.kind === "step" && view.step.id).toBe("look-explore");
  });

  it("skips Explore for a House with no AFC, and counts it done for players already past it", () => {
    const noAfc = evaluateGuide(input({ scout: "none" }), new Set());
    expect(noAfc.kind === "step" && noAfc.step.id).toBe("foothold-take-town");
    const later = evaluateGuide(input({ scout: "none" }), new Set(["look-pan", "look-zoom", "foothold-take-town"]));
    expect(later.kind === "step" && later.newlyCompleted).toContain("look-explore");
  });

  it("with no town known, the town step asks for a drone flight before a Relay Beacon", () => {
    const done = new Set(["look-pan", "look-zoom", "look-explore"]);
    const explore = evaluateGuide(input(), done);
    expect(explore).toEqual(
      expect.objectContaining({ title: "No town nearby: tap the marked ground, then Explore and Go", highlightTiles: [{ x: 70, y: 50 }] })
    );
    const scouting = evaluateGuide(input({ scout: "out" }), done);
    expect(scouting).toEqual(expect.objectContaining({ title: "Your drone is flying: wait for its report", highlightTiles: [] }));
    // Nothing left to explore nearby: back to the beacon.
    const beacon = evaluateGuide(input({ exploreTarget: () => undefined, nothingToExplore: () => true }), done);
    expect(beacon.kind === "step" && beacon.title).toMatch(/^No town nearby: build a Relay Beacon/);
  });

  it("a town the drone found, now back under fog, is still asked for with Expand To", () => {
    const town: GuideTargetSet = { ...emptySet(), expand: [{ x: 60, y: 50 }] };
    expect(guideTargetAction(town, "ready", true)).toBe("expand");
  });

  it("food known only outside reach never asks for a beacon: with the drone ready, the food step's one Explore", () => {
    const food: GuideTargetSet = { ...emptySet(), outOfReach: 3 };
    expect(guideTargetAction(food, "ready", true)).toBe("beacon");
    const done = new Set(["look-pan", "look-zoom", "look-explore", "foothold-take-town"]);
    const view = evaluateGuide(input({ footholdTargets: { town: emptySet(), food } }), done);
    expect(view.kind === "step" && view.title).toMatch(/^No food nearby: tap the marked ground, then Explore and Go/);
  });

  it("first-contact steps tell the player to Explore while they wait", () => {
    // With no camp in sight (contest-muster's note names the land route only for a cut-off camp).
    const notes = GUIDE_STEPS.filter((s) => s.id === "contest-muster" || s.id === "diplomacy-truce").map((s) => (typeof s.waitingNote === "function" ? s.waitingNote(input()) : s.waitingNote));
    expect(notes).toHaveLength(2);
    for (const note of notes) expect(note).toMatch(/^Explore to find/);
  });
});

describe("guide input from client state", () => {
  // Imported at the top, not inside the test: loading client state takes ~2.5s and timed out under load.
  it("reads the drone and the explore target, and has no drone while the AFC is lost", () => {
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = "me";
    state.homeTile = HOME;
    state.discoveredTiles = discoveredAround(3);
    const ready = buildGuideInput(state);
    expect(ready.scout).toBe("ready");
    expect(ready.exploreTarget()).toBeDefined();
    expect(ready.nothingToExplore()).toBe(false);
    // A drone flight grows the discovered set without a tiles change: the target follows it.
    state.discoveredTiles = discoveredAround(GUIDE_EXPLORE_SEARCH_RADIUS);
    expect(buildGuideInput(state).exploreTarget()).toBeUndefined();
    expect(buildGuideInput(state).nothingToExplore()).toBe(true);
    state.homeTile = undefined;
    expect(buildGuideInput(state).nothingToExplore()).toBe(false);
    state.homeTile = HOME;
    state.scoutDroneFlight = flight(Date.now() + 60_000);
    expect(buildGuideInput(state).scout).toBe("out");
    state.scoutDroneFlight = undefined;
    state.afcRecovery = { requiredSince: 1 } as never;
    expect(buildGuideInput(state).scout).toBe("none");
  });
});

describe("review fixes: no Explore loops, beacon step stays a beacon", () => {
  it("keeps the Relay Beacon step on the beacon when no town is in sight (it used to turn into Explore)", () => {
    const done = new Set(["look-pan", "look-zoom", "look-explore", "foothold-take-town", "foothold-take-food"]);
    const view = evaluateGuide(input({ beaconSite: () => ({ x: 3, y: 3 }) }), done);
    expect(view.kind === "step" && view.step.id).toBe("reach-beacon");
    expect(view.kind === "step" && view.title).toBe("Tap the marked tile and build a Relay Beacon");
    expect(view.kind === "step" && view.highlightTiles).toEqual([{ x: 3, y: 3 }]);
  });

  it("stops asking for Explore after a few flights, so a target the drone can't reach can't loop", () => {
    const done = new Set(["look-pan", "look-zoom", "look-explore"]);
    const early = evaluateGuide(input({ scoutFlights: 2 }), done);
    expect(early.kind === "step" && early.title).toMatch(/Explore and Go$/);
    const capped = evaluateGuide(input({ scoutFlights: 3 }), done);
    expect(capped.kind === "step" && capped.title).toMatch(/^No town nearby: build a Relay Beacon/);
  });

  it("keeps the target within the guide's search radius of home", () => {
    // Seen out to radius 11: the nearest unexplored tile is 12 out; 12 + overshoot would be 20.
    const target = guideExploreTarget(discoveredAround(11), HOME);
    expect(Math.max(Math.abs(target!.x - HOME.x), Math.abs(target!.y - HOME.y))).toBe(GUIDE_EXPLORE_SEARCH_RADIUS);
  });

  it("counts distinct drone flights per player, capped", () => {
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = "me";
    state.homeTile = HOME;
    expect(buildGuideInput(state).scoutFlights).toBe(0);
    state.scoutDroneFlight = { ...flight(Date.now() + 60_000), launchedAt: 1 };
    buildGuideInput(state);
    expect(buildGuideInput(state).scoutFlights).toBe(1);
    for (const launchedAt of [2, 3, 4, 5]) {
      state.scoutDroneFlight = { ...flight(Date.now() + 60_000), launchedAt };
      buildGuideInput(state);
    }
    expect(buildGuideInput(state).scoutFlights).toBe(3);
    state.me = "someone-else";
    expect(buildGuideInput(state).scoutFlights).toBe(1);
  });
});
