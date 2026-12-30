// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cosmeticDefinition } from "@border-empires/shared";

import { liveActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { applyPlayerAppearanceMessage } from "../client-player-style-message/client-player-style-message.js";
import { resetFullscreenCardQueueForTests, setFullscreenCardHold, FULLSCREEN_CARD_HOLD_RETRY_MS } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { showWaystationActivationOverlay, WAYSTATION_CARD_LOOK_MS, type WaystationActivationInfo } from "./client-waystation-activation.js";
import {
  COSMETIC_FOUND_CARD_WAIT_MS,
  expectWaystationCard,
  handleCosmeticFoundMessage,
  installCosmeticWear,
  resetCosmeticFoundForTests
} from "./client-waystation-cosmetic-found.js";

const LABEL = cosmeticDefinition("flag-aether-circuit")?.label ?? "";
const found = (x: number, y: number) => ({ type: "COSMETIC_FOUND", cosmeticId: "flag-aether-circuit", x, y });
const gold = (x: number, y: number): WaystationActivationInfo => ({ x, y, grantedEffect: "GOLD", revealedTown: false, grantedGold: 40, grantedGoldTier: "SMALL", onJumpToLocation: () => {} });
const foundLine = (): string | undefined => document.querySelector("#waystation-activation-cosmetic-found .wsr-about")?.textContent?.replace(/\s+/g, " ").trim();
const medal = (): HTMLElement | null => document.querySelector<HTMLElement>("#waystation-activation-cosmetic-found .wsr-medal");
const openAbout = (): string | undefined => document.querySelector(".wsr-reward.is-open .wsr-about")?.textContent ?? undefined;
const card = (): HTMLElement | null => document.getElementById("waystation-activation-overlay");
const ownMedal = (): HTMLElement | null => document.querySelector<HTMLElement>(".wsr-reward:not(.wsr-keep) .wsr-medal");
const markerLabels = (): string[] => liveActionMarkers(Date.now(), false).map((marker) => marker.label);

beforeEach(() => {
  resetCosmeticFoundForTests();
  resetFullscreenCardQueueForTests();
  resetActionMarkers();
});

afterEach(() => {
  document.getElementById("waystation-activation-overlay")?.remove();
  vi.useRealTimers();
});

// Owner, 2026-12-29: "when there is two things in a waystation and you press Open on one of them you can miss reading
// about the other one and there is no way to get the page back".
describe("leaving the card with the other find unread", () => {
  const tech = (onViewTech: () => void): WaystationActivationInfo => ({
    x: 3, y: 4, grantedEffect: "TECH", revealedTown: false, grantedTechId: "custody", grantedTechName: "Reserve Custody Cadre", onJumpToLocation: () => {}, onViewTech
  });

  it("brings the card back, open on the unread find, once the opened screen closes", () => {
    vi.useFakeTimers();
    let screenOpen = false;
    setFullscreenCardHold(() => screenOpen);
    showWaystationActivationOverlay(tech(() => { screenOpen = true; }));
    handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
    ownMedal()?.click();
    document.getElementById("waystation-activation-view-tech")?.click();
    expect(card()).toBeNull();
    vi.advanceTimersByTime(FULLSCREEN_CARD_HOLD_RETRY_MS * 4);
    expect(card()).toBeNull();
    screenOpen = false;
    vi.advanceTimersByTime(FULLSCREEN_CARD_HOLD_RETRY_MS);
    expect(openAbout()).toContain(LABEL);
    // Both read now: leaving again is final, and the slot is free for the next card.
    ownMedal()?.click();
    document.getElementById("waystation-activation-view-tech")?.click();
    screenOpen = false;
    vi.advanceTimersByTime(10_000);
    expect(card()).toBeNull();
    showWaystationActivationOverlay(gold(8, 8));
    expect(card()).not.toBeNull();
  });

  it("does not come back when both were read, or there was only one", () => {
    vi.useFakeTimers();
    for (const both of [true, false]) {
      showWaystationActivationOverlay(tech(() => {}));
      if (both) {
        handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
        medal()?.click();
      }
      ownMedal()?.click();
      document.getElementById("waystation-activation-view-tech")?.click();
      vi.advanceTimersByTime(10_000);
      expect(card()).toBeNull();
    }
  });

  it("waits for a dialog a popup must not cover", () => {
    vi.useFakeTimers();
    let blocked = true;
    showWaystationActivationOverlay({ ...tech(() => {}), popupBlocked: () => blocked });
    handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
    ownMedal()?.click();
    document.getElementById("waystation-activation-view-tech")?.click();
    vi.advanceTimersByTime(5_000);
    expect(card()).toBeNull();
    blocked = false;
    vi.advanceTimersByTime(1_000);
    expect(openAbout()).toContain(LABEL);
  });

  it("brings back both cards when two waystations were left unread", () => {
    vi.useFakeTimers();
    let held = false;
    setFullscreenCardHold(() => held);
    const leave = (x: number): void => {
      handleCosmeticFoundMessage(found(x, 4), { isGuest: false });
      ownMedal()?.click();
      document.querySelector<HTMLElement>(".wsr-reward:not(.wsr-keep) .wsr-action")?.click();
    };
    const town = (x: number): WaystationActivationInfo => ({ x, y: 4, grantedEffect: "VISION", revealedTown: true, onJumpToLocation: () => {} });
    showWaystationActivationOverlay(town(3));
    leave(3);
    showWaystationActivationOverlay({ ...tech(() => { held = true; }), x: 9 });
    vi.advanceTimersByTime(WAYSTATION_CARD_LOOK_MS); // the first return queues behind the second card
    leave(9);
    held = false;
    vi.advanceTimersByTime(FULLSCREEN_CARD_HOLD_RETRY_MS);
    expect(card()?.getAttribute("data-waystation-tile")).toBe("3,4");
    document.getElementById("waystation-activation-close")?.click();
    expect(card()?.getAttribute("data-waystation-tile")).toBe("9,4");
  });

  it("gives Go there a look at the map first", () => {
    vi.useFakeTimers();
    showWaystationActivationOverlay({ x: 3, y: 4, grantedEffect: "VISION", revealedTown: true, onJumpToLocation: () => {} });
    handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
    ownMedal()?.click();
    document.getElementById("waystation-activation-jump")?.click();
    vi.advanceTimersByTime(WAYSTATION_CARD_LOOK_MS - 1);
    expect(card()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(openAbout()).toContain(LABEL);
  });
});

describe("COSMETIC_FOUND", () => {
  // Owner, 2026-12-28: "I hate text": a picture first, words only once it is pressed.
  it("shows the find as a picture, and its name and Wear once pressed", () => {
    const send = vi.fn();
    installCosmeticWear({ openCrests: vi.fn(), send });
    showWaystationActivationOverlay(gold(3, 4));
    handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
    const about = document.querySelector<HTMLElement>("#waystation-activation-cosmetic-found .wsr-about")!;
    expect(medal()?.querySelector("img")?.getAttribute("src")).toContain("flag-aether-circuit");
    expect(about.hidden).toBe(true);
    medal()?.click();
    expect(about.hidden).toBe(false);
    about.querySelector<HTMLButtonElement>(".wsr-action")?.click();
    expect(send).toHaveBeenCalledWith({ type: "SET_COSMETIC", slot: "musterFlag", cosmeticId: "flag-aether-circuit" });
    expect(about.querySelector<HTMLButtonElement>(".wsr-action")).toMatchObject({ textContent: "Wearing", disabled: true });
  });

  it("draws a crest in the House colour, and Wear opens the crests rather than spend the one change", () => {
    const openCrests = vi.fn();
    const send = vi.fn();
    installCosmeticWear({ openCrests, send });
    showWaystationActivationOverlay(gold(3, 4));
    handleCosmeticFoundMessage({ type: "COSMETIC_FOUND", cosmeticId: "crest-aether-lance", x: 3, y: 4 }, { isGuest: false, color: "#123456" });
    expect(medal()?.querySelector("svg")?.outerHTML).toContain("#123456");
    document.getElementById("waystation-activation-wear")?.click();
    expect(openCrests.mock.calls).toEqual([["crest-aether-lance"]]);
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps the card, and its Go there, once Wear is pressed", () => {
    installCosmeticWear({ openCrests: vi.fn(), send: vi.fn() });
    showWaystationActivationOverlay(gold(3, 4));
    handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
    document.querySelector<HTMLElement>("#waystation-activation-wear")!.click();
    expect(document.getElementById("waystation-activation-overlay")).not.toBeNull();
  });

  it("adds the find to the open Activated card of the same waystation", () => {
    showWaystationActivationOverlay(gold(3, 4));
    handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
    expect(foundLine()).toBe(`${LABEL} Yours to keep.`);
  });

  it("holds the find for a card that is on its way and shows it when the card opens", () => {
    expectWaystationCard(3, 4);
    handleCosmeticFoundMessage(found(3, 4), { isGuest: true });
    expect(foundLine()).toBeUndefined();
    showWaystationActivationOverlay(gold(3, 4));
    expect(foundLine()).toBe(`${LABEL} Save your empire to keep it.`);
  });

  it("does not put the find on another waystation's card; with no card coming it goes up as a map marker", () => {
    vi.useFakeTimers();
    showWaystationActivationOverlay(gold(1, 1));
    handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
    expect(foundLine()).toBeUndefined();
    vi.advanceTimersByTime(COSMETIC_FOUND_CARD_WAIT_MS);
    expect(foundLine()).toBeUndefined();
    expect(markerLabels()).toContain(`Found: ${LABEL}`);
  });

  it("puts the find on a marker when its card turns out to have nothing to show", () => {
    expectWaystationCard(5, 6);
    handleCosmeticFoundMessage(found(5, 6), { isGuest: false });
    showWaystationActivationOverlay({ x: 5, y: 6, grantedEffect: "TECH", revealedTown: false, onJumpToLocation: () => {} });
    expect(markerLabels()).toContain(`Found: ${LABEL}`);
  });

  it("ignores an unknown cosmetic", () => {
    showWaystationActivationOverlay(gold(3, 4));
    handleCosmeticFoundMessage({ type: "COSMETIC_FOUND", cosmeticId: "not-a-cosmetic", x: 3, y: 4 }, { isGuest: false });
    expect(foundLine()).toBeUndefined();
  });

  it("is routed through the player appearance handler, guest-aware", () => {
    showWaystationActivationOverlay(gold(3, 4));
    const deps = { state: { authIsGuest: true }, authProfileNameEl: { value: "" }, authProfileColorEl: { value: "" }, syncAuthOverlay: () => {}, renderHud: () => {} } as unknown as Parameters<typeof applyPlayerAppearanceMessage>[1];
    expect(applyPlayerAppearanceMessage(found(3, 4), deps)).toBe(true);
    expect(foundLine()).toBe(`${LABEL} Save your empire to keep it.`);
  });
});
