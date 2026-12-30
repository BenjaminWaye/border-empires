// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseChargeView, HouseChargesPayload } from "@border-empires/shared";
import { resetHudExplainForTests } from "../client-hud-explain/client-hud-explain.js";
import { HOUSE_CHARGES_POINTER_MS, houseChargesUnhandled, resetHouseChargesBubbleForTests, syncHouseChargesBubble } from "./client-house-charges-bubble.js";

const charge = (id: string): HouseChargeView => ({
  id,
  kind: "SURVEY",
  title: `Survey ${id}`,
  rarity: "COMMON",
  renown: 1,
  kept: id !== "c",
  held: false,
  size: 0,
  searchCircle: { x: 5, y: 5, radius: 10 },
  targets: []
});
const deal: HouseChargesPayload = { type: "HOUSE_CHARGES", dealtAt: 1_000, choiceClosesAt: 90_000, charges: [charge("a"), charge("b"), charge("c")] };
const root = () => document.getElementById("house-charges-bubble");
const crestPointer = () => document.getElementById("house-charges-crest-pointer");
/** The HUD's crest; happy-dom lays nothing out, so its box is given (`top` decides above or below). */
const addCrest = (top = 700) => {
  const crest = document.createElement("button");
  crest.className = "hud-v2-crest";
  crest.getBoundingClientRect = () => ({ top, bottom: top + 50, left: 10, right: 60, width: 50, height: 50, x: 10, y: top, toJSON: () => ({}) }) as DOMRect;
  document.body.appendChild(crest);
};

// Owner 2026-11-18: the "House charges arrived" alert card should be a bobbing bubble of three sealed cards with
// a dismissable "your House has handed you sealed charges" note, staying until the charges are handled.
describe("sealed charges bubble", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.body.innerHTML = "";
    resetHouseChargesBubbleForTests();
  });

  it("shows three illustrated cards and the House's note while the choice is open", () => {
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 2_000, false, () => {});
    // Reuses the charge card and the shared map callout rather than restyling them (owner 2026-11-18).
    expect(root()?.querySelectorAll(".hcb-cards .hc-card.is-back.is-mini .sp-cog")).toHaveLength(3);
    expect(root()?.querySelector(".hcb-speech")?.classList.contains("sp-callout")).toBe(true);
    expect(root()?.textContent).toContain("Your House has handed you 3 sealed charges. Keep 2.");
  });

  // First-15 playtest round 2: the guide card, this note and a Waystation prompt stacked over the map, and the note
  // covered the guide's mark. The note waits while the guide card is open; the cards stay.
  it("holds the note back while the guide card is open, and brings it back after", () => {
    const guide = document.createElement("div");
    guide.id = "tutorial-guide-root";
    guide.innerHTML = `<section class="tg-card"></section>`;
    document.body.appendChild(guide);
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 2_000, false, () => {});
    expect(root()?.querySelector(".hcb-orb")).not.toBeNull();
    expect(root()?.querySelector(".hcb-speech")).toBeNull();
    guide.querySelector(".tg-card")?.setAttribute("hidden", "");
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 2_100, false, () => {});
    expect(root()?.querySelector(".hcb-speech")).not.toBeNull();
  });

  // The note's x counts as seen (playtest 2026-11-26), so the cards put themselves away and the crest note says
  // where the charges are (owner 2026-12-07).
  it("closing the note puts the cards away and points at the crest", () => {
    addCrest();
    const state = { houseCharges: deal, activePanel: null };
    syncHouseChargesBubble(state, 2_000, false, () => {});
    root()!.querySelector<HTMLButtonElement>("[data-hcb-action='dismiss-speech']")!.click();
    syncHouseChargesBubble(state, 3_000, false, () => {});
    expect(root()).toBeNull();
    expect(crestPointer()).not.toBeNull();
  });

  it("tapping the cards opens the Charges panel and the bubble does not come back; the cards put themselves away", () => {
    const open = vi.fn();
    resetHudExplainForTests();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 2_000, false, open);
    // The cards' first tap explains "sealed charges" in one line (first-15 playtest 2026-11-28); its Open opens them.
    root()!.querySelector<HTMLButtonElement>(".hcb-orb")!.click();
    expect(open).not.toHaveBeenCalled();
    expect(document.getElementById("hud-explain-callout")?.textContent).toContain("Sealed charges:");
    document.querySelector<HTMLButtonElement>("#hud-explain-callout .hud-explain-open")!.click();
    expect(open).toHaveBeenCalledOnce();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: "charges" }, 2_500, false, open);
    expect(root()).toBeNull();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 3_000, false, open);
    expect(root()).toBeNull();
  });

  // Owner 2026-11-19: a player tapped the note twice and it vanished both times, so he never saw his charges.
  // Only the cards opened the panel; a tap on the words did nothing, or was snapped onto the note's x.
  it("tapping the note itself opens the Charges panel, and its x stays apart from the words", () => {
    const open = vi.fn();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 2_000, false, open);
    const message = root()!.querySelector<HTMLButtonElement>(".hcb-speech [data-hcb-action='open']");
    expect(message?.textContent).toContain("Your House has handed you 3 sealed charges. Keep 2.");
    expect(message?.contains(root()!.querySelector(".hcb-speech-close"))).toBe(false);
    message!.click();
    expect(open).toHaveBeenCalledOnce();
    expect(houseChargesUnhandled(deal, 3_000)).toBe(false);
  });

  // A deal whose choice closed before it was ever opened keeps its cards on the map, with a held count, as the
  // way to them: nothing else has told the House about them.
  it("cards never opened stay docked with the held count, and tapping them opens the charges", () => {
    const open = vi.fn();
    const held = { ...deal, charges: [{ ...charge("a"), held: true }, charge("b"), charge("c")] };
    syncHouseChargesBubble({ houseCharges: held, activePanel: null }, 95_000, false, open);
    expect(root()?.querySelector(".hcb-badge")?.textContent).toBe("1/2 held");
    expect(root()?.querySelector(".hcb-orb")?.getAttribute("aria-label")).toBe("Your House charges: 1 of 2 held");
    root()!.querySelector<HTMLButtonElement>(".hcb-orb")!.click();
    expect(open).toHaveBeenCalledOnce();
  });

  // Owner 2026-12-07 (Android): the docked cards crowded the map and could not be hidden. Once opened they put
  // themselves away, and a note hovers over the crest, which leads to the charges again.
  it("once opened, the cards go and a note over the crest says the charges are there, then it goes too", () => {
    addCrest();
    const open = vi.fn();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: "charges" }, 2_000, false, open);
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 3_000, false, open);
    expect(root()).toBeNull();
    expect(crestPointer()?.textContent).toBe("You can find your charges again here");
    // Over the phone's bottom bar it sits above the crest, and never takes a tap.
    expect(crestPointer()?.classList.contains("is-above")).toBe(true);
    expect(crestPointer()?.style.bottom).toBe(`${window.innerHeight - 700 + 10}px`);
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 3_000 + HOUSE_CHARGES_POINTER_MS, false, open);
    expect(crestPointer()).toBeNull();
    expect(root()).toBeNull();
  });

  it("the crest note goes below a crest at the top, and waits for a screen to close", () => {
    addCrest(10);
    syncHouseChargesBubble({ houseCharges: deal, activePanel: "charges" }, 2_000, false, () => {});
    expect(crestPointer()).toBeNull();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 3_000, true, () => {});
    expect(crestPointer()).toBeNull();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 4_000, false, () => {});
    expect(crestPointer()?.classList.contains("is-below")).toBe(true);
    expect(crestPointer()?.style.top).toBe("70px");
  });

  // Review of #3213: the note could be spent with no crest to point at, or hover over the guide's card, which docks
  // above the tab bar on a phone.
  it("the crest note waits for a crest on screen and for the guide's card to close", () => {
    const open = vi.fn();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: "charges" }, 2_000, false, open);
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 3_000, false, open);
    expect(crestPointer()).toBeNull();
    const guide = document.createElement("div");
    guide.id = "tutorial-guide-root";
    guide.innerHTML = `<section class="tg-card"></section>`;
    document.body.appendChild(guide);
    addCrest();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 30_000, false, open);
    expect(crestPointer()).toBeNull();
    guide.querySelector(".tg-card")?.setAttribute("hidden", "");
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 60_000, false, open);
    expect(crestPointer()).not.toBeNull();
  });

  it("the crest note waits until the charges have been opened, even with nothing to choose", () => {
    addCrest();
    const open = vi.fn();
    const pair = { ...deal, charges: [charge("a"), charge("b")] };
    syncHouseChargesBubble({ houseCharges: pair, activePanel: null }, 2_000, false, open);
    expect(root()?.classList.contains("is-docked")).toBe(true);
    expect(crestPointer()).toBeNull();
    syncHouseChargesBubble({ houseCharges: pair, activePanel: "charges" }, 3_000, false, open);
    syncHouseChargesBubble({ houseCharges: pair, activePanel: null }, 4_000, false, open);
    expect(root()).toBeNull();
    expect(crestPointer()).not.toBeNull();
  });

  it("opening the Charges panel another way also handles the deal", () => {
    syncHouseChargesBubble({ houseCharges: deal, activePanel: "charges" }, 2_000, false, () => {});
    expect(houseChargesUnhandled(deal, 2_000)).toBe(false);
  });

  it("hides over screens and panels, and only docks after the choice closes or with nothing to choose", () => {
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 2_000, true, () => {});
    expect(root()).toBeNull();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: "economy" }, 2_000, false, () => {});
    expect(root()).toBeNull();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 90_000, false, () => {});
    expect(root()?.classList.contains("is-docked")).toBe(true);
    syncHouseChargesBubble({ houseCharges: { ...deal, charges: [charge("a"), charge("b")] }, activePanel: null }, 2_000, false, () => {});
    expect(root()?.classList.contains("is-docked")).toBe(true);
    syncHouseChargesBubble({ houseCharges: { ...deal, charges: [] }, activePanel: null }, 2_000, false, () => {});
    expect(root()).toBeNull();
    syncHouseChargesBubble({ houseCharges: null, activePanel: null }, 2_000, false, () => {});
    expect(root()).toBeNull();
    // Still unhandled: it comes back once the screen closes.
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 2_000, false, () => {});
    expect(root()).not.toBeNull();
  });

  // Review of #2871: with storage blocked the flags only lived in storage, so x never closed the note and the
  // bubble came back on the next frame after the cards opened the panel.
  it("still closes the note and stays handled when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const state = { houseCharges: deal, activePanel: null };
    syncHouseChargesBubble(state, 2_000, false, () => {});
    root()!.querySelector<HTMLButtonElement>("[data-hcb-action='dismiss-speech']")!.click();
    expect(root()).toBeNull();
    syncHouseChargesBubble(state, 3_000, false, () => {});
    expect(root()).toBeNull();
  });

  it("reads storage once per deal, not on every frame", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    for (let t = 2_000; t < 4_000; t += 250) syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, t, false, () => {});
    expect(getItem.mock.calls.length).toBeLessThanOrEqual(3);
  });

  // Owner 2026-11-19: after Show on map there had to be an easy way back to the cards.
  it("while a charge is shown on the map, the docked cards offer Back to cards and an x that clears it", () => {
    const open = vi.fn();
    const refresh = vi.fn();
    const state = { houseCharges: deal, activePanel: null as string | null, houseChargeFocusId: "a" as string | undefined };
    syncHouseChargesBubble({ ...state, activePanel: "charges" }, 2_000, false, open);
    syncHouseChargesBubble(state, 3_000, false, open, refresh);
    expect(root()?.querySelector(".hcb-focus")?.textContent).toContain("Showing: Survey a");
    // Off the charge the map has just centred on (fast playtest run 14, pt-oldphone).
    expect(root()?.classList.contains("is-below-map")).toBe(true);
    root()!.querySelector<HTMLButtonElement>(".hcb-focus .hcb-speech-open")!.click();
    expect(open).toHaveBeenCalledOnce();
    syncHouseChargesBubble(state, 3_250, false, open, refresh);
    root()!.querySelector<HTMLButtonElement>("[data-hcb-action='clear-focus']")!.click();
    expect(state.houseChargeFocusId).toBeUndefined();
    expect(refresh).toHaveBeenCalledOnce();
    // With nothing shown on the map, the opened cards put themselves away.
    expect(root()).toBeNull();
  });

  // Review of #2876: the focus note hid the first-dock note while still marking it seen, so it never showed.
  it("keeps the crest note for later while a charge is shown on the map", () => {
    addCrest();
    const open = vi.fn();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: "charges" }, 2_000, false, open);
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null, houseChargeFocusId: "a" }, 3_000, false, open);
    expect(root()?.querySelector(".hcb-focus")).not.toBeNull();
    expect(crestPointer()).toBeNull();
    syncHouseChargesBubble({ houseCharges: deal, activePanel: null }, 4_000, false, open);
    expect(root()).toBeNull();
    expect(crestPointer()).not.toBeNull();
  });
});
