// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cosmeticDefinition } from "@border-empires/shared";

import { liveActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { applyPlayerAppearanceMessage } from "../client-player-style-message/client-player-style-message.js";
import { resetFullscreenCardQueueForTests } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { showWaystationActivationOverlay, type WaystationActivationInfo } from "./client-waystation-activation.js";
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
