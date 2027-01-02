// The guide's last chapter, "First battle" (owner decision 2026-11-28). The
// first-15-minutes playtest found minutes 8-15 dead: Explore spent, Coin at 0
// and no one to fight. So the guide ends by sending the scout drone to the
// nearest Insurgent camp (a free flight: the simulation's camp lead,
// apps/simulation scout-drone-camp-lead.ts) and walking the player through
// taking it: a muster flag, the odds, the attack, the win.
//
// It is one of the guide's two endings (tutorial-guide-paths.ts): the player
// picks it, or "Grow your town", on the choice card.
//
// The muster and attack steps keep the ids of the old Contest chapter they
// replace, so saved progress carries over. With no camp in sight they still
// teach against whatever borders the player (a rival House), as before.

import { raiseFlagLabel } from "../client-regiments/client-regiments-flag-note.js";
import { REGIMENT_SIZE } from "@border-empires/shared";
import type { GuideInput, GuideStepDef } from "./tutorial-guide-steps.js";

const NO_CAMP_NOTE = "Explore to find Insurgents or a rival House: this starts when you meet one.";
/** The camp stands but no flag of the player's could march there over land they know of (round 2, pt-oldphone). */
export const NO_LAND_ROUTE_NOTE = "No land route to the camp yet: expand toward it.";

/** The way there costs more than a full pool (GuideCamp.tooDear). */
export const CAMP_TOO_DEAR_NOTE = "The way to this camp costs more manpower than you can hold: expand toward it first.";

/** The camp stands and no flag can march to it, or not on the player's manpower: the march steps wait, saying why. */
const campCutOff = (i: GuideInput): boolean => i.camp.sighted && !i.camp.won && (!i.camp.landRoute || i.camp.tooDear === true);
const cutOffNote = (i: GuideInput): string => (i.camp.landRoute ? CAMP_TOO_DEAR_NOTE : NO_LAND_ROUTE_NOTE);
const marchNote = (i: GuideInput): string => (campCutOff(i) ? cutOffNote(i) : NO_CAMP_NOTE);

/** The chapter's camp is on the map and still standing. */
const campStands = (i: GuideInput): boolean => i.camp.sighted && !i.camp.won;
/**
 * Something to fight: a camp on the map, or an enemy tile touching the player's land. A House seen only across water or
 * neutral land is not: the guide had a flag raised on a coast and two regiments trained for 200 manpower, and the flag
 * then said "Nothing in reach yet" (six-player playtest 2026-12-31, pt-oldphone).
 */
const fightInReach = (i: GuideInput): boolean => i.musterUnlocked && !campCutOff(i) && (campStands(i) || i.attackTargetTiles().length > 0);
const fightNote = (i: GuideInput): string => (campCutOff(i) ? cutOffNote(i) : i.musterUnlocked ? "Expand until an enemy tile borders your land: this starts then." : NO_CAMP_NOTE);
const campTile = (i: GuideInput): ReadonlyArray<{ x: number; y: number }> => (i.camp.target ? [i.camp.target] : []);

const scoutTitle = (i: GuideInput): string =>
  i.scout === "out" ? "Your drone is out: the Insurgent camp is next" : "An Insurgent camp is near: tap the mark, then Go";

// The buttons' own words: "Raise a muster flag" and "March Attack" were on no button (six-player playtest 2026-12-29).
const musterTitle = (i: GuideInput): string => {
  if (!campStands(i)) return `Tap a marked border tile, then ${raiseFlagLabel()}`;
  return i.camp.bordersMine ? `Tap a marked tile by the camp, then ${raiseFlagLabel()}` : `Tap your marked land nearest the camp, then ${raiseFlagLabel()}`;
};

const attackTitle = (i: GuideInput): string => {
  if (!campStands(i)) return "Tap a marked enemy tile, then Launch Attack";
  return i.camp.bordersMine ? "Tap the camp, then Launch Attack" : "Tap the camp, then Attack";
};

/** The regiments this fight sends are still on their way to a flag. */
const awaitsRegiments = (i: GuideInput): boolean => i.regiments !== undefined && i.regiments.onFlags === 0;

const musterWhy = (i: GuideInput): string => {
  if (i.regiments) return "Your regiments gather at a flag and march out from it.";
  return campStands(i) ? "A flag gathers manpower near the fight. Its troops march out from it." : "A flag gathers manpower so you can attack.";
};

const attackWhy = (i: GuideInput): string => {
  if (i.regiments) return "Your flag sends its regiments, and calls more if it needs them.";
  return campStands(i) ? "Your flag's manpower pays. Its troops march to the camp and attack." : "Your flag's manpower pays for the attack. Win and the tile is yours.";
};

export const GUIDE_CAMP_STEPS: readonly GuideStepDef[] = [
  {
    id: "camp-scout",
    chapter: "contest",
    path: "battle",
    title: scoutTitle,
    why: "This flight is free. Insurgents are your first fight.",
    isDone: (i) => i.camp.sighted,
    isAvailable: (i) => i.camp.inFog && i.scout !== "none",
    waitingNote: NO_CAMP_NOTE,
    // Added after players had raised flags under the old Contest chapter: they are past it.
    doneIfLaterStepDone: true,
    // Not while the drone is out: tapping the ring then only said "Unexplored" (fast playtest run 8, pt-warlord).
    highlight: (i) => (i.camp.inFog && i.scout !== "out" ? campTile(i) : [])
  },
  {
    id: "contest-muster",
    chapter: "contest",
    path: "battle",
    title: musterTitle,
    why: musterWhy,
    isDone: (i) => i.ownsMusterFlag,
    isAvailable: fightInReach,
    waitingNote: fightNote,
    // A camp with no land route yet shows its line ("expand toward it") rather than skipping on to Finish.
    waitBlocksFinish: campCutOff,
    highlight: (i) => (campStands(i) ? i.camp.flagTiles : i.musterTargetTiles),
    // The Stage Muster button once a tile is picked, then the first-flag confirm sheet's button.
    anchor: "muster"
  },
  {
    // Six-player playtest 2026-12-29: with regiments on, the guide raised a flag and ordered an attack nobody was there to make.
    id: "camp-regiment",
    chapter: "contest",
    path: "battle",
    regimentsOnly: true,
    title: (i) => (i.regiments?.waiting ? "Tap your flag, then Call Regiment" : "Tap your flag, then Train Regiment"),
    why: `Only regiments attack. One takes ${REGIMENT_SIZE} manpower and a minute, then marches to your flag.`,
    isDone: (i) => (i.regiments !== undefined && i.regiments.onFlags + i.regiments.coming > 0) || i.attackLaunched || i.camp.won,
    isAvailable: (i) => i.ownsMusterFlag,
    waitingNote: "Raise a muster flag again: your regiments gather there.",
    // Players already past it when it was added.
    doneIfLaterStepDone: true,
    highlight: (i) => i.regiments?.flagTiles ?? [],
    anchor: "regiment"
  },
  {
    id: "camp-odds",
    chapter: "contest",
    path: "battle",
    title: () => "Tap the marked camp to see your odds",
    // Extra manpower only moves the odds on defended ground; the attack screen says when it can't (playtest 2026-11-28).
    why: (i) => (i.regiments ? "Hills lower your odds; more regiments raise them." : "Hills lower your odds."),
    isDone: (i) => i.camp.selected || i.camp.won || i.attackLaunched,
    isAvailable: campStands,
    waitingNote: NO_CAMP_NOTE,
    doneIfLaterStepDone: true,
    highlight: campTile
  },
  {
    // After the flag, the attack it pays for: raising a flag alone left players waiting for something to happen.
    id: "contest-attack",
    chapter: "contest",
    path: "battle",
    title: attackTitle,
    why: attackWhy,
    // A march to the camp is the attack ordered: without it this step kept asking for one already on its way (run 5, pt-oldphone).
    isDone: (i) => i.attackLaunched || i.camp.marching || i.camp.won,
    isAvailable: fightInReach,
    waitingNote: fightNote,
    highlight: (i) => (campStands(i) ? campTile(i) : i.attackTargetTiles()),
    anchor: "attack"
  },
  {
    id: "camp-win",
    chapter: "contest",
    path: "battle",
    title: (i) => {
      if ((i.attackLaunched || i.camp.marching) && awaitsRegiments(i)) return "Waiting for your regiments to reach the flag";
      if (i.attackLaunched) return "Your troops are fighting their way to the camp";
      return i.camp.marching ? "Your troops are marching to the camp" : "Attack the marked camp again";
    },
    why: "Take the camp tile and the rest of its land goes neutral.",
    isDone: (i) => i.camp.won,
    isAvailable: (i) => campStands(i) && !campCutOff(i),
    waitingNote: marchNote,
    highlight: campTile
  }
];
