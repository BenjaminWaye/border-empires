// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { HouseChargeView } from "@border-empires/shared";
import { houseChargesPanelHtml, renderHouseChargesPanel } from "./client-house-charges-panel.js";
import { HOUSE_CHARGES_DEAL_MS, houseChargePickAfterTap, houseChargesDealing, resetHouseChargesPickForTests, toggleHouseChargePick } from "./client-house-charges-pick.js";

const charge = (id: string, kept: boolean): HouseChargeView => ({
  id, kind: "SURVEY", title: `Survey ${id}`, rarity: "COMMON", renown: 2, kept, held: false, size: 0, searchCircle: { x: 5, y: 5, radius: 10 }, targets: []
});
const charges = [charge("a", true), charge("b", true), charge("c", false)];

// Owner 2026-11-19: picking charges should feel like picking between cards, not ticking boxes.
describe("House Charges keep choice", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetHouseChargesPickForTests();
  });

  it("deals one card per charge with a Keep button, kept cards marked", () => {
    const html = houseChargesPanelHtml({ activePanel: "charges", houseCharges: { type: "HOUSE_CHARGES", dealtAt: 1_000, choiceClosesAt: 10_000, charges }, houseChargesDraftKeep: undefined }, 5_000);
    document.body.innerHTML = html;
    const keeps = document.querySelectorAll<HTMLButtonElement>("[data-house-charge-pick]");
    expect(keeps).toHaveLength(3);
    expect(Array.from(keeps).map((keep) => keep.getAttribute("aria-pressed"))).toEqual(["true", "true", "false"]);
    expect(keeps[0]!.closest(".hcd-card")?.querySelector(".hc-name")?.textContent).toBe("Survey a");
    expect(keeps[2]!.textContent).toBe("Tap to keep");
  });

  // Review of #2875: auto-swapping "the oldest pick" dropped an arbitrary card of a default pair nobody had
  // picked. A tap only changes that card; a third kept card blocks saving and the hint says to set one aside.
  it("a tap keeps or sets aside only that card, and a third kept card blocks saving with a hint", () => {
    expect(toggleHouseChargePick(["a", "b"], "a")).toEqual(["b"]);
    expect(toggleHouseChargePick(["b"], "c")).toEqual(["b", "c"]);
    expect(toggleHouseChargePick(["a", "b"], "c")).toEqual(["a", "b", "c"]);
    const html = houseChargesPanelHtml({ activePanel: "charges", houseCharges: { type: "HOUSE_CHARGES", dealtAt: 1_000, choiceClosesAt: 10_000, charges }, houseChargesDraftKeep: ["a", "b", "c"] }, 5_000);
    expect(html).toContain("You have 3 cards kept. Tap one to set it aside: you can keep only 2.");
    expect(html).toMatch(/data-house-charges-save disabled/);
  });

  it("deals the cards once per deal, the first time the panel is shown", () => {
    expect(houseChargesDealing(1_000, 5_000)).toBe(true);
    expect(houseChargesDealing(1_000, 5_000 + HOUSE_CHARGES_DEAL_MS - 1)).toBe(true);
    expect(houseChargesDealing(1_000, 5_000 + HOUSE_CHARGES_DEAL_MS)).toBe(false);
    resetHouseChargesPickForTests();
    // Remembered across a reload.
    expect(houseChargesDealing(1_000, 9_000)).toBe(false);
    // A new deal turns over again.
    expect(houseChargesDealing(2_000, 9_000)).toBe(true);
  });

  it("the Charges panel deals the cards and shows Keep only while the choice is open, with no tick boxes", () => {
    const state = (choiceClosesAt: number) => ({ activePanel: "charges" as const, houseCharges: { type: "HOUSE_CHARGES" as const, dealtAt: 1_000, choiceClosesAt, charges }, houseChargesDraftKeep: undefined });
    const open = houseChargesPanelHtml(state(10_000), 5_000);
    expect(open).toContain("hcd-deck is-dealing");
    expect(open).not.toContain('type="checkbox"');
    expect(houseChargesPanelHtml(state(10_000), 5_000 + HOUSE_CHARGES_DEAL_MS)).not.toContain("is-dealing");
    const closed = houseChargesPanelHtml(state(2_000), 5_000);
    expect(closed).not.toContain("is-dealing");
    expect(closed).not.toContain("data-house-charge-pick");
  });

  // Found driving the real client: the browser writes the card art's <rect/> back as <rect></rect>, so comparing
  // with innerHTML rebuilt the panel every HUD frame, restarting the deal and dropping taps on the cards.
  it("the panel keeps its cards between renders, so a tap lands and the deal plays once", () => {
    const panelEl = document.createElement("div");
    const state = { activePanel: "charges" as const, houseCharges: { type: "HOUSE_CHARGES" as const, dealtAt: 1_000, choiceClosesAt: 10_000, charges }, houseChargesDraftKeep: undefined as string[] | undefined, camX: 0, camY: 0, camSubX: 0, camSubY: 0, zoom: 22, houseChargeFocusId: undefined };
    const deps = { root: document, panelEl, rerender: () => renderHouseChargesPanel(state, deps), requestViewRefresh: () => {}, sendGameMessage: () => true, wrapX: (x: number) => x, wrapY: (y: number) => y, now: () => 5_000, closePanel: () => {}, viewport: () => ({ width: 800, height: 600 }) };
    renderHouseChargesPanel(state, deps);
    const card = panelEl.querySelector<HTMLButtonElement>('[data-house-charge-pick="c"]');
    renderHouseChargesPanel(state, deps);
    expect(panelEl.querySelector('[data-house-charge-pick="c"]')).toBe(card);
    card!.click();
    // The untouched default pair steps aside: the tap starts the player's own pick (houseChargePickAfterTap).
    expect(state.houseChargesDraftKeep).toEqual(["c"]);
    // The card's face does the same (fast playtest run 12, pt-oldphone: its button was below the screen); Show on map keeps nothing.
    const face = panelEl.querySelector('[data-house-charge-pick="a"]')!.closest(".hcd-card")!;
    face.querySelector<HTMLElement>("[data-house-charge-jump]")!.click();
    expect(state.houseChargesDraftKeep).toEqual(["c"]);
    panelEl.querySelector('[data-house-charge-pick="a"]')!.closest(".hcd-card")!.querySelector<HTMLElement>(".hc-text")!.click();
    expect(state.houseChargesDraftKeep).toEqual(["c", "a"]);
  });

  // Review of #2878: opening the read-more changed the panel's HTML, so it was rewritten, dropping focus.
  it("the ? beside the title opens How charges work without rewriting the panel, and it stays open across a rewrite", () => {
    const panelEl = document.createElement("div");
    const state = { activePanel: "charges" as const, houseCharges: { type: "HOUSE_CHARGES" as const, dealtAt: 1_000, choiceClosesAt: 10_000, charges }, houseChargesDraftKeep: undefined as string[] | undefined, camX: 0, camY: 0, camSubX: 0, camSubY: 0, zoom: 22, houseChargeFocusId: undefined };
    const root = document.createElement("div");
    root.innerHTML = '<button id="panel-help" type="button">?</button>';
    const deps = { root, panelEl, rerender: () => renderHouseChargesPanel(state, deps), requestViewRefresh: () => {}, sendGameMessage: () => true, wrapX: (x: number) => x, wrapY: (y: number) => y, now: () => 5_000, closePanel: () => {}, viewport: () => ({ width: 800, height: 600 }) };
    renderHouseChargesPanel(state, deps);
    const more = panelEl.querySelector<HTMLElement>("[data-house-charges-more]")!;
    expect(more.hidden).toBe(true);
    const help = root.querySelector<HTMLButtonElement>("#panel-help")!;
    help.click();
    expect(more.hidden).toBe(false);
    expect(help.getAttribute("aria-expanded")).toBe("true");
    renderHouseChargesPanel(state, deps);
    expect(panelEl.querySelector("[data-house-charges-more]")).toBe(more);
    // A real change rewrites the panel; the help stays open.
    state.houseChargesDraftKeep = ["a"];
    renderHouseChargesPanel(state, deps);
    expect(panelEl.querySelector<HTMLElement>("[data-house-charges-more]")!.hidden).toBe(false);
    help.click();
    expect(panelEl.querySelector<HTMLElement>("[data-house-charges-more]")!.hidden).toBe(true);
    // A tap on the popup itself closes it too.
    help.click();
    panelEl.querySelector<HTMLElement>("[data-house-charges-more]")!.click();
    expect(panelEl.querySelector<HTMLElement>("[data-house-charges-more]")!.hidden).toBe(true);
    expect(help.getAttribute("aria-expanded")).toBe("false");
  });

  // Review of #2906: with no charges dealt there was no help, but the ? still showed and latched open.
  it("hides the ? until there are charges to explain, so a tap cannot latch the help open", () => {
    const panelEl = document.createElement("div");
    const root = document.createElement("div");
    root.innerHTML = '<button id="panel-help" type="button">?</button>';
    const help = root.querySelector<HTMLButtonElement>("#panel-help")!;
    const state = { activePanel: "charges" as const, houseCharges: undefined as undefined | { type: "HOUSE_CHARGES"; dealtAt: number; choiceClosesAt: number; charges: HouseChargeView[] }, houseChargesDraftKeep: undefined as string[] | undefined, camX: 0, camY: 0, camSubX: 0, camSubY: 0, zoom: 22, houseChargeFocusId: undefined };
    const deps = { root, panelEl, rerender: () => renderHouseChargesPanel(state, deps), requestViewRefresh: () => {}, sendGameMessage: () => true, wrapX: (x: number) => x, wrapY: (y: number) => y, now: () => 5_000, closePanel: () => {}, viewport: () => ({ width: 800, height: 600 }) };
    renderHouseChargesPanel(state, deps);
    expect(help.hidden).toBe(true);
    help.click();
    expect(help.getAttribute("aria-expanded")).not.toBe("true");
    state.houseCharges = { type: "HOUSE_CHARGES", dealtAt: 1_000, choiceClosesAt: 10_000, charges };
    renderHouseChargesPanel(state, deps);
    expect(help.hidden).toBe(false);
    expect(panelEl.querySelector<HTMLElement>("[data-house-charges-more]")!.hidden).toBe(true);
  });

  // Review of #2906: the help stayed open across closing the panel, so it reopened over the cards.
  it("closes the help when the panel closes, so reopening shows only the cards", () => {
    const panelEl = document.createElement("div");
    const root = document.createElement("div");
    root.innerHTML = '<button id="panel-help" type="button">?</button>';
    const help = root.querySelector<HTMLButtonElement>("#panel-help")!;
    const state = { activePanel: "charges" as "charges" | null, houseCharges: { type: "HOUSE_CHARGES" as const, dealtAt: 1_000, choiceClosesAt: 10_000, charges }, houseChargesDraftKeep: undefined as string[] | undefined, camX: 0, camY: 0, camSubX: 0, camSubY: 0, zoom: 22, houseChargeFocusId: undefined };
    const deps = { root, panelEl, rerender: () => renderHouseChargesPanel(state, deps), requestViewRefresh: () => {}, sendGameMessage: () => true, wrapX: (x: number) => x, wrapY: (y: number) => y, now: () => 5_000, closePanel: () => {}, viewport: () => ({ width: 800, height: 600 }) };
    renderHouseChargesPanel(state, deps);
    help.click();
    expect(panelEl.querySelector<HTMLElement>("[data-house-charges-more]")!.hidden).toBe(false);
    state.activePanel = null;
    renderHouseChargesPanel(state, deps);
    state.activePanel = "charges";
    renderHouseChargesPanel(state, deps);
    expect(panelEl.querySelector<HTMLElement>("[data-house-charges-more]")!.hidden).toBe(true);
    expect(help.getAttribute("aria-expanded")).toBe("false");
  });
});

// First-15 playtest round 3 (pt-warlord): the server keeps the first two dealt cards until the player chooses, so a
// tap on the third ticked three cards and "Keep these 2" stayed greyed until the player set one of the pair aside.
describe("houseChargePickAfterTap", () => {
  const dealt = [
    { id: "a", kept: true },
    { id: "b", kept: true },
    { id: "c", kept: false }
  ];

  it("starts the player's own pick from a set-aside card while the untouched default pair is kept", () => {
    expect(houseChargePickAfterTap(dealt, undefined, "c", 2)).toEqual(["c"]);
  });

  it("toggles as before once the player has a draft, or taps a kept card", () => {
    expect(houseChargePickAfterTap(dealt, ["c"], "a", 2)).toEqual(["c", "a"]);
    expect(houseChargePickAfterTap(dealt, undefined, "a", 2)).toEqual(["b"]);
  });

  it("toggles as before when the kept pair is the player's own saved pick", () => {
    const saved = [
      { id: "a", kept: true },
      { id: "b", kept: false },
      { id: "c", kept: true }
    ];
    expect(houseChargePickAfterTap(saved, undefined, "b", 2)).toEqual(["a", "c", "b"]);
  });
});
