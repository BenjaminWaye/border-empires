import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  announceTownCapture,
  forgetUnreadTownCapture,
  hasUnreadTownCapture,
  MAX_UNREAD_TOWN_CAPTURES,
  openUnreadTownCapture,
  resetUnreadTownCapturesForTests,
  TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY
} from "./client-town-capture-pending.js";
import type { TownCaptureInfo } from "./client-town-capture.js";

const capture = (x: number, overrides: Partial<TownCaptureInfo> = {}): TownCaptureInfo => ({
  x, y: 0, townName: `Town${x}`, populationTier: "TOWN", terrainProfile: "PLAINS" as TownCaptureInfo["terrainProfile"], coastal: false,
  population: 1_000, maxPopulation: 10_000, empireName: "Me", ownedTownCount: 1, destroyed: false, onJumpToTown: () => {}, ...overrides
});

const memoryStorage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), values };
};

describe("announceTownCapture", () => {
  beforeEach(() => resetUnreadTownCapturesForTests());

  it("shows the full card for the first capture only", () => {
    const storage = memoryStorage();
    const show = vi.fn();
    announceTownCapture(capture(1), { show, storage });
    expect(show).toHaveBeenCalledOnce();
    expect(storage.values.get(TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY)).toBe("1");
    expect(hasUnreadTownCapture("1,0")).toBe(false);
  });

  // Owner, 2026-12-04: the card took over the screen mid-action on every capture.
  it("leaves a later capture as an unread mark instead of opening the card", () => {
    const storage = memoryStorage();
    storage.setItem(TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY, "1");
    const show = vi.fn();
    announceTownCapture(capture(2), { show, storage });
    expect(show).not.toHaveBeenCalled();
    expect(hasUnreadTownCapture("2,0")).toBe(true);
  });

  // QA review: a razed settlement's card has no town to teach about, so it must not use up the first card.
  it("keeps the first card for the first town that survives", () => {
    const storage = memoryStorage();
    const show = vi.fn();
    announceTownCapture(capture(6, { destroyed: true }), { show, storage });
    expect(show).toHaveBeenCalledOnce();
    announceTownCapture(capture(7), { show, storage });
    expect(show).toHaveBeenCalledTimes(2);
    expect(hasUnreadTownCapture("7,0")).toBe(false);
    announceTownCapture(capture(8), { show, storage });
    expect(show).toHaveBeenCalledTimes(2);
    expect(hasUnreadTownCapture("8,0")).toBe(true);
  });

  it("shows one card for a batch of first captures and marks the rest", () => {
    const storage = memoryStorage();
    const show = vi.fn();
    announceTownCapture(capture(9), { show, storage });
    announceTownCapture(capture(10), { show, storage });
    expect(show).toHaveBeenCalledOnce();
    expect(hasUnreadTownCapture("10,0")).toBe(true);
  });

  it("opens the card from the mark once, then clears it", () => {
    const storage = memoryStorage();
    storage.setItem(TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY, "1");
    announceTownCapture(capture(3), { show: vi.fn(), storage });
    const show = vi.fn();
    expect(openUnreadTownCapture("3,0", show)).toBe(true);
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ townName: "Town3" }));
    expect(hasUnreadTownCapture("3,0")).toBe(false);
    expect(openUnreadTownCapture("3,0", show)).toBe(false);
  });

  it("marks nothing for a razed settlement after the first capture, and forgets a town that was lost", () => {
    const storage = memoryStorage();
    storage.setItem(TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY, "1");
    announceTownCapture(capture(4, { destroyed: true }), { show: vi.fn(), storage });
    expect(hasUnreadTownCapture("4,0")).toBe(false);
    announceTownCapture(capture(5), { show: vi.fn(), storage });
    forgetUnreadTownCapture("5,0");
    expect(hasUnreadTownCapture("5,0")).toBe(false);
  });

  it("keeps only the newest captures unread", () => {
    const storage = memoryStorage();
    storage.setItem(TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY, "1");
    for (let x = 0; x <= MAX_UNREAD_TOWN_CAPTURES; x += 1) announceTownCapture(capture(x), { show: vi.fn(), storage });
    expect(hasUnreadTownCapture("0,0")).toBe(false);
    expect(hasUnreadTownCapture(`${MAX_UNREAD_TOWN_CAPTURES},0`)).toBe(true);
  });
});
