// The guide's two endings (owner decision 2026-11-28, after the newcomer
// persona playtest: fighting should be optional and the ending calm). After
// the Diplomacy and Chronicle steps one card asks the player to pick a path:
//
// - "First battle" (tutorial-guide-camp-steps.ts): the drone flight to an
//   Insurgent camp, then muster, odds, attack and win. Ends on "turn-finish".
// - "Grow your town" (tutorial-guide-grow-steps.ts): Expand To, Garrison,
//   a Farm Plot and the town's growth toward City. Ends on "grow-finish".
//
// Finishing either path finishes the guide. The pick is saved as a marker id
// in the guide's completed steps (guideSteps on the server), so it needs no
// new storage. Saved progress from before the choice existed keeps its step
// ids: a player who already started First battle (any of its steps saved, or
// its Finish) continues it without being asked. The other path can be started
// afterwards from the Guide complete card or Settings › Hints.

import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import type { GuideInput, GuideStepDef } from "./tutorial-guide-steps.js";
import { GUIDE_CAMP_STEPS } from "./tutorial-guide-camp-steps.js";

export type GuidePath = "battle" | "grow";

export const GUIDE_PATHS: readonly GuidePath[] = ["battle", "grow"];

/** The choice card's step id. */
export const GUIDE_CHOICE_STEP_ID = "turn-path";

/** The Diplomacy chapter's last step (tutorial-guide-steps.ts). */
const FEALTY_STEP_ID = "diplomacy-alliance";

/** Saved with the completed steps when the player picks a path. */
export const GUIDE_PATH_MARKER: Readonly<Record<GuidePath, string>> = { battle: "path-battle", grow: "path-grow" };

/** Each path's Finish step: "turn-finish" keeps the id the guide's only Finish had before the choice. */
export const GUIDE_PATH_FINISH: Readonly<Record<GuidePath, string>> = { battle: "turn-finish", grow: "grow-finish" };

export const GUIDE_PATH_TITLE: Readonly<Record<GuidePath, string>> = { battle: "First battle", grow: "Grow your town" };

/** Saved progress that means First battle was already under way before the choice existed. */
const BATTLE_STARTED_IDS: readonly string[] = [...GUIDE_CAMP_STEPS.map((step) => step.id), GUIDE_PATH_FINISH.battle];

const pathChosen = (path: GuidePath, completed: ReadonlySet<string>): boolean =>
  completed.has(GUIDE_PATH_MARKER[path]) || (path === "battle" && BATTLE_STARTED_IDS.some((id) => completed.has(id)));

export const chosenGuidePaths = (completed: ReadonlySet<string>): GuidePath[] => GUIDE_PATHS.filter((path) => pathChosen(path, completed));

/**
 * The path the guide is on: the first chosen path not yet finished, else the
 * last one chosen (both finished: the guide is done once nothing else waits).
 * Undefined before the player picks one.
 */
export const activeGuidePath = (completed: ReadonlySet<string>): GuidePath | undefined => {
  const chosen = chosenGuidePaths(completed);
  return chosen.find((path) => !completed.has(GUIDE_PATH_FINISH[path])) ?? chosen.at(-1);
};

/** The active path's Finish was pressed. */
export const guidePathFinished = (completed: ReadonlySet<string>): boolean => {
  const path = activeGuidePath(completed);
  return path !== undefined && completed.has(GUIDE_PATH_FINISH[path]);
};

/** The steps that count: the shared ones, the choice card, and the active path's steps; the regiment step only with regiments on. */
export const guideScopeSteps = (steps: readonly GuideStepDef[], path: GuidePath | undefined): GuideStepDef[] =>
  steps.filter((step) => (!step.path || step.path === path) && (!step.regimentsOnly || flagsFillFromRegimentsOnly()));

/**
 * The other path started after one was finished (Guide complete card or Settings): its own run.
 * First-15 playtest round 3: trying First battle after finishing Grow your town turned "Guide complete 22/22"
 * into 18/23 and sent the player back to a shared step. The finished run stays finished.
 */
export const guideRunIsSecond = (completed: ReadonlySet<string>): boolean => {
  const path = activeGuidePath(completed);
  return path !== undefined && GUIDE_PATHS.some((other) => other !== path && pathChosen(other, completed) && completed.has(GUIDE_PATH_FINISH[other]));
};

/**
 * The steps the card counts: the shared ones, the choice card and the active path's steps, or on a second run
 * only that path's steps. The total grows once, when a path is picked (the choice buttons show by how much).
 */
export const guideRunSteps = (steps: readonly GuideStepDef[], completed: ReadonlySet<string>): GuideStepDef[] => {
  const path = activeGuidePath(completed);
  return guideRunIsSecond(completed) ? guideScopeSteps(steps, path).filter((step) => step.path === path) : guideScopeSteps(steps, path);
};

/** After a path is finished, the path not yet tried: offered on the Guide complete card and in Settings. */
export const otherGuidePathOffer = (completed: ReadonlySet<string>): GuidePath | undefined => {
  if (!guidePathFinished(completed)) return undefined;
  return GUIDE_PATHS.find((path) => !pathChosen(path, completed));
};

/**
 * True when First battle has a camp to go for: the server's camp lead still in
 * fog with a drone to fly there, or a camp on the map a flag can march to.
 */
export const guideCampReachable = (input: Pick<GuideInput, "camp" | "scout">): boolean => {
  const { camp } = input;
  if (!camp.target || camp.won) return false;
  if (camp.inFog) return input.scout !== "none";
  return camp.sighted && camp.landRoute;
};

/**
 * A regiment is ready and a camp is in reach: the choice card comes now, not after every shared step. Six-player
 * playtest 2026-12-31: pt-oldphone trained three regiments with a camp 9 steps away and ended the session without
 * hearing of it, First battle being the guide's last chapter. Not once they have fought: it stayed up through a whole war
 * (round 21, pt-warlord and pt-predator).
 */
export const guideBattleReady = (input: Pick<GuideInput, "camp" | "scout" | "regiments">): boolean => {
  const { regiments } = input;
  return regiments !== undefined && !regiments.fought && (regiments.waiting || regiments.onFlags + regiments.coming > 0) && input.camp.tooDear !== true && guideCampReachable(input);
};

/**
 * The steps in the order they are asked for. With regiments on, a First battle under way comes before the shared
 * steps still left, which follow it; its Finish stays last. On Grow your town only the fealty step waits, until the
 * town's own steps are done: the pick led straight to "Swear fealty" (six-player playtest 2026-12-31, pt-oldphone and
 * pt-grandparent).
 */
export const guideStepOrder = (steps: readonly GuideStepDef[], input: GuideInput, path: GuidePath | undefined, townTaken: boolean): GuideStepDef[] => {
  const first = (step: GuideStepDef): boolean => {
    if (path === undefined) return step.id === GUIDE_CHOICE_STEP_ID && townTaken && guideBattleReady(input);
    return path === "battle" && input.regiments !== undefined && step.path === "battle" && !step.acknowledge;
  };
  if (path === "grow") {
    const fealty = steps.filter((step) => step.id === FEALTY_STEP_ID);
    const others = steps.filter((step) => step.id !== FEALTY_STEP_ID);
    return [...others.filter((step) => step.id !== GUIDE_PATH_FINISH.grow), ...fealty, ...others.filter((step) => step.id === GUIDE_PATH_FINISH.grow)];
  }
  return [...steps.filter(first), ...steps.filter((step) => !first(step))];
};

/** The path the choice card suggests: Grow your town when no camp is in reach. */
export const recommendedGuidePath = (input: Pick<GuideInput, "camp" | "scout">): GuidePath => (guideCampReachable(input) ? "battle" : "grow");
