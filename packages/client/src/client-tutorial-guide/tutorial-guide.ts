// The tutorial guide's controller. Runs every frame (from
// client-onboarding-ui-overlays.ts's frame tick) for an account enrolled in
// the guide (tutorial-guide-storage.ts): evaluates the steps against the
// current state, persists newly completed steps, keeps the corner card and
// HUD-button outline in sync, and returns the map tiles to ring. Those tiles
// go into state.onboardingHighlightTiles, which both map renderers already
// draw (client-onboarding-checklist-highlight.ts for 2D,
// client-map-3d-onboarding-checklist-highlight.ts for true-3D), so every map
// highlight the guide shows is in both renderers by construction.
//
// For an enrolled account the guide replaces the New empire checklist bubble
// (its four goals are the guide's "A foothold" chapter). Every player is
// enrolled at the start of each season (tutorial-guide-storage.ts); only a
// session with no known season and an existing account keeps the checklist.

import { watchingOwnFight } from "../client-house-charges/client-watching-fight.js";
import { buildGuideInput, type GuideInputState } from "./tutorial-guide-input.js";
import { evaluateGuide, GUIDE_STEPS, guideBeaconSite, needsTownForBuild, guideRecommendsAfcUpgrade, guideRecommendsManifest, RECOMMENDED_FIRST_AFC_UPGRADE_ID, RECOMMENDED_FIRST_MANIFEST_ID, type GuideView } from "./tutorial-guide-steps.js";
import { isGuideActive, markGuideStepsCompleted, readGuideProgress, setGuideStatus } from "./tutorial-guide-storage.js";
import {
  guideCardRect,
  removeGuideCard,
  renderGuideCard,
  renderGuideCompleteCard,
  syncGuideCardLayer,
  type GuideCardHandlers
} from "./tutorial-guide-card.js";
import { syncGuideManifestPick } from "./tutorial-guide-manifest-pick.js";
import { setGuideManufactoryTargets } from "./tutorial-guide-manufactory-recommendation.js";
import { CHARGES_STEP_ID } from "./tutorial-guide-charges-step.js";
import { syncGuideAfcPick } from "./tutorial-guide-afc-pick.js";
import { removeGuideAnchorOutline, syncGuideAnchorOutline } from "./tutorial-guide-anchor.js";
import { resetGuideInputSignalsForTests } from "./tutorial-guide-input-signals.js";
import { GROW_EXPAND_STEP_ID } from "./tutorial-guide-grow-steps.js";
import { guideGrowLandShown } from "./tutorial-guide-grow-input.js";
import { manufactoryTowns } from "./tutorial-guide-manufactory-step.js";
import { syncGuideCardPlacement, type GuideTileProjector } from "./tutorial-guide-placement.js";
import { guideShownSpot } from "./tutorial-guide-shown-spot.js";
import { noteGuideShowMe, resetGuideShowMeForTests, syncGuideShowMe } from "./tutorial-guide-show-me.js";
import { debugAuthIdentityKeyForEmail } from "../client-debug/client-debug.js";
import { centerCameraOnDiscoveryTarget } from "../client-discovery-tips/client-discovery-tip-overlay.js";
import { setOnboardingRelayBeaconSite } from "../client-onboarding-checklist/client-onboarding-relay-beacon-recommendation.js";
import { isOnboardingChecklistCompleted, markOnboardingChecklistCompleted } from "../client-onboarding-checklist/client-onboarding-checklist-storage.js";
import { syncGuideCardAlertYield } from "./tutorial-guide-alert-yield.js";
import { resetGuideFoodFallbackForTests, syncGuideFoodStep } from "./tutorial-guide-food-fallback.js";
import { activeGuidePath, GUIDE_CHOICE_STEP_ID, GUIDE_PATH_MARKER, guidePathFinished, guideRunSteps, otherGuidePathOffer, type GuidePath } from "./tutorial-guide-paths.js";

type StepView = Extract<GuideView, { kind: "step" }>;

let expanded = true;
let lastSignature = "";
let lastView: StepView | undefined;
let lastAuthEmail: string | null | undefined;
let lastIdentityKey: string | undefined;
// The last state rendered for, so a card button can re-render immediately
// instead of waiting for the next frame tick.
let lastState: GuideInputState | undefined;
let showMeIndex = 0;
let checklistFlagSynced = false;
// The total of the run the card last showed, for the Guide complete card's "n/n".
let lastRunTotal: number | undefined;
// After Finish: the last step id shown ("" while waiting; undefined before
// Finish or after the guide restarts), the steps already unfolded for once,
// and whether this page has shown the guide since Finish (so the Guide
// complete card is earned even if a dialog hid the launcher meanwhile).
let postFinishKey: string | undefined;
const postFinishOpened = new Set<string>();
let postFinishShown = false;
// The card stays open unless the player folds it (first-15 r4, pt-newcomer and pt-grandparent): it used to
// fold for a scout drone's plan, flight and report, and after every alert, so it vanished on Go, on a drone
// report and after a popup, and started as a "?" on landing. An alert still hides it while it is up
// (tutorial-guide-alert-yield.ts); the drone's pill and report push it to the other side (tutorial-guide-placement.ts).
// A food step that ended with nothing left to ask for: its one line, shown on the card of the step that followed.
let foodNote: { text: string; stepId: string } | undefined;

const resetPostFinish = (): void => {
  postFinishKey = undefined;
  postFinishOpened.clear();
  postFinishShown = false;
};

/** Steps of this run (tutorial-guide-paths.ts guideRunSteps) still to do; the choice card counts as done once a path is picked. */
const stepsLeft = (done: ReadonlySet<string>): number => {
  const path = activeGuidePath(done);
  return guideRunSteps(GUIDE_STEPS, done).filter((s) => !done.has(s.id) && !(path && s.id === GUIDE_CHOICE_STEP_ID)).length;
};

/**
 * Starts one of the guide's two endings (tutorial-guide-paths.ts): from the choice card, or afterwards from the
 * Guide complete card or Settings › Hints for the path not yet tried. Reopens the card on it.
 */
export const startTutorialGuidePath = (path: GuidePath, authEmail: string | null | undefined): void => {
  markGuideStepsCompleted([GUIDE_PATH_MARKER[path]], authEmail);
  setGuideStatus("active", authEmail);
  reopenTutorialGuideCard();
};

/** Ends the guide with the Guide complete card, offering the ending not yet tried. */
const completeGuide = (): void => {
  resetPostFinish();
  setGuideStatus("done", lastAuthEmail);
  setOnboardingRelayBeaconSite(undefined);
  removeTutorialGuideUi();
  const done = new Set(readGuideProgress(lastAuthEmail).steps);
  const offer = otherGuidePathOffer(done);
  const email = lastAuthEmail;
  // The run just finished: with both paths finished activeGuidePath can name the other one, so the card's last total wins.
  const stepCount = lastRunTotal ?? guideRunSteps(GUIDE_STEPS, done).length;
  lastRunTotal = undefined;
  renderGuideCompleteCard(stepCount, offer ? { path: offer, onTry: (path) => startTutorialGuidePath(path, email) } : undefined);
};

/**
 * After Finish the guide only holds steps that are waiting: fold while they
 * wait, unfold the first time each becomes doable. Availability can flicker
 * (a rival's only tile leaves the map), so a step unfolds once, and the card
 * folds again only after Finish, a reload, or a step being done -- never over
 * the player's own fold or unfold. A guide restarted without Finish (new
 * season, Restart on another device) starts unfolded.
 */
const syncPostFinishFold = (view: StepView, completed: ReadonlySet<string>): void => {
  if (!guidePathFinished(completed)) {
    if (postFinishKey !== undefined) {
      resetPostFinish();
      expanded = true;
    }
    return;
  }
  postFinishShown = true;
  const key = view.waiting ? "" : view.step.id;
  if (key === postFinishKey) return;
  if (!view.waiting) {
    if (!postFinishOpened.has(key)) {
      postFinishOpened.add(key);
      expanded = true;
    }
  } else if (postFinishKey === undefined || completed.has(postFinishKey)) {
    expanded = false;
  }
  postFinishKey = key;
};

const forceRerender = (): void => {
  lastSignature = "";
  if (lastState) renderTutorialGuide(lastState, false);
};

const handlers: GuideCardHandlers = {
  onShowMe: () => {
    const tiles = lastView?.highlightTiles ?? [];
    if (tiles.length === 0) return;
    const target = tiles[showMeIndex % tiles.length]!;
    showMeIndex += 1;
    centerCameraOnDiscoveryTarget({ x: target.x, y: target.y });
    // Once the camera settles, the target is panned clear of the card, or the card folds (tutorial-guide-show-me.ts).
    noteGuideShowMe(target, performance.now());
  },
  onSkip: () => {
    if (lastView) markGuideStepsCompleted([lastView.step.id], lastAuthEmail);
    forceRerender();
  },
  // Finish never drops steps: with Contest / Diplomacy still waiting for a
  // first contact, the guide stays running, folded to its launcher, and
  // reopens on its own when one of them can be done (renderTutorialGuide).
  // Playtest 2026-11: pressing Finish at 13/16 felt like losing three steps.
  onFinish: () => {
    if (lastView) markGuideStepsCompleted([lastView.step.id], lastAuthEmail);
    const doneIds = new Set(readGuideProgress(lastAuthEmail).steps);
    if (stepsLeft(doneIds) > 0) {
      expanded = false;
      postFinishKey = "";
      postFinishShown = true;
      forceRerender();
      return;
    }
    completeGuide();
  },
  onHide: () => {
    setGuideStatus("dismissed", lastAuthEmail);
    setOnboardingRelayBeaconSite(undefined);
    removeTutorialGuideUi();
  },
  onChoosePath: (path) => {
    markGuideStepsCompleted([GUIDE_PATH_MARKER[path]], lastAuthEmail);
    expanded = true;
    forceRerender();
  },
  onToggle: () => {
    expanded = !expanded;
    forceRerender();
  }
};

export const removeTutorialGuideUi = (): void => {
  removeGuideCard();
  removeGuideAnchorOutline();
  syncGuideManifestPick(undefined);
  syncGuideAfcPick(undefined);
  setGuideManufactoryTargets(undefined);
  lastSignature = "";
  lastView = undefined;
};

/**
 * True while the guide card is up, expanded, on a step the player can do now:
 * discovery tips then wait so the corner isn't crowded. A minimised card, or a
 * guide only waiting on a first contact (which can take a whole season), lets
 * them through. Before the first render the guide counts as holding.
 */
export const isTutorialGuideHoldingTips = (authEmail: string | null | undefined): boolean =>
  isGuideActive(authEmail) && (lastView === undefined || (expanded && !lastView.waiting));

/** True while this account has the guide running (enrolled and not finished or hidden). */
export const isTutorialGuideRunning = (authEmail: string | null | undefined): boolean => isGuideActive(authEmail);

/**
 * True for any account that was enrolled in the guide, running or not. Such an
 * account never falls back to the New empire checklist bubble: after Finish or
 * Skip guide the corner stays empty instead of showing a different UI.
 */
export const isEnrolledInTutorialGuide = (authEmail: string | null | undefined): boolean => readGuideProgress(authEmail).status !== "";

/** A HUD v2 full-screen view is open (client-hud-v2-context.ts sets the body class). */
const bodyHasScreenOpen = (): boolean => typeof document !== "undefined" && document.body.classList.contains("hud-v2-screen-open");

const signatureOf = (view: StepView): string =>
  [view.step.id, view.title, view.why, view.lookFor?.join(",") ?? "", view.laterChapterTitles.join(","), view.completedCount, view.waiting, view.highlightTiles.length > 0, view.note ?? "", expanded].join("|");

/**
 * Evaluates and renders the guide. Returns the map tiles to highlight (empty
 * while the guide is hidden, finished or `deferred` -- see
 * client-onboarding-ui-gate.ts: a dialog covers the map or the AFC landing
 * hasn't finished).
 */
export const renderTutorialGuide = (state: GuideInputState, deferred: boolean): Array<{ x: number; y: number }> => {
  // A different account signed in on this page: nothing from the previous
  // one (input signals, minimised card, synced checklist flag) carries over.
  // Compared by storage scope, not email: every guest's email is "", but each guest has its own scope.
  if (lastState && lastIdentityKey !== debugAuthIdentityKeyForEmail(state.authEmail)) {
    removeTutorialGuideUi();
    resetTutorialGuideForTests();
    resetGuideInputSignalsForTests();
  }
  lastAuthEmail = state.authEmail;
  lastIdentityKey = debugAuthIdentityKeyForEmail(state.authEmail);
  lastState = state;
  if (!state.me || !isGuideActive(state.authEmail)) {
    if (lastView) {
      setOnboardingRelayBeaconSite(undefined);
      removeTutorialGuideUi();
    }
    return [];
  }
  const input = buildGuideInput(state);
  // Keep the account-level checklist flag in step with the guide's foothold
  // chapter, as the checklist bubble does for accounts without the guide.
  if (input.checklist.step === "DONE" && !checklistFlagSynced) {
    checklistFlagSynced = true;
    if (!isOnboardingChecklistCompleted(state.authEmail)) markOnboardingChecklistCompleted(state.authEmail);
  }
  const completed = new Set(readGuideProgress(state.authEmail).steps);
  const view = evaluateGuide(input, completed);
  // Also on "done": a last step met by a passing state (the alliance pick selected) must be saved, or the next run
  // (the other path) finds it undone (first-15 playtest round 3: "Swear fealty" came back after Guide complete).
  if (view.newlyCompleted.length > 0) markGuideStepsCompleted(view.newlyCompleted, state.authEmail);
  if (view.kind === "done") {
    // The last waiting step done after Finish: acknowledge it, once no dialog covers the corner.
    if (lastView || postFinishShown) {
      if (deferred) {
        if (lastView) removeTutorialGuideUi();
        return [];
      }
      completeGuide();
    } else {
      setGuideStatus("done", state.authEmail);
      setOnboardingRelayBeaconSite(undefined);
    }
    return [];
  }
  const endedFood = syncGuideFoodStep(state, input, view.waiting || deferred ? undefined : view.step.id, view.newlyCompleted);
  if (endedFood) foodNote = { text: endedFood, stepId: view.step.id };
  else if (foodNote && foodNote.stepId !== view.step.id) foodNote = undefined;
  if (foodNote) view.note = foodNote.text;
  syncPostFinishFold(view, completed);
  guideGrowLandShown(state, view.step.id === GROW_EXPAND_STEP_ID && !view.waiting);
  setOnboardingRelayBeaconSite(!deferred && !view.waiting ? guideBeaconSite(view.step.id, input) : undefined);
  if (deferred) {
    if (lastView) removeTutorialGuideUi();
    return [];
  }
  if (lastView?.step.id !== view.step.id) showMeIndex = 0;
  lastView = view;
  lastRunTotal = view.totalCount;
  const signature = signatureOf(view);
  if (signature !== lastSignature) {
    lastSignature = signature;
    renderGuideCard(view, expanded, handlers);
  }
  // Without a town the build step points at a town to take, not at Manufactory sites.
  // Only towns with an open plot: with none, the step marks a plot to take (tutorial-guide-manufactory-step.ts).
  const manufactoryStep = view.step.id === "build-first" && !needsTownForBuild(input) && manufactoryTowns(input).length > 0;
  const buildAnchor = manufactoryStep && input.manufactoryUnlocked ? "manufactory" : undefined;
  syncGuideAnchorOutline(expanded ? buildAnchor ?? view.anchor : undefined);
  // Over the Charges cards only while the guide is about them: a phone's cards need the whole panel otherwise.
  const overPanel = input.openPanel === "manpower" || (input.openPanel === "charges" && view.step.id === CHARGES_STEP_ID);
  // Not over Settings: on the new HUD its modal dim shares the raised layer.
  syncGuideCardLayer((input.openPanel !== null && input.openPanel !== "settings") || bodyHasScreenOpen(), overPanel, input.openPanel !== null || bodyHasScreenOpen(), input.openPanel === "charges");
  syncGuideManifestPick(!view.waiting && guideRecommendsManifest(view.step.id) ? RECOMMENDED_FIRST_MANIFEST_ID : undefined);
  setGuideManufactoryTargets(manufactoryStep && !view.waiting ? view.highlightTiles : undefined);
  syncGuideAfcPick(!view.waiting && guideRecommendsAfcUpgrade(view.step.id) ? RECOMMENDED_FIRST_AFC_UPGRADE_ID : undefined);
  return [...view.highlightTiles];
};

/** Every frame, after renderTutorialGuide: moves the card off the step's ringed tiles, the spot a Show button moved the `camera` to, and notifications (tutorial-guide-placement.ts). */
export const syncTutorialGuidePlacement = (project: GuideTileProjector | undefined, nowMs: number, camera?: { camX?: number; camY?: number; camSubX?: number; camSubY?: number }): void => {
  if (!lastView) return;
  syncGuideCardAlertYield(document, watchingOwnFight(lastState));
  const shown = camera?.camX !== undefined && camera.camY !== undefined ? guideShownSpot({ x: camera.camX, y: camera.camY, subX: camera.camSubX ?? 0, subY: camera.camSubY ?? 0 }) : undefined;
  syncGuideCardPlacement(shown ? [...lastView.highlightTiles, shown] : lastView.highlightTiles, project, nowMs);
  if (syncGuideShowMe(project, guideCardRect(), nowMs)) {
    expanded = false;
    forceRerender();
  }
};

/** Settings "Restart guide": reopen the card on the first unfinished step. */
export const reopenTutorialGuideCard = (): void => {
  expanded = true;
  resetPostFinish();
  lastSignature = "";
};

/** Resets module state that persists across renders (account switch, and tests). */
export const resetTutorialGuideForTests = (): void => {
  expanded = true;
  lastSignature = "";
  lastView = undefined;
  lastAuthEmail = undefined;
  lastIdentityKey = undefined;
  lastState = undefined;
  showMeIndex = 0;
  checklistFlagSynced = false;
  lastRunTotal = undefined;
  foodNote = undefined;
  resetGuideFoodFallbackForTests();
  resetGuideShowMeForTests();
  resetPostFinish();
};
