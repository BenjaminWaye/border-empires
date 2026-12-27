// @vitest-environment happy-dom
// Playtest: a player took 20 days to find the House Charges, behind an unlabelled card button and then the profile.
import type { HouseChargeView } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { houseChargeGarrisonTip } from "../client-house-charges/client-house-charges-labels.js";
import { createInitialState } from "../client-state/client-state.js";
import { aheadChargesHtml } from "./client-hud-v2-chronicle-charges.js";
import { renderChronicle, resetChronicleBadgeSeenForTests } from "./client-hud-v2-chronicle-runtime.js";
import { screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { screenClick } from "./client-hud-v2-screens.js";

const charge = (over: Partial<HouseChargeView>): HouseChargeView => ({
  id: "c1", kind: "SURVEY", title: "Garrison of <Varn>", rarity: "COMMON", renown: 1, kept: true, held: false, size: 12, areaTiles: 40,
  searchCircle: { x: 1, y: 1, radius: 5 }, targets: [{ key: "island:1", name: "Varn", x: 1, y: 1 }], ...over
});
const payload = (charges: HouseChargeView[], choiceClosesAt = 0) => ({ type: "HOUSE_CHARGES" as const, dealtAt: 0, choiceClosesAt, charges });
const when = (): string => "Wed 21:29";

afterEach(() => {
  document.body.innerHTML = "";
  screen.id = null;
  screen.chronicleTab = "yours";
  window.localStorage.clear();
  resetChronicleBadgeSeenForTests();
});

describe("Your charges on the Ahead tab", () => {
  it("lists each kept charge after the decisions, and a tap opens the Charges screen", () => {
    document.body.innerHTML = `<aside id="v2c-drawer"></aside>`;
    const state = createInitialState();
    state.me = "me";
    state.houseCharges = payload([charge({}), charge({ id: "c2", title: "Set aside", kept: false })]);
    const setActivePanel = vi.fn();
    const deps = {
      state, setActivePanel, renderHud: vi.fn(), ownerColor: () => "#888", sendGameMessage: () => true, requestViewRefresh: vi.fn(),
      wrapX: (x: number) => x, wrapY: (y: number) => y, actionFlow: { hideTileActionMenu: vi.fn() }
    } as unknown as HudV2Deps;
    screen.id = "chronicle";
    screen.chronicleTab = "ahead";
    renderChronicle(deps);
    const drawer = document.getElementById("v2c-drawer")!;
    const text = drawer.textContent ?? "";
    expect(text).toContain("Garrison of <Varn>");
    expect(text).toContain("12 of 40 land tiles garrisoned");
    expect(text).not.toContain("Set aside");
    // Its own block: every decision comes before its heading, every charge after.
    const kinds = Array.from(drawer.querySelectorAll(".v2c-day, .v2c-agenda-row")).map((el) => (el.classList.contains("v2c-day") ? el.textContent : el.classList.contains("v2c-agenda-charge") ? "charge" : "decision"));
    expect(kinds[0]).toBe("WORTH DOING NOW");
    expect(kinds.indexOf("charge")).toBe(kinds.indexOf("YOUR CHARGES") + 1);
    expect(kinds.lastIndexOf("decision")).toBeLessThan(kinds.indexOf("YOUR CHARGES"));
    expect(screenClick(deps, drawer.querySelector(".v2c-agenda-charge .v2c-agenda-title")!)).toBe(true);
    expect(setActivePanel).toHaveBeenCalledWith("charges");
  });

  it("gives the goal and progress only, never a how-to", () => {
    const survey = charge({});
    expect(aheadChargesHtml(payload([survey]), 1)).not.toContain(houseChargeGarrisonTip(survey)!);
  });

  it("marks a completed charge as held", () => {
    const html = aheadChargesHtml(payload([charge({ held: true, size: 40 })]), 1);
    expect(html).toContain("Held · 40 of 40 land tiles garrisoned");
    expect(html).toContain("v2c-agenda-charge-held");
  });

  it("says when the choice is still open, with or without a pick", () => {
    const dealt = [charge({}), charge({ id: "c2", kept: true }), charge({ id: "c3", kept: false })];
    expect(aheadChargesHtml(payload(dealt, 100), 50, when)).toContain("Keep 2 of 3 · until Wed 21:29");
    expect(aheadChargesHtml(payload(dealt, 100), 150, when)).not.toContain("until");
    const none = aheadChargesHtml(payload(dealt.map((c) => ({ ...c, kept: false })), 100), 50, when);
    expect(none).toContain("None kept yet");
    expect(none).toContain("Keep 2 of 3 · until Wed 21:29");
  });

  it("shows nothing before charges are dealt or in a world with none", () => {
    expect(aheadChargesHtml(undefined, 1)).toBe("");
    expect(aheadChargesHtml(payload([]), 1)).toBe("");
  });
});
