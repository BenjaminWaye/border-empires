// @vitest-environment happy-dom
// Playtest 2026-11-28 (phone): on the right edge the guide's "?" (and card) sat on the
// Victory Race card, because the mirrored spot started at the same height as the left one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUIDE_SIDE_END_CLASS, GUIDE_SLIM_CLASS, guideCardCovers, guideCardDodge, guideCardOnEndSide, guideEndSideDrop, raisedGuideCardOnEndSide, resetGuidePlacementForTests, syncGuideCardPlacement } from "./tutorial-guide-placement.js";

const rect = (left: number, top: number, right: number, bottom: number): DOMRect =>
  ({ left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top }) as DOMRect;

describe("end side drops below the right-hand column (Victory Race)", () => {
  it("drops the end spot to just under the column, and not at all without one", () => {
    expect(guideEndSideDrop(100, { left: 200, top: 60, right: 370, bottom: 140 })).toBe(48);
    expect(guideEndSideDrop(100, { left: 200, top: 60, right: 370, bottom: 80 })).toBe(0);
    expect(guideEndSideDrop(100, undefined)).toBe(0);
  });

  it("judges the end spot at its dropped height, so the column it now clears doesn't count", () => {
    const card = { left: 10, top: 100, right: 260, bottom: 300 };
    const target = { left: 50, top: 150, right: 100, bottom: 200 };
    const column = { left: 280, top: 60, right: 370, bottom: 140 };
    expect(guideCardOnEndSide(card, false, 375, [target, column])).toBe(false);
    expect(guideCardOnEndSide(card, false, 375, [target, column], 48)).toBe(true);
  });

  // Fast playtest 2026-12-27: the card hid the drone marker, the grain and the town it pointed at.
  it("tells when the full card covers something on the side it goes to", () => {
    const card = { left: 10, top: 100, right: 280, bottom: 300 };
    const middle = { left: 160, top: 180, right: 216, bottom: 236 };
    expect(guideCardCovers(card, false, false, 375, [middle])).toBe(true);
    expect(guideCardCovers(card, false, true, 375, [middle])).toBe(true);
    expect(guideCardCovers(card, false, false, 375, [{ left: 300, top: 180, right: 356, bottom: 236 }])).toBe(false);
  });

  // Regression (fast playtest run 4, pt-oldphone and pt-grandparent): even slim, the card sat on the tile to tap.
  it("drops the card below the targets it still covers, unless the foot of the screen is in the way", () => {
    const card = { left: 10, top: 100, right: 230, bottom: 180 };
    const at = (y: number) => ({ left: 100, top: y, right: 156, bottom: y + 56 });
    expect(guideCardDodge(card, [at(300)], 667)).toBe(0);
    expect(guideCardDodge(card, [at(120)], 667)).toBe(84);
    expect(guideCardDodge(card, [at(120), at(200)], 667)).toBe(164);
    expect(guideCardDodge(card, [at(120), at(200), at(400)], 667)).toBe(164);
    expect(guideCardDodge(card, [at(120), at(200), at(300)], 560)).toBe(0);
  });

  it("shrinks the card on a phone while its target is under it on both sides, and grows it back", () => {
    document.body.className = "hud-v2-compact";
    document.body.innerHTML = `<div id="tutorial-guide-root"><section class="tg-card"></section></div>`;
    const root = document.getElementById("tutorial-guide-root")!;
    vi.stubGlobal("innerWidth", 375);
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(rect(10, 100, 280, 300));
    const sync = (y: number, nowMs: number): void => syncGuideCardPlacement([{ x: 0, y }], (_x, ty) => ({ x: 188, y: ty }), nowMs);
    resetGuidePlacementForTests();
    sync(200, 1_000);
    expect(root.classList.contains(GUIDE_SLIM_CLASS)).toBe(true);
    expect(root.style.getPropertyValue("translate")).toBe("0 136px");
    sync(450, 2_000);
    expect(root.classList.contains(GUIDE_SLIM_CLASS)).toBe(false);
    expect(root.style.getPropertyValue("translate")).toBe("");
    spy.mockRestore();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  describe("live, on the phone layout", () => {
    let root: HTMLElement;
    let column: HTMLElement;
    let rootHidden = false;
    const sync = (nowMs: number): void => {
      resetGuidePlacementForTests();
      syncGuideCardPlacement([], undefined, nowMs);
    };
    beforeEach(() => {
      rootHidden = false;
      resetGuidePlacementForTests();
      document.body.className = "hud-v2-compact scout-focus";
      root = document.createElement("div");
      root.id = "tutorial-guide-root";
      root.className = GUIDE_SIDE_END_CLASS;
      // During a drone flight the card is hidden by CSS and only the "?" launcher shows.
      root.innerHTML = `<div class="tg-card"></div><button class="tg-launcher">?</button>`;
      column = document.createElement("div");
      column.className = "hud-v2-right";
      document.body.append(root, column);
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        // Like the compact CSS: on the end side the root sits --tg-end-drop lower (margin-top); hidden, it has no box.
        if (this === root) {
          if (rootHidden) return rect(0, 0, 0, 0);
          const drop = root.classList.contains(GUIDE_SIDE_END_CLASS) ? parseFloat(root.style.getPropertyValue("--tg-end-drop")) || 0 : 0;
          return rect(325, 204 + drop, 365, 244 + drop);
        }
        if (this === column) return rect(213, 159, 369, 236);
        return rect(0, 0, 0, 0);
      });
    });
    afterEach(() => {
      vi.restoreAllMocks();
      document.body.innerHTML = "";
      document.body.className = "";
    });

    it("sets the drop that puts the folded ? under the Victory Race card", () => {
      syncGuideCardPlacement([], undefined, 0);
      expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(true);
      expect(root.style.getPropertyValue("--tg-end-drop")).toBe("40px");
    });

    it("keeps the same drop on later syncs once the root has moved down by it", () => {
      sync(0);
      sync(1000);
      sync(2000);
      expect(root.style.getPropertyValue("--tg-end-drop")).toBe("40px");
    });

    it("keeps the last drop while the guide is hidden, instead of growing it every sync", () => {
      sync(0);
      rootHidden = true; // e.g. a tracker line or a sheet is open
      sync(1000);
      sync(2000);
      expect(root.style.getPropertyValue("--tg-end-drop")).toBe("40px");
      rootHidden = false;
      sync(3000);
      expect(root.style.getPropertyValue("--tg-end-drop")).toBe("40px");
    });

    it("sets no drop outside the phone layout", () => {
      document.body.className = "";
      syncGuideCardPlacement([], undefined, 0);
      expect(root.style.getPropertyValue("--tg-end-drop")).toBe("");
    });
  });
});

// Playtest 2026-12-02 (desktop): on the deal screen the card was docked over the screen (tg-raised),
// where placement never ran, so it sat on the "Truce 12h" button its own step outlined.
describe("over a screen, the card keeps off the outlined control its step points at", () => {
  let root: HTMLElement;
  let outline: HTMLElement;
  let portrait = false;
  let outlineRect = rect(40, 70, 440, 120); // "Truce 12h" in the left-hand column
  let nowMs = 0;
  // Keeps whether the card was raised on the last sync, like the live per-frame calls.
  const sync = (): void => {
    nowMs += 1000;
    syncGuideCardPlacement([], undefined, nowMs);
  };
  beforeEach(() => {
    portrait = false;
    outlineRect = rect(40, 70, 440, 120);
    resetGuidePlacementForTests();
    document.body.className = "";
    root = document.createElement("div");
    root.id = "tutorial-guide-root";
    root.className = "tg-raised";
    root.innerHTML = `<div class="tg-card"></div>`;
    outline = document.createElement("div");
    outline.id = "tutorial-guide-anchor-outline";
    document.body.append(root, outline);
    const card = root.querySelector<HTMLElement>(".tg-card");
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(1200);
    vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({ matches: query.includes("portrait") && portrait }) as MediaQueryList);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === card) return root.classList.contains(GUIDE_SIDE_END_CLASS) ? rect(914, 60, 1184, 220) : rect(16, 60, 286, 220);
      if (this === outline) return outlineRect;
      return rect(0, 0, 0, 0);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    document.body.className = "";
  });

  it("moves to the other side when it covers the outline", () => {
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(true);
  });

  it("stays put when nothing is outlined", () => {
    outline.remove();
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(false);
  });

  it("stays in its full-width dock on a phone in portrait", () => {
    document.body.className = "hud-v2-compact";
    portrait = true;
    root.classList.add(GUIDE_SIDE_END_CLASS);
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(false);
  });

  it("does not carry the map's end side over a screen or panel (the desktop side panel is on the right)", () => {
    outline.remove();
    root.classList.add(GUIDE_SIDE_END_CLASS);
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(false);
  });

  it("goes back to the usual side when the outline moves under the end spot", () => {
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(true);
    outlineRect = rect(950, 150, 1100, 200); // e.g. Send, once Truce 12h is picked
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(false);
  });

  it("is back on the usual side when the screen closes", () => {
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(true);
    root.classList.remove("tg-raised");
    outline.remove();
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(false);
  });

  it("on the map, also moves off an outlined HUD button", () => {
    root.classList.remove("tg-raised");
    sync();
    expect(root.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(true);
  });

  it("raised: judges from the usual spot whichever side the card is on now", () => {
    const leftCard = { left: 16, top: 60, right: 286, bottom: 220 };
    const rightCard = { left: 914, top: 60, right: 1184, bottom: 220 };
    const leftOutline = { left: 40, top: 70, right: 440, bottom: 120 };
    expect(raisedGuideCardOnEndSide(leftCard, false, 1200, [leftOutline])).toBe(true);
    expect(raisedGuideCardOnEndSide(rightCard, true, 1200, [leftOutline])).toBe(true);
    expect(raisedGuideCardOnEndSide(rightCard, true, 1200, [])).toBe(false);
  });
});

// Regression (fast playtest run 6, four testers): the card lay over a Waystation's Activate, a march's result and more.
describe("map cards the guide keeps off", () => {
  afterEach(() => document.body.replaceChildren());
  it.each([
    ["a Waystation's Activate", '<div class="waystation-toast-layer"><div data-hit></div></div>'],
    ["the AFC upgrade bubble", '<div class="afc-upgrade-ready-layer"><button data-hit></button></div>'],
    ["a march's result", '<div class="action-marker"><span class="action-marker-label" data-hit></span></div>'],
    ["a relic's marker", '<div class="relic-plate-layer"><button data-hit></button></div>'],
    ["the House Charges note", '<div id="house-charges-bubble"><div class="hcb-speech" data-hit></div></div>']
  ])("%s", (_name, html) => {
    resetGuidePlacementForTests();
    document.body.innerHTML = `<div id="tutorial-guide-root"><div class="tg-card"></div></div>${html}`;
    const box = (left: number, top: number, right: number, bottom: number): DOMRect => new DOMRect(left, top, right - left, bottom - top);
    document.querySelector<HTMLElement>(".tg-card")!.getBoundingClientRect = () => box(16, 60, 286, 220);
    document.querySelector<HTMLElement>("[data-hit]")!.getBoundingClientRect = () => box(40, 100, 200, 160);
    syncGuideCardPlacement([], undefined, 1_000);
    expect(document.getElementById("tutorial-guide-root")?.classList.contains(GUIDE_SIDE_END_CLASS)).toBe(true);
  });
});
