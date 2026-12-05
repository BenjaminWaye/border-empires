// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { TechInfo, TileActionDef } from "../client-types.js";
import { buildListHtml } from "./client-hud-v2-build-list.js";
import { manifestDetailHtml } from "./client-hud-v2-manifest.js";
import {
  buildCoinShortPointerText,
  manufactoryPointer,
  manufactoryPointerClick,
  manufactoryPointerSourceForState,
  setManufactoryPointerSource
} from "./client-hud-v2-manufactory-pointer.js";

// Owner 2026-11-30: short of coin for a Manifest or a build, point at the Manufactory (+10 Coin each when
// built), only when one can go up now: a town with an open plot, the Manifest and a free FOOD slot (the Next
// step's scan, client-hud-v2-next-step-sources.test.ts), and the 150 manpower it costs.
const levels = { gold: 10, manpower: 500 };
const town = { x: 10, y: 10 };
const useSource = (over: Partial<typeof levels> = {}, manpowerCost = 150): void =>
  setManufactoryPointerSource({ town, manpowerCost, levels: () => ({ ...levels, ...over }) });

afterEach(() => setManufactoryPointerSource(undefined));

describe("the Manufactory pointer", () => {
  it("points at the town only when a Manufactory can be built now", () => {
    expect(manufactoryPointer()).toBeUndefined();
    useSource();
    expect(manufactoryPointer()).toEqual(town);
    useSource({ manpower: 149 });
    expect(manufactoryPointer()).toBeUndefined();
  });

  it("takes the Next step's town and the Manufactory's manpower cost", () => {
    const state = createInitialState();
    expect(manufactoryPointerSourceForState(state, {})).toBeUndefined();
    const source = manufactoryPointerSourceForState(state, { manufactoryTown: { x: 4, y: 5, name: "Ashford" } });
    expect(source?.town).toEqual({ x: 4, y: 5 });
    expect(source?.manpowerCost).toBe(150);
  });

  it("reads \"Short 30 · Manufactory +10 each\" under a build greyed for coin", () => {
    useSource();
    expect(buildCoinShortPointerText("Need 40 coin")).toBe("Short 30 · Manufactory +10 each");
    expect(buildCoinShortPointerText("Need 1,240 coin.")).toBe("Short 1,230 · Manufactory +10 each");
    expect(buildCoinShortPointerText("Need 150 manpower")).toBeUndefined();
    expect(buildCoinShortPointerText("Need 8 coin")).toBeUndefined();
    useSource({ manpower: 0 });
    expect(buildCoinShortPointerText("Need 40 coin")).toBeUndefined();
  });

  it("adds the pointer to the Build list's row, tapping to the town", () => {
    const fort: TileActionDef = { id: "build_manufactory", label: "Fort", disabled: true, disabledReason: "Need 40 coin" } as unknown as TileActionDef;
    const input = { buildings: [fort], focusLabel: "Ashford", focusHighlighted: false, selection: undefined, category: undefined, emptyText: "", targetKey: "1,1", placeLabel: "Place" };
    expect(buildListHtml(input)).not.toContain("Manufactory");
    useSource();
    const html = buildListHtml(input);
    expect(html).toContain("Short 30 · Manufactory +10 each →");
    expect(html).toContain('data-hud-v2-manufactory-x="10" data-hud-v2-manufactory-y="10"');
  });

  it("adds it under a Manifest the player can't pay for yet", () => {
    const tech = (id: string, gold: number): TechInfo => ({ id, name: id, tier: 1, branch: "economy", prereqIds: [], description: "", mods: {}, requirements: { gold, resources: {}, canResearch: true } });
    const tooling = tech("tooling", 40);
    const input = { techs: [tech("seed", 10), tooling], owned: new Set(["seed"]), selectedId: tooling.id, closedLanes: new Set<string>(), gold: 10, choices: new Set([tooling.id]), afcTier: 0, netPerMinute: 1 };
    expect(manifestDetailHtml(input)).not.toContain("Manufactory");
    expect(manifestDetailHtml({ ...input, manufactory: town })).toContain("Manufactory +10 each →");
    // Affordable: no shortfall line, no pointer.
    expect(manifestDetailHtml({ ...input, gold: 50, manufactory: town })).not.toContain("Manufactory");
  });

  it("sends a tap to the town", () => {
    const button = document.createElement("button");
    button.dataset.hudV2ManufactoryX = "10";
    button.dataset.hudV2ManufactoryY = "12";
    const go = vi.fn();
    expect(manufactoryPointerClick(button, go)).toBe(true);
    expect(go).toHaveBeenCalledWith(10, 12);
    expect(manufactoryPointerClick(document.createElement("div"), go)).toBe(false);
  });
});
