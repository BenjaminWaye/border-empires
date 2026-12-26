// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cosmeticDefinition } from "@border-empires/shared";

import { liveActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { applyPlayerAppearanceMessage } from "../client-player-style-message/client-player-style-message.js";
import { resetFullscreenCardQueueForTests } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { showWaystationActivationOverlay, type WaystationActivationInfo } from "./client-waystation-activation.js";
import {
  COSMETIC_FOUND_CARD_WAIT_MS,
  cosmeticFoundCopy,
  cosmeticFoundStyles,
  expectWaystationCard,
  handleCosmeticFoundMessage,
  resetCosmeticFoundForTests
} from "./client-waystation-cosmetic-found.js";

const LABEL = cosmeticDefinition("flag-aether-circuit")?.label ?? "";
const found = (x: number, y: number) => ({ type: "COSMETIC_FOUND", cosmeticId: "flag-aether-circuit", x, y });
const gold = (x: number, y: number): WaystationActivationInfo => ({ x, y, grantedEffect: "GOLD", revealedTown: false, grantedGold: 40, grantedGoldTier: "SMALL", onJumpToLocation: () => {} });
const foundLine = (): string | undefined => document.getElementById("waystation-activation-cosmetic-found")?.textContent ?? undefined;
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
  it("says what was found, that it is kept, and where to wear it", () => {
    expect(cosmeticFoundCopy(LABEL, false)).toBe(`Found in the waystation: ${LABEL}. It's yours to keep. Wear it from Settings.`);
    expect(cosmeticFoundCopy(LABEL, true)).toBe(`Found in the waystation: ${LABEL}. Save your empire to keep it.`);
  });

  it("adds the find to the open Activated card of the same waystation", () => {
    showWaystationActivationOverlay(gold(3, 4));
    handleCosmeticFoundMessage(found(3, 4), { isGuest: false });
    expect(foundLine()).toBe(cosmeticFoundCopy(LABEL, false));
  });

  it("holds the find for a card that is on its way and shows it when the card opens", () => {
    expectWaystationCard(3, 4);
    handleCosmeticFoundMessage(found(3, 4), { isGuest: true });
    expect(foundLine()).toBeUndefined();
    showWaystationActivationOverlay(gold(3, 4));
    expect(foundLine()).toBe(cosmeticFoundCopy(LABEL, true));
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

  it("turns its highlight off for reduced motion", () => {
    expect(cosmeticFoundStyles).toMatch(/prefers-reduced-motion: reduce\)[^}]*animation: none/);
  });

  it("is routed through the player appearance handler, guest-aware", () => {
    showWaystationActivationOverlay(gold(3, 4));
    const deps = { state: { authIsGuest: true }, authProfileNameEl: { value: "" }, authProfileColorEl: { value: "" }, syncAuthOverlay: () => {}, renderHud: () => {} } as unknown as Parameters<typeof applyPlayerAppearanceMessage>[1];
    expect(applyPlayerAppearanceMessage(found(3, 4), deps)).toBe(true);
    expect(foundLine()).toBe(cosmeticFoundCopy(LABEL, true));
  });
});
