// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { integrityDropNotice, type IntegritySnapshot } from "../client-integrity-drop/client-integrity-drop-cause.js";
import {
  integrityTipFix,
  INTEGRITY_TIP_MS,
  INTEGRITY_TIP_SLOT_ID,
  INTEGRITY_TIP_STALE_MS,
  integrityDropTipClick,
  integrityDropTipHtml,
  integrityDropTipVisible,
  syncIntegrityDropTip,
  type TipClickDeps
} from "./client-hud-v2-integrity-tip.js";

const snap = (pct: number, owned: number, garrisoned: number, openSides: number): IntegritySnapshot => ({ pct, owned, garrisoned, openSides });
const AT = 1_000_000;
const noticeAt = (at: number) =>
  integrityDropNotice(snap(100, 25, 25, 20), snap(89, 24, 24, 24), { holes: [{ key: "2,2", x: 2, y: 2, coastal: false }], thinLines: [], centre: undefined }, new Set(), at);
const freshTrack = () => ({ at: undefined, shownFrom: undefined, dismissed: false });
const onMap = (nowMs: number) => ({ nowMs, canSee: true, activePanel: null });

// Owner 2026-12-02: the drop alert card over the map looked ugly; the drop shows as a tip under the ribbon's Integrity chip.
describe("Integrity drop ribbon tip", () => {
  it("shows the fall and the cause, escaped, with open and dismiss buttons", () => {
    const html = integrityDropTipHtml({ ...noticeAt(AT), cause: "Hole <b>x</b>" });
    expect(html).toContain("Integrity 100% → 89%");
    expect(html).toContain("Hole &lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain('data-hud-v2-integrity-tip="open"');
    expect(html).toContain('data-hud-v2-integrity-tip="close"');
  });

  // Six-player playtest 2026-12-30: three players read "Hole at (x, y)" and never learned what it cost or what to do.
  it("says what the drop costs a day and what to do, and no cost while Integrity still pays", () => {
    const notice = { fromPct: 88, toPct: 74, kind: "hole" as const, cause: "Hole at (7, 3)", fix: "Take the hole", at: 0 };
    expect(integrityTipFix({ ...notice, coinPerMinute: -3 / 1440 })).toBe("Now costs 3 coin a day · Take the hole");
    expect(integrityTipFix({ ...notice, coinPerMinute: 4 / 1440 })).toBe("Take the hole");
    expect(integrityDropTipHtml({ ...notice, coinPerMinute: -3 / 1440 })).toContain("Now costs 3 coin a day");
  });

  it("counts its 12s only from when the player can see it, not while a screen hides the bar", () => {
    const notice = noticeAt(AT);
    const t = freshTrack();
    expect(integrityDropTipVisible(notice, { nowMs: AT + 30_000, canSee: false, activePanel: null }, t)).toBe(false);
    expect(integrityDropTipVisible(notice, onMap(AT + 60_000), t)).toBe(true);
    expect(integrityDropTipVisible(notice, onMap(AT + 60_000 + INTEGRITY_TIP_MS - 1), t)).toBe(true);
    expect(integrityDropTipVisible(notice, onMap(AT + 60_000 + INTEGRITY_TIP_MS), t)).toBe(false);
  });

  it("skips a drop that went unseen for too long, and hides once the Integrity panel is open", () => {
    expect(integrityDropTipVisible(noticeAt(AT), onMap(AT + INTEGRITY_TIP_STALE_MS), freshTrack())).toBe(false);
    const t = freshTrack();
    expect(integrityDropTipVisible(noticeAt(AT), { nowMs: AT, canSee: true, activePanel: "defensibility" }, t)).toBe(false);
    expect(integrityDropTipVisible(noticeAt(AT), onMap(AT + 1), t)).toBe(false);
    // A newer drop shows again.
    expect(integrityDropTipVisible(noticeAt(AT + 5), onMap(AT + 6), t)).toBe(true);
  });

  const clickDeps = (activePanel: TipClickDeps["state"]["activePanel"]) => {
    const state = { activePanel, showWeakDefensibility: false, integrityDropNotice: noticeAt(AT) };
    const deps = { state, setActivePanel: vi.fn((p: typeof activePanel) => { state.activePanel = p; }), requestViewRefresh: vi.fn(), renderHud: vi.fn() };
    return deps;
  };
  const button = (action: string): Element => {
    document.body.innerHTML = `<div><button data-hud-v2-integrity-tip="${action}"><span id="inner">x</span></button></div>`;
    return document.getElementById("inner")!;
  };

  it("tapping it opens the Integrity panel with weak tiles and holes highlighted on the map", () => {
    const t = freshTrack();
    const deps = clickDeps(null);
    expect(integrityDropTipClick(button("open"), deps, t)).toBe(true);
    expect(deps.setActivePanel).toHaveBeenCalledWith("defensibility");
    expect(deps.state.showWeakDefensibility).toBe(true);
    expect(deps.requestViewRefresh).toHaveBeenCalledTimes(1);
    expect(integrityDropTipVisible(deps.state.integrityDropNotice, onMap(AT + 1), t)).toBe(false);
  });

  it("never toggles an already open Integrity panel shut", () => {
    const deps = clickDeps("defensibility");
    integrityDropTipClick(button("open"), deps, freshTrack());
    expect(deps.setActivePanel).not.toHaveBeenCalled();
    expect(deps.state.activePanel).toBe("defensibility");
  });

  it("× dismisses without opening anything; other taps pass through", () => {
    const t = freshTrack();
    const deps = clickDeps(null);
    expect(integrityDropTipClick(button("close"), deps, t)).toBe(true);
    expect(deps.setActivePanel).not.toHaveBeenCalled();
    expect(deps.state.showWeakDefensibility).toBe(false);
    expect(integrityDropTipVisible(deps.state.integrityDropNotice, onMap(AT + 1), t)).toBe(false);
    document.body.innerHTML = `<button data-hud-v2-chip="integrity"></button>`;
    expect(integrityDropTipClick(document.body.firstElementChild!, deps, t)).toBe(false);
  });

  it("renders into its own slot once per drop, so bar rewrites never rebuild it, and only under a real Integrity chip", () => {
    document.body.innerHTML = `<div class="hud-v2-top"><div id="hud-v2-bar"><button data-hud-v2-chip="integrity"></button></div><div id="${INTEGRITY_TIP_SLOT_ID}" hidden></div></div>`;
    const slot = document.getElementById(INTEGRITY_TIP_SLOT_ID)!;
    const notice = noticeAt(Date.now());
    syncIntegrityDropTip(document, notice, onMap(Date.now()));
    expect(slot.hidden).toBe(false);
    const first = slot.firstElementChild;
    expect(first?.textContent).toContain("Integrity 100% → 89%");
    document.getElementById("hud-v2-bar")!.innerHTML = `<button data-hud-v2-chip="integrity"></button>`;
    syncIntegrityDropTip(document, notice, onMap(Date.now() + 250));
    expect(slot.firstElementChild).toBe(first);
    document.getElementById("hud-v2-bar")!.innerHTML = "";
    syncIntegrityDropTip(document, notice, onMap(Date.now() + 500));
    expect(slot.hidden).toBe(true);
  });
});

// Six-player playtest 2026-12-31, pt-warlord: the tip lay over the first line of what "Attack…" had to say.
describe("Integrity tip while picking on the map", () => {
  it("waits until the player is done picking", () => {
    const t = freshTrack();
    expect(integrityDropTipVisible(noticeAt(AT), { ...onMap(AT), picking: true }, t)).toBe(false);
    expect(integrityDropTipVisible(noticeAt(AT), onMap(AT + 1_000), t)).toBe(true);
  });
});
