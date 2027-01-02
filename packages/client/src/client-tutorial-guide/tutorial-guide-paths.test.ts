// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tileKey } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { resetOnboardingChecklistOverlayForTests } from "../client-onboarding-checklist/client-onboarding-checklist-overlay.js";
import { refreshOnboardingChecklistHighlight, tickOnboardingUiGateForFrame } from "../client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import { resetGuideInputSignalsForTests } from "./tutorial-guide-input-signals.js";
import { resetGuideInputCacheForTests } from "./tutorial-guide-input.js";
import { markGuideStepsCompleted, readGuideProgress, resetGuideStorageMemoryForTests, setGuideStatus } from "./tutorial-guide-storage.js";
import { evaluateGuide, GUIDE_STEPS, type GuideInput } from "./tutorial-guide-steps.js";
import { resetTutorialGuideForTests } from "./tutorial-guide.js";
import { guideCardHtml } from "./tutorial-guide-card.js";
import { activeGuidePath, otherGuidePathOffer, recommendedGuidePath } from "./tutorial-guide-paths.js";
import { EMPTY_GUIDE_GROW, type GuideGrow } from "./tutorial-guide-grow-input.js";
import type { GuideCamp } from "./tutorial-guide-camp-input.js";
import { bindHintsSettingsControls, hintsSettingsFieldHtml } from "../client-discovery-tips/client-hints-settings-ui.js";

// Owner decision 2026-11-28 (newcomer persona: wanted a calm ending, fighting optional): after Diplomacy and the
// Chronicle, one card offers two endings, "First battle" and "Grow your town". Either one finishes the guide.

const noCamp: GuideCamp = { inFog: false, sighted: false, won: false, bordersMine: false, selected: false, flagTiles: [], landRoute: false, marching: false };
const leadCamp: GuideCamp = { ...noCamp, target: { x: 30, y: 10 }, inFog: true };
const town = { x: 5, y: 5 };

const input = (overrides: Partial<GuideInput> = {}): GuideInput => ({
  checklist: { step: "DONE", townFound: true, townExpanded: true, foodFound: true, foodExpanded: true, foodSlotsFound: 4, foodSlotsClaimed: 4, foodSlotsTarget: 4, highlightTiles: [] },
  footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } },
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
  activityDashboardOpen: true,
  manifestCount: 1,
  ownsBuiltStructure: true,
  ownsRelayBeacon: true,
  beaconSite: () => undefined,
  buildTargetTiles: [town],
  musterUnlocked: false,
  ownsMusterFlag: false,
  musterTargetTiles: [],
  attackLaunched: false,
  attackTargetTiles: () => [],
  truceStage: "none",
  camp: noCamp,
  grow: () => EMPTY_GUIDE_GROW,
  allianceStanding: "SWEAR",
  allianceSeen: false,
  scout: "ready",
  exploreTarget: () => undefined,
  nothingToExplore: () => true,
  scoutFlights: 3,
  ...overrides
});

/** Everything before the choice done (Diplomacy still waits on a first contact). */
const beforeChoice = (): Set<string> => {
  const at = GUIDE_STEPS.findIndex((s) => s.id === "turn-path");
  // Regiments are off here: their steps neither show nor count.
  return new Set(GUIDE_STEPS.slice(0, at).filter((s) => !s.regimentsOnly).map((s) => s.id));
};

const growWith = (grow: Partial<GuideGrow>): Pick<GuideInput, "grow"> => ({ grow: () => ({ ...EMPTY_GUIDE_GROW, town, ...grow }) });

describe("the choice between the guide's two endings", () => {
  it("comes after Diplomacy and the Chronicle, as one card with two buttons", () => {
    const ids = GUIDE_STEPS.map((s) => s.id);
    expect(ids.indexOf("turn-path")).toBe(ids.indexOf("turn-activity") + 1);
    expect(ids.indexOf("diplomacy-alliance")).toBeLessThan(ids.indexOf("turn-path"));
    const view = evaluateGuide(input({ camp: leadCamp }), beforeChoice());
    expect(view).toMatchObject({ kind: "step", step: { id: "turn-path" }, chapterTitle: "What next?", choice: { recommended: "battle" } });
    if (view.kind !== "step") return;
    const html = guideCardHtml(view, true);
    expect(html).toContain('data-guide-action="path-battle"');
    expect(html).toContain('data-guide-action="path-grow"');
    expect(html).not.toContain('data-guide-action="finish"');
    expect(html.indexOf("path-battle")).toBeLessThan(html.indexOf("path-grow"));
  });

  it("suggests Grow your town first when no camp is reachable", () => {
    expect(recommendedGuidePath({ camp: noCamp, scout: "ready" })).toBe("grow");
    expect(recommendedGuidePath({ camp: leadCamp, scout: "none" })).toBe("grow");
    expect(recommendedGuidePath({ camp: { ...noCamp, target: { x: 1, y: 1 }, sighted: true, landRoute: false }, scout: "ready" })).toBe("grow");
    expect(recommendedGuidePath({ camp: { ...noCamp, target: { x: 1, y: 1 }, sighted: true, landRoute: true }, scout: "ready" })).toBe("battle");
    const view = evaluateGuide(input(), beforeChoice());
    expect(view).toMatchObject({ step: { id: "turn-path" }, choice: { recommended: "grow" }, why: "No Insurgent camp in reach. Grow your town." });
    if (view.kind !== "step") return;
    const html = guideCardHtml(view, true);
    expect(html.indexOf("path-grow")).toBeLessThan(html.indexOf("path-battle"));
    expect(html).toMatch(/tg-btn tg-btn-primary" data-guide-action="path-grow"/);
  });

  it("neither path's steps show or tick before the choice", () => {
    const view = evaluateGuide(input({ camp: leadCamp, ownsMusterFlag: true, ...growWith({ expandQueued: true }) }), beforeChoice());
    expect(view.kind === "step" && view.newlyCompleted).toEqual([]);
    expect(view.kind === "step" && view.totalCount).toBe(beforeChoice().size + 1);
  });

  it("First battle keeps its existing steps and Finish", () => {
    const done = new Set([...beforeChoice(), "path-battle"]);
    expect(evaluateGuide(input({ camp: leadCamp }), done)).toMatchObject({ step: { id: "camp-scout" }, chapterTitle: "First battle" });
    expect(evaluateGuide(input(), done)).toMatchObject({ step: { id: "turn-finish" } });
  });

  it("a player who already started First battle continues it without the choice", () => {
    expect(activeGuidePath(new Set(["camp-scout"]))).toBe("battle");
    expect(activeGuidePath(new Set(["contest-muster"]))).toBe("battle");
    expect(activeGuidePath(new Set(["turn-finish"]))).toBe("battle");
    expect(activeGuidePath(beforeChoice())).toBeUndefined();
    const view = evaluateGuide(input({ camp: { ...leadCamp, inFog: false, sighted: true, landRoute: true, flagTiles: [{ x: 1, y: 1 }] }, musterUnlocked: true }), new Set([...beforeChoice(), "camp-scout"]));
    expect(view).toMatchObject({ step: { id: "contest-muster" } });
  });
});

// Six-player playtest 2026-12-31, pt-oldphone: three regiments trained, a camp 9 steps away, and the guide never got to it.
describe("First battle once a regiment is ready", () => {
  const regiments = { onFlags: 0, coming: 0, waiting: true, owned: 1, flagTiles: [] };
  const early = new Set(["look-pan", "look-zoom", "look-explore", "foothold-take-town", "foothold-take-food"]);
  const notYet = { activityDashboardOpen: false, afcUpgradeInstalled: false, afcUpgradeReady: true };

  beforeEach(() => applyRegimentsMessage({ type: "REGIMENTS", enabled: true, serverNow: 0, regiments: [] }, 0));
  afterEach(() => resetClientRegiments());

  it("offers the choice right away, First battle first", () => {
    const view = evaluateGuide(input({ camp: leadCamp, regiments, ...notYet }), early);
    expect(view).toMatchObject({ step: { id: "turn-path" }, title: "Your regiment is ready: pick what's next", choice: { recommended: "battle" }, waiting: false });
  });

  // Six-player playtest 2027-01-06 (pt-techtree): "ready" two minutes before it was.
  it("doesn't call a regiment ready that is still training or marching", () => {
    const view = evaluateGuide(input({ camp: leadCamp, regiments: { ...regiments, waiting: false, coming: 1 }, ...notYet }), early);
    expect(view).toMatchObject({ step: { id: "turn-path" }, title: "Your regiment is on its way: pick what's next" });
  });

  it("keeps the usual order without a regiment, a camp in reach, or a town", () => {
    const stepId = (over: Partial<GuideInput>, done = early) => {
      const view = evaluateGuide(input({ camp: leadCamp, regiments, ...notYet, ...over }), done);
      return view.kind === "step" ? view.step.id : "done";
    };
    expect(stepId({ regiments: { ...regiments, waiting: false } })).not.toBe("turn-path");
    expect(stepId({ regiments: undefined })).not.toBe("turn-path");
    // Round 21 (pt-warlord, pt-predator): "First battle" stayed up through a war they were winning.
    expect(stepId({ regiments: { ...regiments, fought: true } })).not.toBe("turn-path");
    expect(stepId({ camp: noCamp })).not.toBe("turn-path");
    expect(stepId({ camp: { ...leadCamp, inFog: false, sighted: true, landRoute: true, tooDear: true } })).not.toBe("turn-path");
  });

  it("then fights before the shared steps left, and comes back to them before Finish", () => {
    const picked = new Set([...early, "path-battle"]);
    expect(evaluateGuide(input({ camp: leadCamp, regiments, ...notYet }), picked)).toMatchObject({ step: { id: "camp-scout" } });
    const won = { ...leadCamp, inFog: false, sighted: true, won: true, landRoute: true };
    const after = evaluateGuide(input({ camp: won, regiments: { ...regiments, onFlags: 1 }, ownsMusterFlag: true, attackLaunched: true, ...notYet }), picked);
    expect(after.kind === "step" && after.step.path).toBeUndefined();
    expect(after.kind === "step" && after.step.id).not.toBe("turn-finish");
  });

  // pt-grandparent, same round: she grew in peace, never trained one, and lost everything that night.
  it("asks every player for a regiment to guard the town, before Diplomacy", () => {
    const ids = GUIDE_STEPS.map((s) => s.id);
    expect(ids.indexOf("build-guard")).toBe(ids.indexOf("diplomacy-truce") - 1);
    const upToGuard = new Set(ids.slice(0, ids.indexOf("build-guard")));
    const none = { ...regiments, waiting: false, owned: 0 };
    expect(evaluateGuide(input({ regiments: none }), upToGuard)).toMatchObject({ step: { id: "build-guard" }, anchor: "trainRegiment", highlightTiles: [town] });
    const trained = evaluateGuide(input({ regiments }), upToGuard);
    expect(trained.kind === "step" && trained.newlyCompleted).toContain("build-guard");
    resetClientRegiments();
    const off = evaluateGuide(input(), upToGuard);
    expect(off.kind === "step" && off.step.id).not.toBe("build-guard");
  });

  it("Grow your town picked early goes on with the usual steps", () => {
    const view = evaluateGuide(input({ camp: leadCamp, regiments, ...notYet }), new Set([...early, "path-grow"]));
    expect(view.kind === "step" && view.step.path).toBeUndefined();
  });
});

describe("Grow your town", () => {
  const done = (): Set<string> => new Set([...beforeChoice(), "path-grow"]);

  it("has 3-5 steps, all existing mechanics, ending on its own Finish", () => {
    const grow = GUIDE_STEPS.filter((s) => s.path === "grow").map((s) => s.id);
    expect(grow).toEqual(["grow-expand", "grow-garrison", "grow-farm", "grow-watch", "grow-finish"]);
  });

  it("walks Expand To -> Garrison -> Farm Plot -> watch the town, with Show me marks", () => {
    const set = done();
    const expand = evaluateGuide(input(growWith({ expandTargets: [{ x: 9, y: 5 }] })), set);
    expect(expand).toMatchObject({ step: { id: "grow-expand" }, title: "Tap the marked tile, then Expand To", chapterTitle: "Grow your town", highlightTiles: [{ x: 9, y: 5 }] });

    const queued = evaluateGuide(input(growWith({ expandQueued: true, garrisonTargets: [{ x: 6, y: 5 }], ringGarrisoned: true })), set);
    expect(queued).toMatchObject({ newlyCompleted: ["grow-expand"], step: { id: "grow-garrison" }, title: "Tap the marked land by your town, then Garrison", highlightTiles: [{ x: 6, y: 5 }] });
    set.add("grow-expand");

    const claim = evaluateGuide(input(growWith({ claimTargets: [{ x: 4, y: 5 }] })), set);
    expect(claim).toMatchObject({ step: { id: "grow-garrison" }, title: "Tap the marked land by your town, then Expand To", highlightTiles: [{ x: 4, y: 5 }] });

    const fed = evaluateGuide(input({ ...growWith({ ringGarrisoned: true }), farmPlot: () => ({ site: { x: 6, y: 6 }, underway: false }) }), set);
    expect(fed).toMatchObject({ newlyCompleted: ["grow-garrison"], step: { id: "grow-farm" }, title: "Tap the marked plot, then build a Farm Plot", highlightTiles: [{ x: 6, y: 6 }] });
    set.add("grow-garrison");

    const building = evaluateGuide(input({ ...growWith({ ringGarrisoned: true }), farmPlot: () => ({ underway: true }) }), set);
    expect(building).toMatchObject({ newlyCompleted: ["grow-farm"], step: { id: "grow-watch" }, title: "Tap your town to see it grow toward City", highlightTiles: [town] });
    set.add("grow-farm");

    const viewed = evaluateGuide(input(growWith({ townViewed: true })), set);
    expect(viewed).toMatchObject({ newlyCompleted: ["grow-watch"], step: { id: "grow-finish", acknowledge: true }, title: "That's the basics." });
    expect(viewed.kind === "step" && viewed.totalCount).toBe(beforeChoice().size + 1 + 5);
  });

  // Six-player playtest 2026-12-31, pt-grandparent: the island was all hers and the step had nothing to mark.
  it("points at the dock when no free land is left", () => {
    for (const [action, button] of [["expand", "Expand To"], ["garrison", "Garrison"], ["cross", "Cross the sea"]] as const) {
      const view = evaluateGuide(input({ ...growWith({ noLandLeft: true }), landDock: () => ({ action, x: 7, y: 8 }) }), done());
      expect(view).toMatchObject({ step: { id: "grow-expand" }, title: `This land is all yours: tap the marked dock, then ${button}`, highlightTiles: [{ x: 7, y: 8 }] });
    }
  });

  it("without a town of its own, asks for a town first", () => {
    const view = evaluateGuide(input({ buildTargetTiles: [] }), new Set([...done(), "grow-expand"]));
    expect(view).toMatchObject({ step: { id: "grow-garrison" } });
    expect(view.kind === "step" && view.title).not.toContain("Garrison the land");
  });

  it("finishing it finishes the guide, and offers First battle afterwards", () => {
    const finished = new Set([...done(), "grow-finish"]);
    expect(evaluateGuide(input(), new Set([...finished, ...GUIDE_STEPS.filter((s) => s.path === "grow").map((s) => s.id)]))).toEqual({ kind: "done", newlyCompleted: [] });
    expect(otherGuidePathOffer(finished)).toBe("battle");
    expect(otherGuidePathOffer(new Set([...finished, "path-battle"]))).toBeUndefined();
    expect(otherGuidePathOffer(done())).toBeUndefined(); // not before this path is finished
    // Starting the other path: its steps, not the finished one's.
    expect(activeGuidePath(new Set([...finished, "path-battle"]))).toBe("battle");
  });
});

// --- The card in the corner: the buttons, Finish, and the other ending afterwards ---

const ME = "p1";
const EMAIL = "grow@example.com";

const playerState = () => {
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
  const tiles: Array<Partial<Tile> & { x: number; y: number }> = [{ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT" } as never }];
  for (const t of tiles) state.tiles.set(tileKey(t.x, t.y), { terrain: "LAND", ...t } as Tile);
  state.tilesRevision += 1;
  return state;
};

const card = () => document.getElementById("tutorial-guide-root");
const click = (selector: string) => (card()?.querySelector(selector) as HTMLElement | null)?.click();

describe("the choice card in the corner", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = "";
    document.head.innerHTML = "";
    resetGuideStorageMemoryForTests();
    resetGuideInputSignalsForTests();
    resetGuideInputCacheForTests();
    resetTutorialGuideForTests();
    resetOnboardingChecklistOverlayForTests();
  });

  it("a button starts that path; its Finish ends the guide and the complete card offers the other path", () => {
    setGuideStatus("active", EMAIL);
    markGuideStepsCompleted([...beforeChoice()], EMAIL);
    const state = playerState();
    refreshOnboardingChecklistHighlight(state);
    expect(card()?.querySelector(".tg-chapter")?.textContent).toContain("What next?");
    click('[data-guide-action="path-grow"]');
    expect(readGuideProgress(EMAIL).steps).toContain("path-grow");
    expect(card()?.querySelector(".tg-chapter")?.textContent).toContain("Grow your town");

    markGuideStepsCompleted(["grow-expand", "grow-garrison", "grow-farm", "grow-watch"], EMAIL);
    tickOnboardingUiGateForFrame(state, vi.fn());
    click('[data-guide-action="finish"]');
    expect(readGuideProgress(EMAIL).status).toBe("done");
    expect(card()?.textContent).toContain("Guide complete");
    expect(card()?.querySelector("[data-guide-complete-path]")?.textContent).toBe("Try First battle");

    click("[data-guide-complete-path]");
    expect(readGuideProgress(EMAIL).status).toBe("active");
    expect(readGuideProgress(EMAIL).steps).toContain("path-battle");
    tickOnboardingUiGateForFrame(state, vi.fn());
    expect(card()?.querySelector(".tg-chapter")?.textContent).toContain("Your turn"); // First battle has no camp here: its Finish
  });

  it("Settings › Hints offers the path not yet tried once one is finished", () => {
    setGuideStatus("done", EMAIL);
    markGuideStepsCompleted([...beforeChoice(), "path-battle", "turn-finish"], EMAIL);
    const host = document.createElement("div");
    host.innerHTML = hintsSettingsFieldHtml(EMAIL);
    document.body.appendChild(host);
    const button = host.querySelector<HTMLButtonElement>("[data-settings-guide-path]");
    expect(button?.textContent).toBe("Guide: Grow your town");
    bindHintsSettingsControls(host, EMAIL);
    button?.click();
    expect(readGuideProgress(EMAIL).status).toBe("active");
    expect(activeGuidePath(new Set(readGuideProgress(EMAIL).steps))).toBe("grow");
  });

  it("Settings shows no path button before any ending is finished", () => {
    setGuideStatus("active", EMAIL);
    markGuideStepsCompleted([...beforeChoice()], EMAIL);
    expect(hintsSettingsFieldHtml(EMAIL)).not.toContain("data-settings-guide-path");
  });
});

// Six-player playtest 2026-12-31, pt-oldphone and pt-grandparent: "Grow your town" led straight to "Swear fealty".
describe("Grow your town picked with shared steps left", () => {
  beforeEach(() => applyRegimentsMessage({ type: "REGIMENTS", enabled: true, serverNow: 0, regiments: [] }, 0));
  afterEach(() => resetClientRegiments());

  it("goes to the town first, and to the shared steps before its Finish", () => {
    const regiments = { onFlags: 0, coming: 0, waiting: true, owned: 1, flagTiles: [] };
    const done = new Set([...beforeChoice(), "path-grow"]);
    done.delete("diplomacy-alliance");
    const met = { rivalHouseMet: true, diplomacyUsed: true, truceStage: "active" as const, regiments };
    expect(evaluateGuide(input({ ...met, ...growWith({}) }), done)).toMatchObject({ chapterTitle: "Grow your town" });
    for (const step of GUIDE_STEPS) if (step.path === "grow" && !step.acknowledge) done.add(step.id);
    expect(evaluateGuide(input({ ...met, ...growWith({}) }), done)).toMatchObject({ step: { id: "diplomacy-alliance" } });
  });
});
