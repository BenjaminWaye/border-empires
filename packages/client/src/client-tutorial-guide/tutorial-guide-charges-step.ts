// The guide's "House charges" chapter: open the sealed cards and choose which
// to keep, while the choice is open (a day after the deal). It follows the
// Manpower chapter, so it comes up in the first session, well inside that day.
//
// Done when the server keeps a pair the player chose, or when the player has
// looked at the cards and closed them with nothing unsaved: the server keeps a
// default pair from the start, and the panel offers no button to confirm it,
// so closing is how a player accepts it. Show on map also closes the panel, so
// a charge still shown on the map doesn't count as closed.

import { HOUSE_CHARGES_KEPT } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { houseChargesKeepChosen } from "../client-house-charges/client-house-charges-bubble.js";
import type { GuideInput } from "./tutorial-guide-input-types.js";
import type { GuideStepDef } from "./tutorial-guide-steps.js";

export const CHARGES_STEP_ID = "charges-pick";

/**
 * - `undealt`: no charges yet (they arrive soon after the AFC lands).
 * - `sealed`: the cards haven't been opened.
 * - `choosing`: the cards are open.
 * - `save`: the cards are open and a new pair is ticked, not yet kept.
 * - `away`: opened, then left with a charge on the map or an unsaved pick.
 * - `settled`: kept, or nothing to choose (too few charges, or the day is over).
 */
export type GuideChargesStage = "undealt" | "sealed" | "choosing" | "save" | "away" | "settled";

export type GuideChargesState = Pick<ClientState, "me" | "activePanel" | "houseCharges" | "houseChargesDraftKeep" | "houseChargeFocusId">;

/** The deal whose cards were opened on this page. */
let openedDeal = "";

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
    return unsaved && draft.length === HOUSE_CHARGES_KEPT ? "save" : "choosing";
  }
  if (openedDeal !== deal) return "sealed";
  return unsaved || state.houseChargeFocusId !== undefined ? "away" : "settled";
};

const TITLES: Record<GuideChargesStage, string> = {
  undealt: "Open your sealed House charges",
  sealed: "Open your sealed House charges",
  choosing: `Pick ${HOUSE_CHARGES_KEPT} cards to keep, or close to keep the ones marked Kept`,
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
    if (stage === "choosing") return undefined;
    return stage === "save" ? "chargesSave" : "charges";
  }
};

/** Test-only: forgets that the cards were opened (as a reload does). */
export const resetGuideChargesForTests = (): void => {
  openedDeal = "";
};
