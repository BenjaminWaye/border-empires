import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "@border-empires/shared";

import { buildAiHouseBandPreference, isAiHouse, nearestWrappedDistance, pickSiteNearAiHouse, type AiHouseBandPreference } from "./ai-house-band.js";

// AI land at one point; distances are plain Chebyshev well away from the seam.
const preferenceFrom = (ai: { x: number; y: number }[], humans: { x: number; y: number }[] = []): AiHouseBandPreference => ({
  aiHouseDistanceAt: (x, y) => nearestWrappedDistance(x, y, ai),
  otherHumanDistanceAt: (x, y) => nearestWrappedDistance(x, y, humans)
});

describe("pickSiteNearAiHouse", () => {
  const ai = [{ x: 100, y: 100 }];

  it("picks the in-band site nearest 27 tiles from the AI House", () => {
    const sites = [{ x: 121, y: 100 }, { x: 127, y: 100 }, { x: 134, y: 100 }];
    expect(pickSiteNearAiHouse(sites, preferenceFrom(ai))).toEqual({ site: { x: 127, y: 100 }, path: "band" });
  });

  it("no longer chooses the site farthest from every empire", () => {
    const farthest = { x: 160, y: 160 };
    const inBand = { x: 125, y: 100 };
    expect(pickSiteNearAiHouse([farthest, inBand], preferenceFrom(ai))?.site).toEqual(inBand);
  });

  it("falls back to the site whose AI distance is nearest the band when none is in it", () => {
    // 12 is 8 short of the band, 45 is 10 past it, 60 is 25 past it.
    const sites = [{ x: 160, y: 100 }, { x: 145, y: 100 }, { x: 112, y: 100 }];
    expect(pickSiteNearAiHouse(sites, preferenceFrom(ai))).toEqual({ site: { x: 112, y: 100 }, path: "nearest_band" });
  });

  it("returns nothing when no AI House holds land, so the caller keeps the farthest pick", () => {
    expect(pickSiteNearAiHouse([{ x: 10, y: 10 }], preferenceFrom([]))).toBeUndefined();
    expect(pickSiteNearAiHouse([], preferenceFrom(ai))).toBeUndefined();
  });

  it("breaks ties by distance from other humans, then deterministically by position", () => {
    const a = { x: 127, y: 100 };
    const b = { x: 73, y: 100 };
    expect(pickSiteNearAiHouse([a, b], preferenceFrom(ai, [{ x: 140, y: 100 }]))?.site).toEqual(b);
    expect(pickSiteNearAiHouse([b, a], preferenceFrom(ai, [{ x: 60, y: 100 }]))?.site).toEqual(a);
    // No humans: lower y, then lower x, whatever the roster order.
    expect(pickSiteNearAiHouse([a, b], preferenceFrom(ai))?.site).toEqual(b);
    expect(pickSiteNearAiHouse([b, a], preferenceFrom(ai))?.site).toEqual(b);
  });

  it("measures AI distance across the x wrap seam", () => {
    const seamAi = [{ x: WORLD_WIDTH - 1, y: 50 }];
    // x=26 is 27 tiles from x=639 across the seam (unwrapped it would be 613).
    const acrossSeam = { x: 26, y: 50 };
    const unwrappedNear = { x: WORLD_WIDTH - 31, y: 50 };
    expect(nearestWrappedDistance(acrossSeam.x, acrossSeam.y, seamAi)).toBe(27);
    expect(pickSiteNearAiHouse([unwrappedNear, acrossSeam], preferenceFrom(seamAi))).toEqual({ site: acrossSeam, path: "band" });
    expect(nearestWrappedDistance(0, 50, seamAi)).toBe(1);
  });
});

describe("buildAiHouseBandPreference", () => {
  const territory: Record<string, string[]> = {
    "ai-1": ["100,100"],
    "barbarian-1": ["130,100"],
    "human-1": ["200,100"],
    joiner: ["0,0"]
  };
  const players = new Map<string, { isAi?: boolean }>([
    ["ai-1", { isAi: true }],
    ["barbarian-1", { isAi: false }],
    ["human-1", { isAi: false }],
    ["joiner", { isAi: false }]
  ]);
  const preference = buildAiHouseBandPreference(players, (id) => territory[id] ?? [], "joiner");

  it("ignores Insurgent (barbarian) land as an AI House, even though it is AI-controlled", () => {
    expect(isAiHouse("barbarian-1", false)).toBe(false);
    expect(isAiHouse("barbarian-1", true)).toBe(false);
    expect(isAiHouse("ai-1", true)).toBe(true);
    // (128,100) is 2 from Insurgent land but 28 from ai-1.
    expect(preference.aiHouseDistanceAt(128, 100)).toBe(28);
  });

  it("counts other humans but not the joining player or the Insurgents", () => {
    expect(preference.otherHumanDistanceAt(190, 100)).toBe(10);
    expect(preference.otherHumanDistanceAt(1, 1)).toBe(199);
  });

  it("reports no AI House when only Insurgents and humans hold land", () => {
    const noAi = buildAiHouseBandPreference(new Map([["barbarian-1", { isAi: false }], ["human-1", { isAi: false }]]), (id) => territory[id] ?? [], "joiner");
    expect(noAi.aiHouseDistanceAt(100, 100)).toBeUndefined();
  });
});
