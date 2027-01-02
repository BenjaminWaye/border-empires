// @vitest-environment happy-dom
// Regressions from the 2026-11-12 mobile playtest (pt-newcomer-b, pt-achiever,
// pt-oldphone diaries): each case failed before the fix.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tileKey } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { resetOnboardingChecklistOverlayForTests } from "../client-onboarding-checklist/client-onboarding-checklist-overlay.js";
import { refreshOnboardingChecklistHighlight, tickOnboardingUiGateForFrame } from "../client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import { setDiscoveryTipCenterHandler } from "../client-discovery-tips/client-discovery-tip-overlay.js";
import { resetGuideInputSignalsForTests } from "./tutorial-guide-input-signals.js";
import { buildGuideInput, resetGuideInputCacheForTests } from "./tutorial-guide-input.js";
import { scanGuideFootholdTargets } from "./tutorial-guide-foothold-targets.js";
import { markGuideStepsCompleted, readGuideProgress, resetGuideStorageMemoryForTests, setGuideStatus } from "./tutorial-guide-storage.js";
import { evaluateGuide, GUIDE_STEPS, type GuideInput } from "./tutorial-guide-steps.js";
import { guideCardHtml } from "./tutorial-guide-card.js";
import { resetTutorialGuideForTests, syncTutorialGuidePlacement } from "./tutorial-guide.js";
import { setGuideCameraPanHandler } from "./tutorial-guide-show-me.js";
import { EMPTY_GUIDE_GROW } from "./tutorial-guide-grow-input.js";

const ME = "p1";
const EMAIL = "new@example.com";

const tile = (t: Partial<Tile> & { x: number; y: number }): Tile => ({ terrain: "LAND", ...t }) as Tile;

const stepInput = (overrides: Partial<GuideInput> = {}): GuideInput => ({
  checklist: { step: "DONE", townFound: true, townExpanded: true, foodFound: true, foodExpanded: true, foodSlotsFound: 4, foodSlotsClaimed: 4, foodSlotsTarget: 4, highlightTiles: [] },
  footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } },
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
  ownsRelayBeacon: true,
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
  scout: "none",
  exploreTarget: () => undefined,
  nothingToExplore: () => false,
  scoutFlights: 0,
  ...overrides
});

const doneExcept = (ids: string[]): Set<string> => new Set(GUIDE_STEPS.filter((s) => !ids.includes(s.id)).map((s) => s.id));

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  resetGuideStorageMemoryForTests();
  resetGuideInputSignalsForTests();
  resetGuideInputCacheForTests();
  resetTutorialGuideForTests();
  resetOnboardingChecklistOverlayForTests();
  setDiscoveryTipCenterHandler(undefined);
});

describe("food step only marks tiles a garrison can reach (Sam stuck on 'Beyond your reach')", () => {
  it("drops own frontier and neutral food outside reach, but keeps a town outside reach (towns ignore reach)", () => {
    const town = { town: { type: "MARKET", populationTier: "TOWN" } as never };
    const tiles = [
      tile({ x: 1, y: 0, ownerId: ME, ownershipState: "FRONTIER", resource: "FARM" }),
      tile({ x: 2, y: 0, resource: "FARM" }),
      tile({ x: 3, y: 0, ownerId: ME, ownershipState: "FRONTIER", ...town }),
      tile({ x: 9, y: 9, ownerId: ME, ownershipState: "FRONTIER", resource: "FISH" })
    ];
    const inReach = (x: number, y: number) => x === 9 && y === 9;
    expect(scanGuideFootholdTargets(tiles, ME, () => 0, inReach)).toEqual({
      town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [{ x: 3, y: 0 }], expand: [] },
      food: { outOfReach: 2, unreachable: 0, pending: [], garrison: [{ x: 9, y: 9 }], expand: [] }
    });
  });

  it("counts food outside reach toward the beacon ask only near home: a beacon can't reach far food", () => {
    const tiles = [tile({ x: 5, y: 0, resource: "FARM" }), tile({ x: 30, y: 0, resource: "FISH" })];
    const byDistance = (t: { x: number; y: number }) => t.x;
    expect(scanGuideFootholdTargets(tiles, ME, byDistance, () => false).food.outOfReach).toBe(1);
  });

  it("reads the server's reach and rescans when a REACH_UPDATE changes it without a tile change", () => {
    const state = createInitialState();
    state.me = ME;
    state.tiles.set(tileKey(1, 0), tile({ x: 1, y: 0, ownerId: ME, ownershipState: "FRONTIER", resource: "FARM" }));
    state.serverReach = new Set();
    state.serverReachRevision = 1;
    expect(buildGuideInput(state).footholdTargets.food.garrison).toEqual([]);
    state.serverReach = new Set([tileKey(1, 0)]);
    state.serverReachRevision = 2;
    expect(buildGuideInput(state).footholdTargets.food.garrison).toEqual([{ x: 1, y: 0 }]);
  });

  it("no longer tells the player their reach claimed a town it may not cover", () => {
    const view = evaluateGuide(
      stepInput({
        checklist: { ...stepInput().checklist, townExpanded: false },
        footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [{ x: 3, y: 0 }], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } }
      }),
      new Set(["look-pan", "look-zoom"])
    );
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.step.id).toBe("foothold-take-town");
    expect(view.why).not.toMatch(/reach already claimed/);
  });
});

describe("a Waystation's free Manifest doesn't skip the Manifest and Build chapters (Sam: step 4 -> 10)", () => {
  it("excludes Waystation-granted techs from the commissioned Manifest count", () => {
    const state = createInitialState();
    state.me = ME;
    state.techRootId = "root";
    state.techIds = ["root", "crystal-lattices"];
    state.tiles.set(
      tileKey(4, 4),
      tile({ x: 4, y: 4, ownerId: ME, ownershipState: "FRONTIER", waystation: { activated: true, activatedByPlayerId: ME, grantedEffect: "TECH", grantedTechId: "crystal-lattices" } as never })
    );
    expect(buildGuideInput(state).manifestCount).toBe(0);
    state.techIds = ["root", "crystal-lattices", "trade"];
    expect(buildGuideInput(state).manifestCount).toBe(1);
  });

  it("goes from the manpower step to Open Manifests, not to the Chronicle", () => {
    const done = new Set(["look-pan", "look-zoom", "foothold-take-town", "foothold-take-food", "reach-beacon", "manpower-open"]);
    const view = evaluateGuide(stepInput({ manifestCount: 0 }), done);
    expect(view.kind === "step" && view.step.id).toBe("manifest-open");
  });
});

describe("guide progress reads as steps done, with waiting chapters named (Tom: 2 -> 4 -> 5 -> 7 -> 10)", () => {
  it("drops the chapter fraction from the header and names the chapters it comes back to", () => {
    const view = evaluateGuide(
      stepInput({ manifestCount: 1, manufactoryResearched: true, ownsBuiltStructure: true }),
      doneExcept(["afc-upgrade", "contest-muster", "diplomacy-truce", "turn-activity", "turn-finish"])
    );
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.step.id).toBe("turn-activity");
    // First battle (the old Contest chapter) is the last chapter since 2026-11-28: it comes after this step.
    expect(view.laterChapterTitles).toEqual(["AFC upgrade", "Diplomacy"]);
    const html = guideCardHtml(view, true);
    expect(html).not.toMatch(/\d+\/10 /);
    expect(html).toContain("Later: AFC upgrade, Diplomacy");
    expect(html).toContain(`${view.completedCount}/${view.totalCount}`);
  });
});

describe("build step without a town (Tom skipped the town step)", () => {
  it("asks for a town first and marks the town to take, not 'your marked town'", () => {
    const view = evaluateGuide(
      stepInput({
        manifestCount: 1,
        manufactoryResearched: true,
        manufactoryUnlocked: true,
        buildTargetTiles: [],
        footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [{ x: 7, y: 2 }] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } }
      }),
      doneExcept(["build-first", "contest-muster", "diplomacy-truce", "turn-activity", "turn-finish"])
    );
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.step.id).toBe("build-first");
    expect(view.title).toBe("A Manufactory needs a town. Tap the marked town, then Expand To");
    expect(view.highlightTiles).toEqual([{ x: 7, y: 2 }]);
  });
});

describe("last step on the new HUD", () => {
  // The step before it ("Open the Chronicle") points at the screen, so the last card names none (owner, 2026-11-24: keep it short).
  it("doesn't mention an Activity dashboard the player can't find", () => {
    const view = evaluateGuide(stepInput(), doneExcept(["turn-finish"]));
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.step.id).toBe("turn-finish");
    expect(view.why).not.toContain("Activity dashboard");
  });

  it("tells a player over the cap to spend, using the manpower the client state holds", () => {
    // Regression (2026-11 persona playtest): players quit on 2,712 / 1,170 after being told to come back.
    resetGuideInputCacheForTests();
    const state = createInitialState();
    state.me = ME;
    state.manpower = 2712;
    state.manpowerCap = 1170;
    const { manpower } = buildGuideInput(state);
    expect(manpower).toEqual({ current: 2712, cap: 1170 });
    if (!manpower) throw new Error("expected manpower in the guide input");
    const view = evaluateGuide({ ...stepInput(), manpower }, doneExcept(["turn-finish"]));
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.step.id).toBe("turn-finish");
    expect(view.title).toBe("That's the basics.");
    expect(view.why).toMatch(/^Spend your 2,712 manpower/);
  });
});

/** A just-landed player with a neutral town in sight, map clear of dialogs. */
const newPlayerState = () => {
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
  state.tiles.set(tileKey(0, 0), tile({ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT" } as never }));
  state.tiles.set(tileKey(2, 0), tile({ x: 2, y: 0, town: { type: "MARKET", populationTier: "TOWN" } as never }));
  state.tilesRevision += 1;
  return state;
};

const card = () => document.getElementById("tutorial-guide-root");
const click = (selector: string) => (card()?.querySelector(selector) as HTMLElement | null)?.click();

describe("Show me on a phone (Tom: target ended up under the card)", () => {
  it("folds the card to its launcher when the card covers the screen centre the camera moves the target to", () => {
    const centre = vi.fn();
    setDiscoveryTipCenterHandler(centre);
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(375);
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(667);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 10, right: 260, top: 300, bottom: 480, width: 250, height: 180, x: 10, y: 300, toJSON: () => ({}) } as DOMRect);
    setGuideStatus("active", EMAIL);
    markGuideStepsCompleted(["look-pan", "look-zoom", "look-explore"], EMAIL);
    const state = newPlayerState();
    refreshOnboardingChecklistHighlight(state);
    click('[data-guide-action="show-me"]');
    expect(centre).toHaveBeenCalledWith({ x: 2, y: 0 });
    // Since first-15 round 3 the card waits for the camera to settle (tutorial-guide-show-me.ts): with no free strip
    // beside the card on this screen and no camera pan wired, it folds to its launcher.
    const project = (x: number, y: number) => ({ x: (x - 2) * 32 + 187, y: y * 32 + 390 });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, right: 375, top: 20, bottom: 650, width: 375, height: 630, x: 0, y: 20, toJSON: () => ({}) } as DOMRect);
    const now = performance.now();
    syncTutorialGuidePlacement(project, now);
    syncTutorialGuidePlacement(project, now + 200);
    expect(card()?.querySelector(".tg-card")?.hasAttribute("hidden")).toBe(true);
    expect(card()?.querySelector(".tg-launcher")?.hasAttribute("hidden")).toBe(false);
    vi.restoreAllMocks();
  });

  it("pans the target clear of the card once the camera settles, keeping the card open (first-15 round 3)", () => {
    setDiscoveryTipCenterHandler(vi.fn());
    const pan = vi.fn();
    setGuideCameraPanHandler(pan);
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(375);
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(667);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 10, right: 365, top: 340, bottom: 640, width: 355, height: 300, x: 10, y: 340, toJSON: () => ({}) } as DOMRect);
    setGuideStatus("active", EMAIL);
    markGuideStepsCompleted(["look-pan", "look-zoom", "look-explore"], EMAIL);
    refreshOnboardingChecklistHighlight(newPlayerState());
    click('[data-guide-action="show-me"]');
    // The target lands just below the middle, under the card's top edge (the old centre check missed it).
    const project = (x: number, y: number) => ({ x: (x - 2) * 32 + 187, y: y * 32 + 350 });
    const now = performance.now();
    syncTutorialGuidePlacement(project, now);
    syncTutorialGuidePlacement(project, now + 200);
    expect(pan).toHaveBeenCalledWith({ x: 2, y: 6 });
    expect(card()?.querySelector(".tg-card")?.hasAttribute("hidden")).toBe(false);
    setGuideCameraPanHandler(undefined);
    vi.restoreAllMocks();
  });

  it("keeps the card open when it is clear of the centre (desktop corner)", () => {
    setDiscoveryTipCenterHandler(vi.fn());
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(1440);
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 16, right: 286, top: 560, bottom: 710, width: 270, height: 150, x: 16, y: 560, toJSON: () => ({}) } as DOMRect);
    setGuideStatus("active", EMAIL);
    markGuideStepsCompleted(["look-pan", "look-zoom", "look-explore"], EMAIL);
    refreshOnboardingChecklistHighlight(newPlayerState());
    click('[data-guide-action="show-me"]');
    expect(card()?.querySelector(".tg-card")?.hasAttribute("hidden")).toBe(false);
    vi.restoreAllMocks();
  });
});

describe("Finish acknowledges the completed guide (Tom: 'No reward, no badge, nothing')", () => {
  it("shows a Guide complete card with every step ticked, which survives the next frame and Close removes", () => {
    setGuideStatus("active", EMAIL);
    markGuideStepsCompleted(GUIDE_STEPS.filter((s) => s.id !== "turn-finish").map((s) => s.id), EMAIL);
    const state = newPlayerState();
    refreshOnboardingChecklistHighlight(state);
    click('[data-guide-action="finish"]');
    expect(readGuideProgress(EMAIL).status).toBe("done");
    expect(card()?.textContent).toContain("Guide complete");
    // First battle's count: the Grow your town steps belong to the other ending.
    const battleCount = GUIDE_STEPS.filter((s) => s.path !== "grow" && !s.regimentsOnly).length;
    expect(card()?.textContent).toContain(`${battleCount}/${battleCount}`);
    expect(card()?.textContent).toContain("Every step done.");
    tickOnboardingUiGateForFrame(state, vi.fn());
    expect(card()?.textContent).toContain("Guide complete");
    click("[data-guide-complete-close]");
    expect(card()).toBeNull();
  });
});

describe("a Waystation's free Manifest doesn't soft-lock the guide on a Manifest the player can't afford", () => {
  const manifestDone = new Set(["look-pan", "look-zoom", "foothold-take-town", "foothold-take-food", "reach-beacon", "manpower-open", "manifest-open"]);

  it("reads the next Manifest's price from the catalog and the player's Coin", () => {
    const state = createInitialState();
    state.me = ME;
    state.gold = 10;
    state.techCatalog = [{ id: "trade", name: "Industrial Tooling Module", tier: 1, description: "", mods: {}, requirements: { gold: 40, resources: {} } }];
    expect(buildGuideInput(state).manifestPrice).toEqual({ cost: 40, coin: 10 });
  });

  it("waits with the price instead of asking for a 40-coin Manifest with 10 coin, and doesn't offer Finish meanwhile", () => {
    const broke = stepInput({ manifestPrice: { cost: 40, coin: 10 } });
    const first = evaluateGuide(broke, manifestDone);
    expect(first.kind === "step" && first.step.id).not.toBe("manifest-commission");
    const view = evaluateGuide(broke, new Set([...manifestDone, "turn-activity"]));
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.step.id).toBe("manifest-commission");
    expect(view.waiting).toBe(true);
    expect(view.title).toBe("Save up 40 coin for your next Manifest");
  });

  it("asks for the Manifest once the player can pay for it", () => {
    const view = evaluateGuide(stepInput({ manifestPrice: { cost: 40, coin: 40 } }), manifestDone);
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.step.id).toBe("manifest-commission");
    expect(view.waiting).toBe(false);
  });
});

// First-15 playtest 2026-11-28 (pt-snacker): after Finish the folded guide still read "4 steps left".
describe("folded guide after Finish", () => {
  it("shows no steps-left badge while every step left is waiting", () => {
    const waiting = evaluateGuide(stepInput(), doneExcept(["contest-muster", "contest-attack", "diplomacy-truce", "diplomacy-truce-made"]));
    if (waiting.kind !== "step") throw new Error("expected a step");
    expect(waiting.waiting).toBe(true);
    const folded = guideCardHtml(waiting, false);
    expect(folded).not.toContain("tg-badge");
    expect(folded).not.toContain("steps left");
    const doable = evaluateGuide(stepInput(), doneExcept(["turn-activity", "contest-muster"]));
    if (doable.kind !== "step") throw new Error("expected a step");
    expect(guideCardHtml(doable, false)).toContain(`<span class="tg-badge">${doable.completedCount}/${doable.totalCount}</span>`);
  });

  // First-15 playtest round 2 (pt-achiever): the badge read "12" while the card's bar read "10/22".
  it("counts the same way as the card's progress bar", () => {
    const view = evaluateGuide(stepInput(), doneExcept(["turn-activity", "contest-muster"]));
    if (view.kind !== "step") throw new Error("expected a step");
    const html = guideCardHtml(view, false);
    const bar = html.match(/<span class="tg-count">([^<]+)<\/span>/)?.[1];
    expect(html.match(/<span class="tg-badge">([^<]+)<\/span>/)?.[1]).toBe(bar);
  });
});

// First-15 playtest 2026-11-28 (pt-craftseeker): after Expand To on a town outside reach (a waypoint
// chain), the step still said "Tap the marked town, then Expand To" while the order was underway.
describe("a queued Expand To toward the town", () => {
  it("counts the town as being taken, without a tile change", () => {
    const state = createInitialState();
    state.me = ME;
    const town = { name: "Mythharbor Vault", type: "FARMING", populationTier: "TOWN" } as unknown as NonNullable<Tile["town"]>;
    state.tiles.set(tileKey(6, 0), tile({ x: 6, y: 0, town }));
    expect(buildGuideInput(state).footholdTargets.town).toEqual(expect.objectContaining({ pending: [], expand: [{ x: 6, y: 0 }] }));
    state.waypoint = [{ target: { x: 6, y: 0 } } as unknown as (typeof state.waypoint)[number]];
    const queued = buildGuideInput(state);
    expect(queued.footholdTargets.town).toEqual(expect.objectContaining({ pending: [{ x: 6, y: 0 }], expand: [] }));
    const view = evaluateGuide({ ...stepInput({ footholdTargets: queued.footholdTargets }), checklist: { ...stepInput().checklist, townExpanded: false } }, new Set(["look-pan", "look-zoom", "look-explore"]));
    expect(view).toEqual(expect.objectContaining({ title: "Taking the marked town..." }));
  });
});
