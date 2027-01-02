// The tutorial guide's chapters and steps, as data. Every step is
// taught by doing: it completes when the game state (or a player input
// signal) shows the player did it, never by clicking "Next". Steps complete
// out of order too -- a player who commissions a Manifest before opening the
// manpower gauge gets that step ticked the moment they do it.
//
// Exploring comes first: the scout drone is free, flies from the AFC and
// reports towns, food and rivals, so it is how a new House finds what the
// foothold steps ask for. Whenever nothing is known to point at, the foothold
// steps ask for a drone flight before a Relay Beacon
// (tutorial-guide-foothold-targets.ts).
//
// Order matters for one rule of the game: no building (other than a Relay
// Beacon) can be built until the player has commissioned a Manifest, so the
// Manifest chapter comes before the Build chapter, and the Build step only
// becomes available once a Manifest is commissioned. The Relay Beacon
// chapter comes right after the foothold, since a beacon is the one building
// a new House can raise before any Manifest.
//
// Copy is deliberately short (about 10 words to do, one line of why) and
// uses canon terms from docs/lore/galactic-lore.md: Manifests are
// *commissioned*, barbarians are *Insurgents*, empires are *Houses*.

import { turnFinishTitle, turnFinishWhy } from "./tutorial-guide-turn-finish.js";
import { allianceTreatyLabel } from "../client-fealty/client-fealty.js";
import { GUIDE_CAMP_STEPS } from "./tutorial-guide-camp-steps.js";
import { GUIDE_CHOICE_STEP, GUIDE_GROW_STEPS } from "./tutorial-guide-grow-steps.js";
import { activeGuidePath, GUIDE_CHOICE_STEP_ID, guideBattleReady, guideRunSteps, guideScopeSteps, guideStepOrder, recommendedGuidePath, type GuidePath } from "./tutorial-guide-paths.js";
import { foodSlotExhausted, foodSlotTitle, foodSlotWhy, footholdFoodAvailable, footholdFoodDone, footholdFoodTitle, footholdFoodWhy, guideFoodStepHighlights } from "./tutorial-guide-food-fallback.js";
import { buildFirstHighlight, buildFirstTitle, buildFirstWhy } from "./tutorial-guide-manufactory-step.js";
import type { GuideInput } from "./tutorial-guide-input-types.js";
import { GUIDE_GUARD_STEP } from "./tutorial-guide-guard-step.js";
import { GUIDE_CHARGES_STEP } from "./tutorial-guide-charges-step.js";
import { exploreHighlight, targetHighlights, TOWN_STEP, townAction, townBeforeBeacon, townTitle, townWhy } from "./tutorial-guide-foothold-copy.js";

export { guideBeaconSite, needsTownForBuild } from "./tutorial-guide-foothold-copy.js";

export type GuideAnchorId = "manpower" | "charges" | "chargesCards" | "chargesSave" | "manifest" | "afc" | "manufactory" | "muster" | "regiment" | "trainRegiment" | "attack" | "activity" | "diplomacy" | "truce" | "truceAccept";

export { RECOMMENDED_FIRST_MANIFEST_ID } from "./tutorial-guide-first-manifest.js";

/** The AFC upgrade the guide recommends first: Founding Concession (first three towns +50% Coin, 2 fewer FOOD slots each). */
export const RECOMMENDED_FIRST_AFC_UPGRADE_ID = "afc-exchequer-1";

/** Grain (the FOOD icon, used on FARM tiles) and fish: the two food sources. */
export type GuideLookForIcon = "FOOD" | "FISH";
const FOOD_ICONS: ReadonlyArray<GuideLookForIcon> = ["FOOD", "FISH"];

export type { GuideInput } from "./tutorial-guide-input-types.js";
export type { GuidePath } from "./tutorial-guide-paths.js";

export type GuideChapterId = "look" | "foothold" | "reach" | "manpower" | "charges" | "manifest" | "afc" | "build" | "diplomacy" | "turn" | "choice" | "contest" | "grow";

export type GuideStepDef = {
  id: string;
  chapter: GuideChapterId;
  title: (input: GuideInput) => string;
  why: string | ((input: GuideInput) => string);
  isDone: (input: GuideInput) => boolean;
  /** Not yet possible (a prerequisite elsewhere in the game). Defaults to always available. */
  isAvailable?: (input: GuideInput) => boolean;
  /** Shown instead of the title while the step is not available yet. */
  waitingNote?: string | ((input: GuideInput) => string);
  /** While this step waits, Finish isn't offered: the wait ends by itself (e.g. saving up Coin), unlike meeting a rival. */
  waitBlocksFinish?: boolean | ((input: GuideInput) => boolean);
  highlight?: (input: GuideInput) => ReadonlyArray<{ x: number; y: number }>;
  /** The button to outline; a function may return undefined for nothing to outline right now. */
  anchor?: GuideAnchorId | ((input: GuideInput) => GuideAnchorId | undefined);
  /** Resource icons the card shows as "Look for", so the player knows what the target looks like on the map. */
  lookFor?: ReadonlyArray<GuideLookForIcon>;
  /** Completed by pressing the card's Finish button instead of by game state. */
  acknowledge?: boolean;
  /**
   * Added to the guide after players had already progressed past its place:
   * counts as done once the step right after it is in their saved progress
   * (itself saved or carried the same way), so an update never sends a player
   * back to an earlier chapter, while a step done out of order far ahead
   * does not tick it.
   */
  doneIfLaterStepDone?: boolean;
  /** Belongs to one of the guide's two endings (tutorial-guide-paths.ts): counted and shown only on that path. */
  path?: GuidePath;
  /** Only while the server runs standing regiments: otherwise it neither shows nor counts. */
  regimentsOnly?: boolean;
  /** The card offers the two paths as buttons instead of Finish (an acknowledge step). */
  choice?: boolean;
};

export const GUIDE_CHAPTER_TITLES: Record<GuideChapterId, string> = {
  look: "Explore",
  foothold: "A foothold",
  reach: "Your reach",
  manpower: "Manpower",
  charges: "House charges",
  manifest: "Manifests",
  afc: "AFC upgrade",
  build: "Build",
  diplomacy: "Diplomacy",
  turn: "Your turn",
  // The last chapter (owner decision 2026-11-28): the scout drone finds an Insurgent camp and the player takes it.
  // The two endings the player picks between (owner decision 2026-11-28): tutorial-guide-paths.ts.
  choice: "What next?",
  contest: "First battle",
  grow: "Grow your town"
};


const truceWaitingNote = (i: GuideInput): string =>
  i.marchingOnRival ? "Your army is on the march: a truce can wait." : "Explore to find a rival House: this starts when you meet one.";
const truceTitle = (i: GuideInput): string => {
  if (i.truceStage === "incoming") return "A rival offers a truce: tap Accept";
  if (i.truceStage === "offered") return "Truce offered: waiting for their answer";
  return "Tap a rival House, pick Truce 12h, then send it";
};

/** True while the guide is on a Manifest step: the Manifest screens mark RECOMMENDED_FIRST_MANIFEST_ID as the guide's pick. */
export const guideRecommendsManifest = (stepId: string): boolean => stepId === "manifest-open" || stepId === "manifest-commission";

/** True while the guide is on the AFC upgrade step: the AFC Upgrades panel marks RECOMMENDED_FIRST_AFC_UPGRADE_ID as the guide's pick. */
export const guideRecommendsAfcUpgrade = (stepId: string): boolean => stepId === "afc-upgrade";

/** The player commissioned a Manifest, but not the Industrial Tooling Module: the Manufactory steps no longer apply. */
const otherManifestChosen = (i: GuideInput): boolean => i.manifestCount > 0 && !i.manufactoryResearched;

export const GUIDE_STEPS: readonly GuideStepDef[] = [
  // The drag/zoom signals live only in this page (tutorial-guide-input-signals.ts). A player who has
  // already done later steps has looked around: playtest 2026-11-27 sat on "Drag the map" at 4/18.
  { id: "look-pan", chapter: "look", title: () => "Drag the map to look around", why: "Towns, food and rivals are out there in the dark.", isDone: (i) => i.panned, doneIfLaterStepDone: true },
  { id: "look-zoom", chapter: "look", title: () => "Zoom in and out (scroll or pinch)", why: "Zoom out to plan, zoom in to act.", isDone: (i) => i.zoomed, doneIfLaterStepDone: true },
  {
    id: "look-explore",
    chapter: "look",
    title: (i) => (i.exploreTarget() ? "Tap the marked unexplored ground, then Explore and Go" : "Tap unexplored ground, then Explore and Go"),
    why: "Your drone is free. It shows towns, food and rivals.",
    // A launch completes it (sticky), and so does having nothing left to explore near home.
    isDone: (i) => i.scout === "out" || (i.scout === "ready" && i.nothingToExplore()),
    isAvailable: (i) => i.scout !== "none",
    waitingNote: "Your drone launches from your AFC.",
    doneIfLaterStepDone: true,
    highlight: exploreHighlight
  },
  // No separate "tap a tile" or "find a town / food" steps: tapping is taught by
  // the foothold steps' own objective ("Tap the marked town and ..."), and each
  // foothold step already says what to do when nothing is in sight (Explore, or
  // build a Relay Beacon), which a bare "find" step could not.
  {
    id: "foothold-take-town",
    chapter: "foothold",
    title: townTitle,
    why: townWhy,
    isDone: (i) => i.checklist.townExpanded,
    highlight: targetHighlights("town")
  },
  {
    id: "foothold-take-food",
    chapter: "foothold",
    title: footholdFoodTitle,
    why: footholdFoodWhy,
    // Or a Farm Plot answers it, or nothing is left to ask for: food steps never loop (tutorial-guide-food-fallback.ts).
    isDone: footholdFoodDone,
    isAvailable: footholdFoodAvailable,
    waitingNote: "Build the Relay Beacon first: it brings food into reach.",
    highlight: (i) => guideFoodStepHighlights(i, "foothold-take-food"),
    lookFor: FOOD_ICONS
  },
  {
    id: "reach-beacon",
    chapter: "reach",
    title: (i) => (townBeforeBeacon(i) ? TOWN_STEP[townAction(i)].title : i.beaconSite() ? "Tap the marked tile and build a Relay Beacon" : "Build a Relay Beacon on garrisoned land at your edge"),
    why: (i) =>
      townBeforeBeacon(i)
        ? "Take this town first: once garrisoned, it widens your reach."
        : "Your reach is the land close to your towns and beacons. You can only Garrison inside it.",
    isDone: (i) => i.ownsRelayBeacon,
    doneIfLaterStepDone: true,
    highlight: (i) => {
      if (townBeforeBeacon(i)) return targetHighlights("town")(i);
      const site = i.beaconSite();
      return site ? [site] : [];
    }
  },
  {
    id: "manpower-open",
    chapter: "manpower",
    title: () => "Tap your manpower gauge",
    why: "It pays for claims, garrisons, builds and attacks. Refills every 4 hours.",
    // The first tap on the number explains it instead of opening the panel, and that is what this step asks for.
    isDone: (i) => i.openPanel === "manpower" || i.manpowerExplained === true,
    anchor: "manpower"
  },
  // The keep choice closes a day after the deal, so it comes early (tutorial-guide-charges-step.ts).
  GUIDE_CHARGES_STEP,
  {
    id: "manifest-open",
    chapter: "manifest",
    title: () => "Open Manifests",
    why: "Manifests unlock buildings. Only Relay Beacons work without one.",
    isDone: (i) => i.openPanel === "tech" || i.manifestCount > 0,
    anchor: "manifest"
  },
  {
    id: "manifest-commission",
    chapter: "manifest",
    title: () => "Commission the Industrial Tooling Module",
    why: "It unlocks the Manufactory, which earns coin from your town.",
    // Any Manifest completes it. Choosing another than the recommended one skips the Manufactory
    // steps (otherManifestChosen) rather than waiting for a module that was never commissioned.
    // A Waystation can grant the module itself (not counted in manifestCount): nothing left to commission then.
    isDone: (i) => i.manifestCount > 0 || i.manufactoryResearched || i.ownsBuiltStructure,
    // A Waystation's free Manifest raises the next price (10 -> 40 coin), so a new player may not
    // afford it yet: wait with the price instead of asking for what they can't pay.
    isAvailable: (i) => !i.manifestPrice || i.manifestPrice.coin >= i.manifestPrice.cost,
    waitingNote: (i) => `Save up ${i.manifestPrice?.cost ?? 0} coin for your next Manifest`,
    waitBlocksFinish: true,
    anchor: "manifest"
  },
  {
    id: "afc-upgrade",
    chapter: "afc",
    title: () => "Open AFC and install the Founding Concession",
    why: "First three towns: +50% coin, 2 fewer food slots each.",
    isDone: (i) => i.afcUpgradeInstalled,
    isAvailable: (i) => i.afcUpgradeReady,
    waitingNote: "Your Manifest is docking at your AFC: then an upgrade unlocks.",
    anchor: "afc"
  },
  {
    id: "build-food-slot",
    chapter: "build",
    title: foodSlotTitle,
    why: foodSlotWhy,
    // A free slot only counts once the Manufactory is reachable, so a spare slot a Relay Beacon
    // later uses up isn't ticked off early. Skipped when the player chose another Manifest.
    // Or nothing is left to ask for (no food in reach, no plot, its one drone flight spent): it ends rather than loops.
    isDone: (i) => (i.manufactoryResearched && i.foodSlotFree) || i.ownsBuiltStructure || otherManifestChosen(i) || foodSlotExhausted(i),
    isAvailable: (i) => i.manufactoryResearched,
    waitingNote: "Commission the Industrial Tooling Module to unlock the Manufactory.",
    highlight: (i) => guideFoodStepHighlights(i, "build-food-slot"),
    lookFor: FOOD_ICONS
  },
  {
    id: "build-first",
    chapter: "build",
    title: buildFirstTitle,
    why: buildFirstWhy,
    isDone: (i) => i.ownsBuiltStructure || otherManifestChosen(i),
    isAvailable: (i) => i.manufactoryResearched,
    waitingNote: "Commission the Industrial Tooling Module to unlock the Manufactory.",
    highlight: buildFirstHighlight
  },
  GUIDE_GUARD_STEP,
  {
    id: "diplomacy-truce",
    chapter: "diplomacy",
    title: () => "You've met a rival House: open Diplomacy",
    why: "A truce stops a neighbour attacking you while you grow.",
    // Opening the panel before meeting anyone doesn't count: there was no one to offer a truce to.
    isDone: (i) => i.rivalHouseMet && i.diplomacyUsed,
    isAvailable: (i) => i.rivalHouseMet && !i.marchingOnRival,
    waitingNote: truceWaitingNote,
    anchor: "diplomacy"
  },
  {
    // Walks the offer through to a truce in force. While the player is on this step an AI
    // accepts a truce for free (gateway ai-guide-truce-welcome.ts keys on this id).
    id: "diplomacy-truce-made",
    chapter: "diplomacy",
    title: truceTitle,
    why: (i) => (i.truceStage === "offered" ? "They answer in a moment." : "AI Houses take this first truce for free."),
    isDone: (i) => i.truceStage === "active",
    isAvailable: (i) => i.rivalHouseMet && !i.marchingOnRival,
    waitingNote: truceWaitingNote,
    anchor: (i) => (i.truceStage === "incoming" ? "truceAccept" : "truce")
  },
  {
    id: "diplomacy-alliance",
    chapter: "diplomacy",
    title: (i) => `Tap a rival House, then ${allianceTreatyLabel(i.allianceStanding)}`,
    // Owner, 2026-11-29: every bond is fealty with one liege; the sender picks Swear (be sworn) or Demand (be liege).
    why: "Swear fealty and they become your liege; demand it and you become theirs. Neither can attack the other.",
    isDone: (i) => i.rivalHouseMet && i.allianceSeen,
    isAvailable: (i) => i.rivalHouseMet,
    waitingNote: "Explore to find a rival House: this starts when you meet one.",
    anchor: "diplomacy"
  },
  {
    id: "turn-activity",
    chapter: "turn",
    title: (i) => (i.hudV2 ? "Open the Chronicle" : "Open the Activity dashboard"),
    why: "It reports what happened while you were away.",
    isDone: (i) => i.activityDashboardOpen,
    anchor: "activity"
  },
  // The player picks how the guide ends (tutorial-guide-paths.ts): First battle or Grow your town.
  GUIDE_CHOICE_STEP,
  // First battle (tutorial-guide-camp-steps.ts).
  ...GUIDE_CAMP_STEPS,
  {
    id: "turn-finish",
    chapter: "turn",
    title: () => turnFinishTitle(),
    why: (i) => turnFinishWhy(i.manpower),
    isDone: () => false,
    acknowledge: true,
    path: "battle"
  },
  // Grow your town (tutorial-guide-grow-steps.ts), ending on its own Finish.
  ...GUIDE_GROW_STEPS
];

export type GuideView =
  /** `newlyCompleted`: steps this evaluation found done (the last ones), for the caller to persist as on a step view. */
  | { kind: "done"; newlyCompleted: string[] }
  | {
      kind: "step";
      step: GuideStepDef;
      title: string;
      why: string;
      chapterTitle: string;
      chapterIndex: number;
      chapterCount: number;
      completedCount: number;
      totalCount: number;
      /** One line above the step's own, set by the controller (tutorial-guide.ts): a food step that just ended. */
      note?: string;
      /** Steps already finished that the caller should persist. */
      newlyCompleted: string[];
      highlightTiles: ReadonlyArray<{ x: number; y: number }>;
      anchor?: GuideAnchorId;
      lookFor?: ReadonlyArray<GuideLookForIcon>;
      /** True when every remaining step is waiting on something; the card shows the waiting note. */
      waiting: boolean;
      /** Chapters before this step that wait on something (a first contact, a docking Manifest): the guide comes back to them. */
      laterChapterTitles: string[];
      /**
       * On the choice card: the path to suggest first (Grow your town when no camp is in reach), and how many steps
       * each path adds to the total, shown on its button so the total's one change is announced.
       */
      choice?: { recommended: GuidePath; adds: Readonly<Record<GuidePath, number>> };
    };

const pathStepCount = (path: GuidePath): number => guideScopeSteps(GUIDE_STEPS, path).filter((s) => s.path === path).length;
const pathStepCounts = (): Readonly<Record<GuidePath, number>> => ({ battle: pathStepCount("battle"), grow: pathStepCount("grow") });

const CHAPTER_ORDER = Object.keys(GUIDE_CHAPTER_TITLES) as GuideChapterId[];

/**
 * The doneIfLaterStepDone steps that saved progress carries: one counts only
 * when the step right after it is saved (or carried), so the carry runs back
 * from saved progress in order. Steps also complete out of order (opening
 * Manifests ticks "Open Manifests" at once), and "any later step saved" let
 * that one panel tap tick the look-around steps and the Relay Beacon too: the
 * first-15 playtest (2026-11-28) opened Manifests first and the guide began
 * at 5/18.
 */
const carriedBySavedProgress = (completed: ReadonlySet<string>): ReadonlySet<string> => {
  const carried = new Set<string>();
  for (let index = GUIDE_STEPS.length - 2; index >= 0; index -= 1) {
    const step = GUIDE_STEPS[index]!;
    const next = GUIDE_STEPS[index + 1]!;
    if (step.doneIfLaterStepDone && (completed.has(next.id) || carried.has(next.id))) carried.add(step.id);
  }
  return carried;
};

/**
 * Picks the step to show: the first incomplete step that is available. When
 * every incomplete step is waiting (e.g. no contact yet for the muster flag),
 * shows the first waiting one with its note. Completion is sticky: a step in
 * `completed` (finished, skipped or acknowledged) stays done even if the
 * state that satisfied it changes later.
 */
export const evaluateGuide = (input: GuideInput, completed: ReadonlySet<string>): GuideView => {
  const carried = carriedBySavedProgress(completed);
  // Only the shared steps and the chosen path's steps count (a second run: only its path's): the other path's steps neither tick nor show.
  const path = activeGuidePath(completed);
  const scope = guideRunSteps(GUIDE_STEPS, completed);
  const newlyCompleted = scope.filter((s) => !completed.has(s.id) && !s.acknowledge && (s.isDone(input) || carried.has(s.id))).map((s) => s.id);
  const done = new Set([...completed, ...newlyCompleted, ...(path ? [GUIDE_CHOICE_STEP_ID] : [])]);
  const remaining = guideStepOrder(scope.filter((s) => !done.has(s.id)), input, path, done.has("foothold-take-town"));
  if (remaining.length === 0) return { kind: "done", newlyCompleted };
  // An acknowledge step (Finish) is only offered once every other step left is
  // waiting on something the player may never meet (no Planetary Defense or
  // rival House nearby), so the guide can always be finished.
  const isAvailable = (s: GuideStepDef): boolean => s.isAvailable?.(input) ?? true;
  const blocksFinish = (s: GuideStepDef): boolean => (typeof s.waitBlocksFinish === "function" ? s.waitBlocksFinish(input) : Boolean(s.waitBlocksFinish));
  const finishable = remaining.every((r) => isAvailable(r) || !blocksFinish(r));
  const choiceNow = remaining[0]!.choice === true && guideBattleReady(input);
  const available = choiceNow ? remaining[0] : remaining.find((s) => isAvailable(s) && (!s.acknowledge || (finishable && remaining.every((r) => r === s || !isAvailable(r)))));
  const step = available ?? remaining[0]!;
  const waiting = !available;
  const stepIndex = GUIDE_STEPS.indexOf(step);
  const anchor = waiting ? undefined : typeof step.anchor === "function" ? step.anchor(input) : step.anchor;
  const laterChapterTitles = [
    ...new Set(remaining.filter((s) => GUIDE_STEPS.indexOf(s) < stepIndex && !s.acknowledge).map((s) => GUIDE_CHAPTER_TITLES[s.chapter]))
  ];
  return {
    kind: "step",
    step,
    title: !waiting ? step.title(input) : typeof step.waitingNote === "function" ? step.waitingNote(input) : (step.waitingNote ?? step.title(input)),
    why: typeof step.why === "string" ? step.why : step.why(input),
    chapterTitle: GUIDE_CHAPTER_TITLES[step.chapter],
    chapterIndex: CHAPTER_ORDER.indexOf(step.chapter),
    chapterCount: CHAPTER_ORDER.length,
    completedCount: scope.length - remaining.length,
    totalCount: scope.length,
    newlyCompleted,
    waiting,
    laterChapterTitles,
    highlightTiles: waiting ? [] : (step.highlight?.(input) ?? []),
    ...(anchor ? { anchor } : {}),
    ...(step.lookFor && !waiting ? { lookFor: step.lookFor } : {}),
    ...(step.choice && !waiting ? { choice: { recommended: recommendedGuidePath(input), adds: pathStepCounts() } } : {})
  };
};
