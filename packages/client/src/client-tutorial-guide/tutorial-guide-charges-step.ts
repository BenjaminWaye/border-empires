// The guide's "House charges" chapter: open the sealed cards and choose which
// to keep, while the choice is open (a day after the deal). It follows the
// Manpower chapter, so it comes up in the first session, well inside that day.
//
// Done when the server keeps a pair the player chose, or when the player has
// looked at the cards and closed them with nothing unsaved: the server keeps a
// default pair from the start, and the panel offers no button to confirm it,
// so closing is how a player accepts it. Show on map also closes the panel, so
// that close doesn't count; opening the cards again and closing them does.
//
// No doneIfLaterStepDone: the step is passed over until the deal, so a later
// step is often done first and would tick it unseen. A player already past this
// chapter is therefore asked too, while their own choice is still open.

import { HOUSE_CHARGES_KEPT } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { houseChargesKeepChosen } from "../client-house-charges/client-house-charges-bubble.js";
import type { GuideInput } from "./tutorial-guide-input-types.js";
import type { GuideStepDef } from "./tutorial-guide-steps.js";

export const CHARGES_STEP_ID = "charges-pick";

/**
 * - `undealt`: no charges yet (they arrive soon after the AFC lands).
 * - `sealed`: the cards haven't been opened.
 * - `choosing`: the cards are open and nothing is changed.
 * - `picking`: the cards are open and a new pair is only partly ticked, so closing would leave it unsaved.
 * - `save`: the cards are open and a new pair is ticked, not yet kept.
 * - `away`: opened, then left with a charge on the map or an unsaved pick.
 * - `settled`: kept, or nothing to choose (too few charges, or the day is over).
 */
export type GuideChargesStage = "undealt" | "sealed" | "choosing" | "picking" | "save" | "away" | "settled";

export type GuideChargesState = Pick<ClientState, "me" | "activePanel" | "houseCharges" | "houseChargesDraftKeep" | "houseChargeFocusId">;

/** The deal whose cards were opened on this page. */
let openedDeal = "";
/** The charge on the map when the cards were last seen open: a different one after they close means Show on map closed them. */
let focusWhileOpen: string | undefined;

export const guideChargesStage = (state: GuideChargesState, nowMs: number): GuideChargesStage => {
  const payload = state.houseCharges;
  if (!payload) return "undealt";
  if (payload.charges.length <= HOUSE_CHARGES_KEPT || nowMs >= payload.choiceClosesAt || houseChargesKeepChosen(payload)) return "settled";
  const deal = `${state.me}:${payload.dealtAt}`;
  const kept = new Set(payload.charges.filter((charge) => charge.kept).map((charge) => charge.id));
  const draft = state.houseChargesDraftKeep;
  const unsaved = draft !== undefined && (draft.length !== kept.size || draft.some((id) => !kept.has(id)));
  if (state.activePanel === "charges") {
    openedDeal = deal;
    focusWhileOpen = state.houseChargeFocusId;
    if (!unsaved) return "choosing";
    return draft.length === HOUSE_CHARGES_KEPT ? "save" : "picking";
  }
  if (openedDeal !== deal) return "sealed";
  const shownOnMap = state.houseChargeFocusId !== undefined && state.houseChargeFocusId !== focusWhileOpen;
  return unsaved || shownOnMap ? "away" : "settled";
};

const TITLES: Record<GuideChargesStage, string> = {
  undealt: "Open your sealed House charges",
  sealed: "Open your sealed House charges",
  choosing: `Pick ${HOUSE_CHARGES_KEPT} cards to keep, or close to keep the ones marked Kept`,
  picking: `Pick ${HOUSE_CHARGES_KEPT} cards to keep`,
  save: `Press Keep these ${HOUSE_CHARGES_KEPT}`,
  away: "Go back to your House charges",
  settled: "Open your sealed House charges"
};

const stageOf = (input: GuideInput): GuideChargesStage => input.chargesStage ?? "settled";

export const GUIDE_CHARGES_STEP: GuideStepDef = {
  id: CHARGES_STEP_ID,
  chapter: "charges",
  title: (i) => TITLES[stageOf(i)],
  why: "Secret goals only you can see. Hold them when the season ends to earn Domain score.",
  isDone: (i) => stageOf(i) === "settled",
  isAvailable: (i) => stageOf(i) !== "undealt",
  waitingNote: "Your House's sealed charges arrive once your AFC has landed.",
  anchor: (i) => {
    const stage = stageOf(i);
    // With the cards open any of them may be picked, and the way in to them is behind the panel.
    if (stage === "choosing" || stage === "picking") return undefined;
    if (stage === "save") return "chargesSave";
    // The crest was ringed while a drone report hid the cards, and led to a profile page (playtest 2026-12-31, pt-oldphone).
    return i.chargesCardsOut ? "chargesCards" : "charges";
  }
};

/** Test-only: forgets that the cards were opened (as a reload does). */
export const resetGuideChargesForTests = (): void => {
  openedDeal = "";
  focusWhileOpen = undefined;
};
