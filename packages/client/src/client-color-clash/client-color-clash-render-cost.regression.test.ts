// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as shared from "@border-empires/shared";
import { allEmpireColorCandidates, isEmpireColorFarEnough, type EmpireColorEntry, type EmpireColorsInUse } from "@border-empires/shared";
import { syncAuthPanelState } from "../client-auth-ui/client-auth-ui.js";
import { colorClashReason } from "./client-color-clash.js";

// Bug report bc313812 (staging, 2026-11-28): the game stalled for ~300 ms at a
// time on a phone. Every HUD render re-ran the setup screen's colour checks,
// hidden or not, and on a full sector each "too close" verdict built a fresh
// shared checker that rescanned every candidate colour against every empire.

// Count every fresh checker the client builds: each one repeats the full-map scan.
vi.mock("@border-empires/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@border-empires/shared")>();
  return {
    ...actual,
    empireColorChecker: vi.fn(actual.empireColorChecker),
    empireColorRejection: vi.fn(actual.empireColorRejection)
  };
});

const checkerBuilds = (): number =>
  vi.mocked(shared.empireColorChecker).mock.calls.length + vi.mocked(shared.empireColorRejection).mock.calls.length;

/** Greedy packing of every candidate (as in the shared tests): no candidate keeps the distance any more. */
const fullMap = (): EmpireColorsInUse => {
  const empires: EmpireColorEntry[] = [];
  for (const hex of allEmpireColorCandidates()) {
    if (isEmpireColorFarEnough(hex, empires.map((empire) => empire.color))) empires.push({ playerId: `p${empires.length}`, name: `P${empires.length}`, color: hex });
  }
  return { exact: [], empires };
};

/** A colour one step from a rival's: "too close", which is what triggers the full-map scan. */
const nudged = (hex: string): string => `#${hex.slice(1, 5)}${(parseInt(hex.slice(5), 16) ^ 4).toString(16).padStart(2, "0")}`;

describe("colour checks stay cheap across HUD renders (bug report bc313812)", () => {
  const inUse = fullMap();
  const crowdedColors = inUse.empires.slice(0, 7).map((empire) => nudged(empire.color));

  beforeEach(() => {
    vi.mocked(shared.empireColorChecker).mockClear();
    vi.mocked(shared.empireColorRejection).mockClear();
  });

  test("checking the same picks every render builds the checker once, not per check", () => {
    for (let render = 0; render < 60; render += 1) {
      // A fresh but equal set each render, as colorsInUseFor returns.
      const sameColors: EmpireColorsInUse = { exact: [...inUse.exact], empires: inUse.empires.map((empire) => ({ ...empire })) };
      for (const hex of crowdedColors) colorClashReason(hex, sameColors);
    }
    expect(checkerBuilds()).toBe(1);
  });

  test("a change to the colours in use builds a new checker", () => {
    colorClashReason(crowdedColors[0]!, inUse);
    const builds = checkerBuilds();
    colorClashReason(crowdedColors[0]!, { exact: inUse.exact, empires: inUse.empires.slice(1) });
    expect(checkerBuilds()).toBe(builds + 1);
  });

  test("names containing separators cannot make two different sets share a checker", () => {
    const rosa = { playerId: "rosa", name: "Rosa", color: "#fabebe" };
    const one: EmpireColorsInUse = { exact: [], empires: [{ playerId: "a", name: "x,b=#fabebe=Rosa", color: "#1f77b4" }] };
    const two: EmpireColorsInUse = { exact: [], empires: [{ playerId: "a", name: "x", color: "#1f77b4" }, { ...rosa, playerId: "b" }] };
    expect(colorClashReason("#f7b6d2", one)).toBeUndefined();
    expect(colorClashReason("#f7b6d2", two)).toBe("Too close to Rosa's colour.");
  });

  test("an in-game HUD render leaves the hidden setup colour picker alone", () => {
    const swatches = Array.from({ length: 6 }, () => document.createElement("button"));
    const colorInput = document.createElement("input");
    colorInput.value = crowdedColors[0]!;
    syncAuthPanelState(
      { profileSetupRequired: false, suggestedColors: [], me: "me", playerColors: new Map(), playerNames: new Map() },
      {
        authEmailLinkSentTo: "",
        authPanelEl: document.createElement("div"),
        authEmailSentAddressEl: document.createElement("span"),
        authProfileColorEl: colorInput,
        authColorPresetButtons: swatches
      }
    );
    for (const swatch of swatches) expect(swatch.dataset.color).toBeUndefined();
    expect(checkerBuilds()).toBe(0);
  });
});
