// @vitest-environment happy-dom
// The slow building check behind the orb's action button: a building must not be offered again once it is started.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DoneSuggestion } from "../client-visit-done/client-visit-done.js";
import { createInitialState } from "../client-state/client-state.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";

const world = vi.hoisted(() => ({ canBuild: true, slowChecks: 0, attacked: false }));
const GARRISON: DoneSuggestion = { kind: "garrison", title: "Garrison 6 plots by Bromhall", sub: "", focus: { x: 1, y: 2 } };
const ATTACK: DoneSuggestion = { kind: "attack", title: "You are under attack", sub: "", focus: { x: 3, y: 4 } };
const BUILD: DoneSuggestion = { kind: "build", title: "Build at Bromhall", sub: "", focus: { x: 1, y: 2 } };
vi.mock("../client-visit-done/client-visit-done-state.js", () => ({
  doneSuggestionsForState: (_s: unknown, _t: unknown, _f: unknown, _n: unknown, canBuildOnPlot?: unknown) => {
    if (world.attacked) return [ATTACK, GARRISON];
    if (canBuildOnPlot) world.slowChecks += 1;
    return canBuildOnPlot && world.canBuild ? [BUILD, GARRISON] : [GARRISON];
  }
}));
const { DONE_FACE_ID, DONE_SHEET_ID, doneClick, renderDone, resetDoneForTests } = await import("./client-hud-v2-done-runtime.js");

const state = createInitialState();
const deps = { state, renderHud: vi.fn(), sendGameMessage: vi.fn(() => true), actionFlow: { hideTileActionMenu: vi.fn() } } as unknown as HudV2Deps;
const face = (): Element => document.querySelector(`#${DONE_FACE_ID} button`)!;
const pass = (ms: number): void => {
  for (let at = 0; at < ms; at += 1_000) { vi.advanceTimersByTime(1_000); renderDone(deps, [], false, Date.now()); }
};
const look = (): void => { doneClick(deps, face(), () => undefined); pass(6_000); };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_800_000_000_000);
  document.body.innerHTML = `<div id="${DONE_FACE_ID}"></div><div id="${DONE_SHEET_ID}"></div>`;
  resetDoneForTests();
  state.activeDevelopmentProcessCount = 2;
  world.canBuild = true;
  world.slowChecks = 0;
  world.attacked = false;
  pass(6_000);
});
afterEach(() => { vi.useRealTimers(); });

it("drops the building once it took the last slot, instead of offering it again", () => {
  look();
  expect(face().textContent).toContain("Build");
  look();
  expect(face().textContent).toBe("I'm done");
  state.activeDevelopmentProcessCount = 3;
  world.canBuild = false;
  pass(1_000);
  expect(face().textContent).toContain("Garrison");
  pass(60_000);
  expect(face().textContent).toContain("Garrison");
});

it("withdraws an offered building that can no longer be built", () => {
  look();
  expect(face().textContent).toContain("Build");
  // Nothing started, but the plot went.
  world.canBuild = false;
  pass(31_000);
  expect(face().textContent).toBe("I'm done");
});

it("asks towns at most every 30 s while the sheet is open", () => {
  look();
  look();
  doneClick(deps, face(), () => renderDone(deps, [], false, Date.now()));
  const before = world.slowChecks;
  pass(29_000);
  expect(world.slowChecks - before).toBeLessThanOrEqual(1);
});

// Six-player playtest 2026-12-29 (pt-predator): "I tapped the big red Attacked button and it had just changed to Food".
it("keeps Attacked under the finger for a moment after the fight is over", () => {
  world.attacked = true;
  pass(6_000);
  expect(face().textContent).toContain("Attacked");
  world.attacked = false;
  state.activeDevelopmentProcessCount += 1;
  pass(2_000);
  expect(face().textContent).toContain("Attacked");
  pass(6_000);
  expect(face().textContent).toContain("Garrison");
});

// Fast playtest run 15 (pt-predator, pt-warlord): the button changed job between the look and the tap.
it("keeps its offer when something comes up ahead of it, and lets a tap right after a change go", () => {
  expect(face().textContent).toContain("Garrison");
  // The slow check now finds a building, which is listed first: the button does not jump to it.
  look(); // Garrison looked at
  expect(face().textContent).toContain("Build");
  world.canBuild = false;
  state.activeDevelopmentProcessCount = 3;
  renderDone(deps, [], false, Date.now()); // the building went, by itself
  expect(face().textContent).not.toContain("Build");
  const hide = vi.mocked(deps.actionFlow.hideTileActionMenu);
  hide.mockClear();
  expect(doneClick(deps, face(), () => undefined)).toBe(true); // swallowed
  expect(hide).not.toHaveBeenCalled();
  const said = face().textContent;
  vi.advanceTimersByTime(1_000);
  doneClick(deps, face(), () => undefined);
  renderDone(deps, [], false, Date.now());
  expect(face().textContent).not.toBe(said);
});
