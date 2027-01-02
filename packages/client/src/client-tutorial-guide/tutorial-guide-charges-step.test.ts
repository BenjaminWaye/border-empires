// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseChargeView, HouseChargesPayload } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import { resetHouseChargesBubbleForTests } from "../client-house-charges/client-house-charges-bubble.js";
import { resetClientForNewSeason } from "../client-season-rollover/client-season-rollover.js";
import { findGuideAnchorElement } from "./tutorial-guide-anchor.js";
import { CHARGES_STEP_ID, GUIDE_CHARGES_STEP, guideChargesStage, resetGuideChargesForTests, type GuideChargesStage } from "./tutorial-guide-charges-step.js";
import { buildGuideInput, resetGuideInputCacheForTests } from "./tutorial-guide-input.js";
import { evaluateGuide, GUIDE_STEPS } from "./tutorial-guide-steps.js";

const NOW = 2_000;
const charge = (id: string, kept: boolean): HouseChargeView => ({
  id, kind: "SURVEY", title: id, rarity: "COMMON", renown: 1, kept, held: false, size: 0, searchCircle: { x: 5, y: 5, radius: 10 }, targets: []
});
const deal = (kept: string[], ids = ["a", "b", "c"], choiceClosesAt = Date.now() + 86_400_000): HouseChargesPayload => ({
  type: "HOUSE_CHARGES", dealtAt: 1_000, choiceClosesAt, charges: ids.map((id) => charge(id, kept.includes(id)))
});
const stateWith = (houseCharges?: HouseChargesPayload) => {
  const state = createInitialState();
  state.me = "p1";
  state.houseCharges = houseCharges;
  return state;
};
const before = GUIDE_STEPS.slice(0, GUIDE_STEPS.findIndex((s) => s.id === CHARGES_STEP_ID)).map((s) => s.id);
const viewOf = (state: ReturnType<typeof stateWith>) => evaluateGuide(buildGuideInput(state), new Set(before));

describe("the guide's House charges step", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = "";
    resetHouseChargesBubbleForTests();
    resetGuideChargesForTests();
    resetGuideInputCacheForTests();
  });

  it("comes right after Manpower and asks to open the sealed cards", () => {
    expect(before.at(-1)).toBe("manpower-open");
    expect(viewOf(stateWith(deal(["a", "b"])))).toMatchObject({ kind: "step", step: { id: CHARGES_STEP_ID }, chapterTitle: "House charges", title: "Open your sealed House charges", anchor: "chargesCards" });
  });

  // Six-player playtest 2026-12-31, pt-oldphone: a drone report hid the cards, so the crest was ringed instead.
  it("rings nothing while the sealed cards are hidden, and never the crest", () => {
    document.body.innerHTML = '<button class="hud-v2-crest"></button>';
    const crest = document.querySelector(".hud-v2-crest")!;
    crest.getBoundingClientRect = () => ({ left: 10, top: 10, right: 50, bottom: 50, width: 40, height: 40 }) as DOMRect;
    expect(findGuideAnchorElement("charges")).toBe(crest);
    expect(findGuideAnchorElement("chargesCards")).toBeUndefined();
  });

  it("is passed over until the charges are dealt", () => {
    expect(viewOf(stateWith())).toMatchObject({ step: { id: "manifest-open" }, laterChapterTitles: ["House charges"] });
  });

  it("walks from the cards to Keep, and is done once the server keeps the new pair", () => {
    const state = stateWith(deal(["a", "b"]));
    const seen: GuideChargesStage[] = [guideChargesStage(state, NOW)];
    state.activePanel = "charges";
    seen.push(guideChargesStage(state, NOW));
    // Regression (local run at phone size): the outline fell back to the crest behind the open cards.
    expect(viewOf(state)).not.toHaveProperty("anchor");
    state.houseChargesDraftKeep = ["c"];
    seen.push(guideChargesStage(state, NOW));
    state.houseChargesDraftKeep = ["c", "a"];
    seen.push(guideChargesStage(state, NOW));
    expect(viewOf(state)).toMatchObject({ title: "Press Keep these 2", anchor: "chargesSave" });
    state.houseCharges = deal(["a", "c"]);
    state.houseChargesDraftKeep = undefined;
    seen.push(guideChargesStage(state, NOW));
    expect(seen).toEqual(["sealed", "choosing", "picking", "save", "settled"]);
  });

  it("takes closing the cards as keeping the pair already marked, but not with an unsaved pick or a charge on the map", () => {
    const state = stateWith(deal(["a", "b"]));
    state.activePanel = "charges";
    guideChargesStage(state, NOW);
    state.activePanel = null;
    state.houseChargeFocusId = "a";
    expect(guideChargesStage(state, NOW)).toBe("away");
    state.houseChargeFocusId = undefined;
    state.houseChargesDraftKeep = ["c"];
    expect(guideChargesStage(state, NOW)).toBe("away");
    state.houseChargesDraftKeep = ["b", "a"];
    expect(guideChargesStage(state, NOW)).toBe("settled");
  });

  // Regression (PR review): the charge stayed on the map after the cards were opened again, so every close said "Go back".
  it("takes closing the cards again after Show on map as keeping the pair", () => {
    const state = stateWith(deal(["a", "b"]));
    state.activePanel = "charges";
    guideChargesStage(state, NOW);
    state.houseChargeFocusId = "a";
    state.activePanel = null;
    expect(guideChargesStage(state, NOW)).toBe("away");
    state.activePanel = "charges";
    expect(guideChargesStage(state, NOW)).toBe("choosing");
    state.activePanel = null;
    expect(guideChargesStage(state, NOW)).toBe("settled");
  });

  // Regression (PR review): it said closing keeps the marked cards while a half-made pick would be left unsaved.
  it("only offers closing while nothing is changed", () => {
    const state = stateWith(deal(["a", "b"]));
    state.activePanel = "charges";
    expect(viewOf(state)).toMatchObject({ title: "Pick 2 cards to keep, or close to keep the ones marked Kept" });
    state.houseChargesDraftKeep = ["c"];
    expect(viewOf(state)).toMatchObject({ title: "Pick 2 cards to keep" });
    expect(viewOf(state)).not.toHaveProperty("anchor");
  });

  it("has nothing to ask with two charges or fewer, or once the day is over", () => {
    expect(guideChargesStage(stateWith(deal(["a", "b"], ["a", "b"])), NOW)).toBe("settled");
    expect(guideChargesStage(stateWith(deal([], [])), NOW)).toBe("settled");
    expect(guideChargesStage(stateWith(deal(["a", "b"], undefined, NOW)), NOW)).toBe("settled");
  });

  it("isn't ticked in a new season by last season's closed deal", () => {
    const state = stateWith(deal(["a", "c"], undefined, NOW));
    resetClientForNewSeason(state);
    expect(guideChargesStage(state, NOW)).toBe("undealt");
  });

  it("points at the cards, or at the crest once they have been put away", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 10, top: 10, right: 60, bottom: 60, width: 50, height: 50 } as DOMRect);
    document.body.innerHTML = '<button class="hud-v2-crest"></button><div id="house-charges-bubble"><button class="hcb-orb"></button></div>';
    expect(findGuideAnchorElement("charges")?.className).toBe("hcb-orb");
    document.getElementById("house-charges-bubble")!.remove();
    expect(findGuideAnchorElement("charges")?.className).toBe("hud-v2-crest");
    vi.restoreAllMocks();
  });

  it("keeps its title short enough for two lines on a phone", () => {
    for (const chargesStage of ["sealed", "choosing", "picking", "save", "away"] as const) {
      expect(GUIDE_CHARGES_STEP.title({ ...buildGuideInput(stateWith()), chargesStage }).length).toBeLessThanOrEqual(64);
    }
  });
});
