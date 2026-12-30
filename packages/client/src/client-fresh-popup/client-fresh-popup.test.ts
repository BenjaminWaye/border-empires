// @vitest-environment happy-dom
// Six-player playtest 2026-12-30: popups took the taps meant for what was under them (pt-grandparent three times,
// pt-warlord and pt-explorer once or twice each), and the guide, the drone report and a confirm sheet were up at once.
import { readFileSync } from "node:fs";
import { URL as NodeUrl } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseChargesPayload } from "@border-empires/shared";
import { busyOnMap, houseChargesBubbleCovered } from "../client-house-charges/client-house-charges-bubble-cover.js";
import { resetHouseChargesBubbleForTests, syncHouseChargesBubble } from "../client-house-charges/client-house-charges-bubble.js";
import { INTEGRITY_TIP_SLOT_ID, syncIntegrityDropTip } from "../client-hud-v2/client-hud-v2-integrity-tip.js";
import type { IntegrityDropNotice } from "../client-integrity-drop/client-integrity-drop-cause.js";
import { mapSheetOpen, noteNoticeGatePress, noticeModalOpen, resetNoticeGateForTests } from "../client-notice-gate/client-notice-gate.js";
import { renderScoutDroneHud } from "../client-scout-drone/client-scout-drone-hud.js";
import { createInitialState } from "../client-state/client-state.js";
import { GUIDE_ALERT_YIELD_CLASS, syncGuideCardAlertYield } from "../client-tutorial-guide/tutorial-guide-alert-yield.js";
import { POPUP_SETTLE_MS, POPUP_SETTLING_CLASS, settleFreshPopup } from "./client-fresh-popup.js";

const NOW = 1_800_000_000_000;
const settling = (el: Element | null): boolean => el?.classList.contains(POPUP_SETTLING_CLASS) ?? false;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  document.body.innerHTML = "";
  resetNoticeGateForTests();
  resetHouseChargesBubbleForTests();
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("a popup that has just appeared", () => {
  it("lets taps through for its first moment, and longer when it comes back meanwhile", () => {
    const el = document.createElement("div");
    settleFreshPopup(el);
    vi.advanceTimersByTime(POPUP_SETTLE_MS - 1);
    settleFreshPopup(el);
    vi.advanceTimersByTime(POPUP_SETTLE_MS - 1);
    expect(settling(el)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(settling(el)).toBe(false);
    const css = readFileSync(new NodeUrl("./client-fresh-popup.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.popup-settling, \.popup-settling \* \{ pointer-events: none !important; \}/);
  });
});

describe("sealed charges", () => {
  const payload = {
    dealtAt: NOW,
    choiceClosesAt: NOW + 3_600_000,
    charges: [0, 1, 2].map((i) => ({ id: `c${i}`, kind: "SURVEY", title: `Charge ${i}`, kept: i < 2, held: false }))
  } as unknown as HouseChargesPayload;
  const sync = (): Element | null => {
    syncHouseChargesBubble({ me: "me", houseCharges: payload, activePanel: null }, Date.now(), false, () => {});
    return document.getElementById("house-charges-bubble");
  };

  it("don't appear while the player taps, and let the next tap through", () => {
    noteNoticeGatePress(true, NOW);
    expect(sync()).toBeNull();
    noteNoticeGatePress(false, NOW);
    vi.advanceTimersByTime(POPUP_SETTLE_MS);
    expect(settling(sync())).toBe(true);
    vi.advanceTimersByTime(POPUP_SETTLE_MS);
    expect(settling(sync())).toBe(false);
  });

  it("step aside while the player fights or picks a tile", () => {
    const state = createInitialState();
    expect(busyOnMap(state, NOW)).toBe(false);
    state.outgoingMusterAttacksByTile.set("5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: NOW + 5_000 });
    expect(houseChargesBubbleCovered(document, state)).toBe(true);
    state.outgoingMusterAttacksByTile.clear();
    expect(houseChargesBubbleCovered(document, state)).toBe(false);
    state.musterMarchTargeting.active = true;
    expect(houseChargesBubbleCovered(document, state)).toBe(true);
  });
});

describe("the drone report", () => {
  const landed = () => {
    const state = createInitialState();
    state.me = "me";
    state.authSessionReady = true;
    state.mapPrep = null;
    state.changelog.open = false;
    state.scoutDroneReport = { targetX: 1, targetY: 1, at: NOW, explored: 9, viewed: false, towns: 0, docks: 0, waystations: 0, resourceTiles: 0, resourcesSighted: [], empiresSighted: [], planetaryDefenseTiles: 0 };
    return state;
  };
  const deps = { send: () => true, rerender: () => {}, focus: () => {} };
  const shown = (): boolean => document.getElementById("scout-report-card")?.style.display === "flex";

  it("waits for a tap and an open question, then shows by itself and lets the first tap through", () => {
    const state = landed();
    noteNoticeGatePress(false, NOW);
    renderScoutDroneHud(state, deps);
    expect(shown()).toBe(false);
    expect(state.scoutDroneReport?.viewed).toBe(false);
    document.body.insertAdjacentHTML("beforeend", `<div class="break-pact-overlay"></div>`);
    vi.advanceTimersByTime(5_000);
    expect(shown()).toBe(false);
    document.querySelector(".break-pact-overlay")!.remove();
    vi.advanceTimersByTime(1_000);
    expect(shown()).toBe(true);
    expect(state.scoutDroneReport?.viewed).toBe(true);
    expect(settling(document.getElementById("scout-report-card"))).toBe(true);
  });
});

describe("the guide", () => {
  it("makes room for a confirm sheet and lets taps through as it comes back", () => {
    document.body.innerHTML = `<div id="tutorial-guide-root"></div><div class="break-pact-overlay"></div>`;
    const root = document.getElementById("tutorial-guide-root")!;
    syncGuideCardAlertYield(document);
    expect(root.classList.contains(GUIDE_ALERT_YIELD_CLASS)).toBe(true);
    document.querySelector(".break-pact-overlay")!.remove();
    syncGuideCardAlertYield(document);
    expect(root.classList.contains(GUIDE_ALERT_YIELD_CLASS)).toBe(false);
    expect(settling(root)).toBe(true);
  });
});

describe("the Integrity warning", () => {
  it("waits for the tap on the ribbon it hangs over, then lets the next one through", () => {
    document.body.innerHTML = `<div><div id="hud-v2-bar"><button data-hud-v2-chip="integrity"></button></div><div id="${INTEGRITY_TIP_SLOT_ID}" hidden></div></div>`;
    const slot = document.getElementById(INTEGRITY_TIP_SLOT_ID)!;
    const notice = { at: NOW, fromPct: 100, toPct: 80, cause: "Hole at (1, 1)", fix: "Take the hole" } as IntegrityDropNotice;
    const sync = (): void => syncIntegrityDropTip(document, notice, { nowMs: Date.now(), canSee: true, activePanel: null });
    noteNoticeGatePress(false, NOW);
    sync();
    expect(slot.hidden).toBe(true);
    vi.advanceTimersByTime(POPUP_SETTLE_MS);
    sync();
    expect(slot.hidden).toBe(false);
    expect(settling(slot)).toBe(true);
    vi.advanceTimersByTime(POPUP_SETTLE_MS);
    sync();
    expect(settling(slot)).toBe(false);
  });
});

describe("what holds a notice", () => {
  it("an attack or orders being set up holds every notice; a tile sheet only House introductions and charges", () => {
    document.body.innerHTML = `<div class="muster-orders-overlay"></div>`;
    expect(noticeModalOpen(document)).toBe(true);
    document.body.innerHTML = `<section id="hud-v2-tile"></section>`;
    expect(noticeModalOpen(document)).toBe(false);
    expect(mapSheetOpen(document)).toBe(true);
  });
});
