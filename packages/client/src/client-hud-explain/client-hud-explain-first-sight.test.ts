// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUD_EXPLAIN_LINES, hudExplainAttr, hudExplainSeen, interceptHudExplainTap, resetHudExplainForTests } from "./client-hud-explain.js";
import { FIRST_SIGHT_GAP_MS, FIRST_SIGHT_MS, resetFirstSightExplainForTests, tickFirstSightExplain } from "./client-hud-explain-first-sight.js";
import { firstSightAttr } from "./client-hud-explain-terms.js";
import { NOTICE_QUIET_MS, noteNoticeGatePress, resetNoticeGateForTests } from "../client-notice-gate/client-notice-gate.js";

// Owner decision after first-15 round 4: newcomers never tapped HUD words, so the line now shows by itself the
// first time the word is on screen, one at a time, behind the notice gate and clear of the guide's marks.

const BOX = { left: 100, top: 100, right: 180, bottom: 120, width: 80, height: 20, x: 100, y: 100 };
let now = 1_000_000;

const layOut = (box: typeof BOX = BOX): void => {
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue({ length: 1 } as unknown as DOMRectList);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ ...box, toJSON: () => box } as DOMRect);
};
const callout = (): HTMLElement | null => document.getElementById("hud-explain-callout");
const tick = (over: Partial<Parameters<typeof tickFirstSightExplain>[0]> = {}) =>
  tickFirstSightExplain({ doc: document, nowMs: now, eligible: true, deferred: false, ...over });
const advance = (ms: number): void => {
  now += ms;
  vi.advanceTimersByTime(ms);
};

beforeEach(() => {
  vi.useFakeTimers();
  resetHudExplainForTests();
  resetFirstSightExplainForTests();
  resetNoticeGateForTests();
  // happy-dom has no hit testing: nothing covers a word unless a test says so.
  document.elementFromPoint = () => null;
  layOut();
});
afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("explain on first sight", () => {
  it("shows a HUD word's line by itself the first time it is on screen, once", () => {
    document.body.innerHTML = `<button type="button"${hudExplainAttr("integrity")}>Integrity 100%</button>`;
    expect(tick()).toBe("integrity");
    expect(callout()?.textContent).toBe(HUD_EXPLAIN_LINES.integrity);
    // No Open button: nothing was tapped.
    expect(callout()?.querySelector(".hud-explain-open")).toBeNull();
    expect(hudExplainSeen("integrity")).toBe(true);
    advance(FIRST_SIGHT_MS + 1);
    expect(callout()).toBeNull();
    advance(FIRST_SIGHT_GAP_MS + 500);
    expect(tick()).toBeUndefined();
    expect(callout()).toBeNull();
  });

  it("shows one at a time and queues the next until a gap after the first closes", () => {
    document.body.innerHTML = `<span${hudExplainAttr("dev")}>Dev 0/3</span><span${hudExplainAttr("afc")}>AFC</span>`;
    expect(tick()).toBe("dev");
    advance(1_000);
    expect(tick()).toBeUndefined();
    expect(callout()?.textContent).toBe(HUD_EXPLAIN_LINES.dev);
    advance(FIRST_SIGHT_MS);
    expect(tick()).toBeUndefined(); // closed: the gap starts now
    advance(FIRST_SIGHT_GAP_MS - 100);
    expect(tick()).toBeUndefined();
    advance(200);
    expect(tick()).toBe("afc");
  });

  // Fast playtest 2026-12-27: tips sat on the drone's Go button and on what a Waystation gave.
  it.each(['<button id="go">Go</button>', '<div class="waystation-toast" id="go">+1,000 manpower</div>'])("waits while both sides would cover %s", (html) => {
    document.body.innerHTML = `<span id="word"${hudExplainAttr("dev")}>Dev 0/3</span>${html}`;
    let clear = false;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const box = this.id === "go" && clear ? { ...BOX, top: 600, bottom: 640 } : BOX;
      return { ...box, toJSON: () => box } as DOMRect;
    });
    expect(tick()).toBeUndefined();
    expect(callout()).toBeNull();
    expect(hudExplainSeen("dev")).toBe(false);
    clear = true;
    advance(500);
    expect(tick()).toBe("dev");
  });

  // Review of #3408: HUD buttons a sheet covers, or the page hides, held back the tip for a word on that sheet.
  it("ignores a button that is covered or hidden", () => {
    document.body.innerHTML = `<button id="go">Go</button><div id="sheet"><span id="word"${firstSightAttr("expand")}>Expand To</span></div>`;
    const go = document.getElementById("go")!;
    document.elementFromPoint = () => document.getElementById("word");
    expect(tick()).toBe("expand");
    resetHudExplainForTests();
    resetFirstSightExplainForTests();
    document.getElementById("hud-explain-callout")?.remove();
    document.elementFromPoint = () => null;
    go.checkVisibility = () => false;
    advance(FIRST_SIGHT_MS + FIRST_SIGHT_GAP_MS);
    expect(tick()).toBe("expand");
  });

  it("never counts a line as shown when the only clear side is off the screen", () => {
    document.body.innerHTML = `<span id="word"${hudExplainAttr("dev")}>Dev 0/3</span>`;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const box = this.id === "word" ? BOX : { ...BOX, top: window.innerHeight + 4, bottom: window.innerHeight + 40 };
      return { ...box, toJSON: () => box } as DOMRect;
    });
    expect(tick()).toBeUndefined();
    expect(callout()).toBeNull();
    expect(hudExplainSeen("dev")).toBe(false);
  });

  // Six-player playtest 2026-12-30: the "Domain" tip lay over the charge card's text, "Bonus" over the drone's report.
  it.each([
    [`<div class="hcd-card"><span id="word"${firstSightAttr("domain")}>+1 Domain</span><div class="hc-text" id="reading">Find it</div></div>`, "domain"],
    [`<span id="word"${hudExplainAttr("dev")}>Dev 0/3</span><div id="scout-report-card">2 towns found</div>`, "dev"],
    // 2026-12-31 (pt-explorer): the waystation's and the vault's own lines, under the tips.
    [`<span id="word"${hudExplainAttr("dev")}>Dev 0/3</span><p class="hud-v2-tile-text">Banks of ancillary bodies</p>`, "dev"]
  ])("never covers what the player is reading", (html, key) => {
    document.body.innerHTML = html;
    expect(tick()).toBeUndefined();
    expect(hudExplainSeen(key as "dev")).toBe(false);
  });

  it("dismisses on a tap anywhere", () => {
    document.body.innerHTML = `<span${hudExplainAttr("victory")}>Victory race</span><div id="map"></div>`;
    tick();
    document.getElementById("map")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(callout()).toBeNull();
  });

  it("explains a marked term on a tile menu, beside its button", () => {
    document.body.innerHTML = `<button type="button"><span${firstSightAttr("expand")}>Expand To</span><span${firstSightAttr("manpower")}>11 manpower</span></button>`;
    expect(tick()).toBe("expand");
    expect(callout()?.textContent).toBe(HUD_EXPLAIN_LINES.expand);
  });

  it("skips words already explained by a tap", () => {
    document.body.innerHTML = `<button type="button"${hudExplainAttr("manifest")}>Manifest</button>`;
    interceptHudExplainTap(document.querySelector("button"));
    advance(10_000);
    expect(tick()).toBeUndefined();
  });

  it("shows nothing to a veteran, or while the onboarding UI is deferred", () => {
    document.body.innerHTML = `<span${hudExplainAttr("towns")}>Towns</span>`;
    expect(tick({ eligible: false })).toBeUndefined();
    advance(500);
    expect(tick({ deferred: true })).toBeUndefined();
    expect(hudExplainSeen("towns")).toBe(false);
  });

  it("waits while the player is tapping (notice gate)", () => {
    document.body.innerHTML = `<span${hudExplainAttr("ranks")}>Ranks</span>`;
    noteNoticeGatePress(false, now - 100);
    expect(tick()).toBeUndefined();
    advance(NOTICE_QUIET_MS);
    expect(tick()).toBe("ranks");
  });

  it("holds HUD bar words while a sheet is open, but explains a term inside it", () => {
    document.body.innerHTML = `<span${hudExplainAttr("chronicle")}>Chronicle</span><div class="break-pact-overlay"><button type="button"${firstSightAttr("garrison")}>Garrison now</button></div>`;
    expect(tick()).toBe("garrison");
    advance(FIRST_SIGHT_MS + FIRST_SIGHT_GAP_MS + 500);
    tick();
    advance(FIRST_SIGHT_GAP_MS + 500);
    expect(tick()).toBeUndefined();
    document.querySelector(".break-pact-overlay")!.remove();
    advance(500);
    expect(tick()).toBe("chronicle");
  });

  it("waits while the word is covered (a full-screen card over the HUD)", () => {
    document.body.innerHTML = `<span${hudExplainAttr("diplomacy")}>Diplomacy</span><div id="card"></div>`;
    document.elementFromPoint = () => document.getElementById("card");
    expect(tick()).toBeUndefined();
    document.elementFromPoint = () => null;
    advance(500);
    expect(tick()).toBe("diplomacy");
  });

  it("never covers the guide card: waits, unmarked, until no side would", () => {
    // Every box is the same here, so any callout would overlap the open guide card.
    document.body.innerHTML = `<span${hudExplainAttr("charges")}>Charges</span><div id="tutorial-guide-root"><div class="tg-card"></div></div>`;
    expect(tick()).toBeUndefined();
    expect(callout()).toBeNull();
    expect(hudExplainSeen("charges")).toBe(false);
    document.getElementById("tutorial-guide-root")!.remove();
    advance(500);
    expect(tick()).toBe("charges");
  });

  it("ignores words off screen or not laid out", () => {
    document.body.innerHTML = `<span${hudExplainAttr("dev")}>Dev</span>`;
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue({ length: 0 } as unknown as DOMRectList);
    expect(tick()).toBeUndefined();
    layOut({ ...BOX, top: -40, bottom: -20, y: -40 });
    advance(500);
    expect(tick()).toBeUndefined();
  });
});
