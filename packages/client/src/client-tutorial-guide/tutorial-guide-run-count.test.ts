// @vitest-environment happy-dom
// First-15 playtest round 3 (pt-achiever): "Guide complete 22/22", then "Try First battle" dropped the player back to
// 18/23 on the "Swear fealty" step they had already got past, and the total moved 17 -> 22 -> 23.
// - The last step, met by a passing state (the alliance pick selected), finished the guide without being saved.
// - The other path counted the shared steps again, so a finished guide fell back below complete.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tileKey } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { resetOnboardingChecklistOverlayForTests } from "../client-onboarding-checklist/client-onboarding-checklist-overlay.js";
import { tickOnboardingUiGateForFrame } from "../client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import { resetGuideInputSignalsForTests } from "./tutorial-guide-input-signals.js";
import { resetGuideInputCacheForTests } from "./tutorial-guide-input.js";
import { markGuideStepsCompleted, readGuideProgress, resetGuideStorageMemoryForTests, setGuideStatus } from "./tutorial-guide-storage.js";
import { evaluateGuide, GUIDE_STEPS, type GuideInput } from "./tutorial-guide-steps.js";
import { resetTutorialGuideForTests } from "./tutorial-guide.js";
import { guideCardHtml } from "./tutorial-guide-card.js";
import { EMPTY_GUIDE_GROW } from "./tutorial-guide-grow-input.js";
import type { GuideCamp } from "./tutorial-guide-camp-input.js";

const noCamp: GuideCamp = { inFog: false, sighted: false, won: false, bordersMine: false, selected: false, flagTiles: [], landRoute: false, marching: false };

const input = (overrides: Partial<GuideInput> = {}): GuideInput => ({
  checklist: { step: "DONE", townFound: true, townExpanded: true, foodFound: true, foodExpanded: true, foodSlotsFound: 4, foodSlotsClaimed: 4, foodSlotsTarget: 4, highlightTiles: [] },
  footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } },
  manufactoryResearched: true,
  manufactoryUnlocked: true,
  afcUpgradeReady: false,
  afcUpgradeInstalled: true,
  foodSlotFree: true,
  rivalHouseMet: true,
  diplomacyUsed: true,
  panned: true,
  zoomed: true,
  openPanel: null,
  hudV2: true,
  activityDashboardOpen: true,
  manifestCount: 1,
  ownsBuiltStructure: true,
  ownsRelayBeacon: true,
  beaconSite: () => undefined,
  buildTargetTiles: [{ x: 5, y: 5 }],
  musterUnlocked: false,
  ownsMusterFlag: false,
  musterTargetTiles: [],
  attackLaunched: false,
  attackTargetTiles: () => [],
  truceStage: "active",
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

const SHARED = GUIDE_STEPS.filter((s) => !s.path && !s.regimentsOnly).map((s) => s.id);
const GROW = GUIDE_STEPS.filter((s) => s.path === "grow").map((s) => s.id);
const BATTLE = GUIDE_STEPS.filter((s) => s.path === "battle" && !s.regimentsOnly).map((s) => s.id);
/** Grow your town finished, except the alliance step (the playtest's saved progress). */
const grownWithoutAlliance = (): Set<string> => new Set([...SHARED.filter((id) => id !== "diplomacy-alliance"), "path-grow", ...GROW]);

describe("the guide's progress count", () => {
  it("saves the last step when it is what finishes the guide", () => {
    const view = evaluateGuide(input({ allianceSeen: true }), grownWithoutAlliance());
    expect(view).toEqual({ kind: "done", newlyCompleted: ["diplomacy-alliance"] });
  });

  it("the other path is its own run: only its steps count, and no shared step comes back", () => {
    const done = new Set([...grownWithoutAlliance(), "path-battle"]);
    const view = evaluateGuide(input(), done);
    expect(view.kind).toBe("step");
    if (view.kind !== "step") return;
    expect(view.step.id).not.toBe("diplomacy-alliance");
    expect(BATTLE).toContain(view.step.id);
    expect(view.totalCount).toBe(BATTLE.length);
  });

  it("keeps one total until a path is picked, then grows by what the picked button announced", () => {
    const beforePick = new Set(SHARED.slice(0, 3));
    const early = evaluateGuide(input({ rivalHouseMet: false, truceStage: "none", panned: false, zoomed: false }), new Set());
    const later = evaluateGuide(input(), beforePick);
    const atChoice = evaluateGuide(input({ allianceSeen: true }), new Set(SHARED.filter((id) => id !== "turn-path")));
    const totals = [early, later, atChoice].map((v) => (v.kind === "step" ? v.totalCount : -1));
    expect(new Set(totals)).toEqual(new Set([SHARED.length]));
    if (atChoice.kind !== "step") return;
    expect(atChoice.choice?.adds).toEqual({ battle: BATTLE.length, grow: GROW.length });
    expect(guideCardHtml(atChoice, true)).toContain(`+${GROW.length} steps`);
    const picked = evaluateGuide(input(), new Set([...SHARED.filter((id) => id !== "turn-path"), "path-grow"]));
    expect(picked.kind === "step" && picked.totalCount).toBe(SHARED.length + GROW.length);
  });
});

// --- The card in the corner: the playtest's sequence ---

const ME = "p1";
const EMAIL = "runs@example.com";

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
  const tiles: Array<Partial<Tile> & { x: number; y: number }> = [
    { x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "SETTLEMENT" } as never },
    { x: 4, y: 0, ownerId: "p2", ownershipState: "SETTLED" }
  ];
  for (const t of tiles) state.tiles.set(tileKey(t.x, t.y), { terrain: "LAND", ...t } as Tile);
  state.tilesRevision += 1;
  return state;
};

const card = () => document.getElementById("tutorial-guide-root");

describe("Guide complete, then Try the other path", () => {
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

  it("never drops a finished guide back onto a step already past", () => {
    setGuideStatus("active", EMAIL);
    markGuideStepsCompleted([...grownWithoutAlliance()], EMAIL);
    const state = playerState();
    tickOnboardingUiGateForFrame(state, vi.fn());
    expect(card()?.querySelector(".tg-chapter")?.textContent).toContain("Diplomacy");
    // The alliance pick is selected for a moment (state.outgoingAllianceRequests here): that finishes the guide.
    state.outgoingAllianceRequests = [{ id: "r1" } as never];
    tickOnboardingUiGateForFrame(state, vi.fn());
    expect(card()?.textContent).toContain("Guide complete");
    expect(readGuideProgress(EMAIL).steps).toContain("diplomacy-alliance");

    // The pick is gone again; the player tries First battle.
    state.outgoingAllianceRequests = [];
    (card()?.querySelector("[data-guide-complete-path]") as HTMLElement | null)?.click();
    tickOnboardingUiGateForFrame(state, vi.fn());
    expect(card()?.querySelector(".tg-chapter")?.textContent).not.toContain("Diplomacy");
    expect(card()?.querySelector(".tg-count")?.textContent).toMatch(new RegExp(`/${BATTLE.length}$`));
  });
});
