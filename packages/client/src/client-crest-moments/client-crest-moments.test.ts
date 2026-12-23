// @vitest-environment happy-dom
import { CAPTURE_HOLD_MS, type PlayerCosmeticSelection } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import { applyCommonTileFields } from "../client-tile-merge/client-tile-merge.js";
import type { Tile } from "../client-types.js";
import { createCrestMomentLayer, crestMomentHtml } from "./client-crest-moment-layer.js";
import { CREST_MOMENT_MAX, CREST_MOMENT_MS, liveCrestMoments, noteCaptureForCrestMoment, resetCrestMoments, setCrestMomentOwnerFilter } from "./client-crest-moments.js";

const NOW = 1_800_000_000_000;
const freshHold = (now = NOW): number => now + CAPTURE_HOLD_MS;

afterEach(() => {
  resetCrestMoments();
  vi.restoreAllMocks();
});

describe("crest moments", () => {
  it("marks a fresh capture for its new owner, and ignores an old hold seen late", () => {
    noteCaptureForCrestMoment(3, 4, "p1", freshHold(), NOW);
    noteCaptureForCrestMoment(9, 9, "p2", freshHold(NOW - 30_000), NOW);
    noteCaptureForCrestMoment(9, 9, undefined, freshHold(), NOW);
    expect(liveCrestMoments(NOW).map((m) => [m.x, m.y, m.ownerId])).toEqual([[3, 4, "p1"]]);
  });

  it("gives one House's burst of captures a single moment, and lets it finish", () => {
    noteCaptureForCrestMoment(1, 1, "p1", freshHold(), NOW);
    noteCaptureForCrestMoment(1, 2, "p1", freshHold(), NOW + 200);
    noteCaptureForCrestMoment(5, 5, "p2", freshHold(), NOW + 200);
    expect(liveCrestMoments(NOW + 300)).toHaveLength(2);
    expect(liveCrestMoments(NOW + CREST_MOMENT_MS + 300)).toHaveLength(0);
  });

  it("keeps at most a handful at once", () => {
    for (let i = 0; i < 20; i++) noteCaptureForCrestMoment(i, 0, `p${i}`, freshHold(), NOW);
    expect(liveCrestMoments(NOW)).toHaveLength(CREST_MOMENT_MAX);
  });

  // Regression (PR #3332 review): captures by Houses with a free crest, or by
  // AI Houses, filled the bounded buffer and the per-House gap with moments
  // that never play, so a paid House's moment was dropped in a busy war.
  it("only keeps captures by Houses that show a moment", () => {
    setCrestMomentOwnerFilter((ownerId) => ownerId === "paid");
    for (let i = 0; i < 20; i++) noteCaptureForCrestMoment(i, 0, `free${i}`, freshHold(), NOW);
    noteCaptureForCrestMoment(9, 9, "paid", freshHold(), NOW);
    expect(liveCrestMoments(NOW).map((m) => m.ownerId)).toEqual(["paid"]);
  });

  it("is spotted where tile updates merge: a new hold deadline, not the same one sent again", () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const before = { x: 2, y: 2, terrain: "LAND", ownerId: "p2" } as Tile;
    const after = applyCommonTileFields(before, { ...before }, { ownerId: "p1", captureHoldUntil: freshHold() }, {});
    expect(liveCrestMoments(NOW).map((m) => m.ownerId)).toEqual(["p1"]);
    resetCrestMoments();
    applyCommonTileFields(after, { ...after }, { captureHoldUntil: after.captureHoldUntil }, {});
    expect(liveCrestMoments(NOW)).toHaveLength(0);
  });
});

describe("crest moment layer", () => {
  const setup = (crest: string) => {
    const host = document.createElement("div");
    const canvas = document.createElement("canvas");
    host.append(canvas);
    document.body.append(host);
    canvas.getBoundingClientRect = () => ({ width: 400, height: 300, left: 0, top: 0, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    canvas.width = 400;
    canvas.height = 300;
    const state = { playerCosmetics: new Map<string, PlayerCosmeticSelection>([["p1", { crest } as PlayerCosmeticSelection]]), playerColors: new Map([["p1", "#7b2a2a"]]) };
    const layer = createCrestMomentLayer(canvas, state);
    const projection = { size: 20, project: (x: number, y: number) => ({ sx: x * 20, sy: y * 20 }) };
    return { host, layer, projection };
  };

  it("raises a Prism crest over the tile its House took, in its insignia, with a burst of its accent", () => {
    const { host, layer, projection } = setup("crest-phoenix");
    noteCaptureForCrestMoment(5, 5, "p1", freshHold(Date.now()));
    layer.render(projection);
    const moment = host.querySelector(".crest-moment");
    expect(moment).not.toBeNull();
    expect(moment?.querySelector(".crest-moment-emblem svg.house-insignia.is-prism")).not.toBeNull();
    expect(moment?.querySelector(".crest-moment-burst")?.getAttribute("style")).toContain("--moment-stone:rgb(255,106,120)");
  });

  it("shows nothing for a free crest", () => {
    const { host, layer, projection } = setup("crest-anchor");
    noteCaptureForCrestMoment(5, 5, "p1", freshHold(Date.now()));
    layer.render(projection);
    expect(host.querySelector(".crest-moment")).toBeNull();
  });

  it("never lets a colour break out of its style", () => {
    expect(crestMomentHtml("crest-wolf", "red;}</span><script>")).not.toContain("<script>");
  });
});
