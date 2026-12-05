// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RelicMapHint } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { setTrue3DRendererActive } from "../client-renderer-mode.js";
import { pickEdgeTab } from "./relic-site-plate-model.js";
import { createRelicSitePlates } from "./relic-site-plates.js";
import { resetRelicSitesReachedForTest } from "./relic-site-reached.js";

const wakes: RelicMapHint[] = [
  { x: 300, y: 100, kind: "WAKE", ownerId: "far" },
  { x: 140, y: 100, kind: "WAKE", ownerId: "near" },
  { x: 100, y: 260, kind: "WAKE", ownerId: "mid" }
];

const stateWith = (hints: RelicMapHint[]): ClientState => ({
  me: "me", meName: "Me", playerNames: new Map(), leaderboard: { overall: [], byTiles: [], byIncome: [], bySettledTiles: [], byTechs: [] }, playerColors: new Map(),
  relicMapHints: new Map(hints.map((h) => [`${h.x},${h.y}`, h])), tiles: new Map(),
  camX: 100, camY: 100, camSubX: 0, camSubY: 0,
  authSessionReady: true, profileSetupRequired: false,
  scoutDronePicking: { active: false }, marchOriginPicking: { active: false }, musterMarchTargeting: { active: false }
}) as unknown as ClientState;

beforeEach(() => { localStorage.clear(); resetRelicSitesReachedForTest(); });
afterEach(() => { document.body.replaceChildren(); setTrue3DRendererActive(false); });

// Regression (player report 2026-12-05): every unreached rival relic got its own edge tab and
// the stacked tabs covered the map. One tab shows, for the closest; the minimap shows the rest.
describe("relic edge tabs", () => {
  for (const three of [false, true]) {
    it(`show only the closest off-screen relic, then the next once it is reached (${three ? "true-3D" : "2D canvas"})`, () => {
      setTrue3DRendererActive(three);
      const host = document.createElement("div");
      const canvas = document.createElement("canvas");
      canvas.width = 400; canvas.height = 800;
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800, x: 0, y: 0, toJSON: () => ({}) });
      host.append(canvas); document.body.append(host);
      const state = stateWith(wakes);
      const plates = createRelicSitePlates(canvas, state, { renderHud: () => {}, requestViewRefresh: () => {}, wrapX: (x) => x, wrapY: (y) => y });
      let onScreen = "";
      const projection = { size: 32, project: (x: number, y: number) => (`${x},${y}` === onScreen ? { sx: 200, sy: 400 } : { sx: -1e4, sy: -1e4 }) };
      const tabs = (): string[] => Array.from(host.querySelectorAll(".relic-plate.is-edge")).map((el) => el.getAttribute("aria-label") ?? "");
      plates.render(projection, true);
      expect(tabs()).toHaveLength(1);
      expect(tabs()[0]).toContain("140, 100");
      // Only the icon: the name and House are in its card (player report 2026-12-05).
      const tab = host.querySelector<HTMLElement>(".relic-plate.is-edge")!;
      expect(tab.querySelector(".relic-plate-badge")).not.toBeNull();
      expect(tab.querySelector(".relic-plate-title")).toBeNull();
      expect(tab.textContent?.trim()).toBe("");
      onScreen = "140,100"; plates.render(projection, true);
      onScreen = ""; plates.render(projection, true);
      expect(tabs()).toHaveLength(1);
      expect(tabs()[0]).toContain("100, 260");
      // A relic that comes much closer (the camera moved, or a new wake started) takes the tab.
      state.camX = 290; plates.render(projection, true);
      expect(tabs()).toHaveLength(1);
      expect(tabs()[0]).toContain("300, 100");
      plates.dispose();
    });
  }
});

describe("pickEdgeTab", () => {
  it("takes the closest", () => {
    expect(pickEdgeTab([{ key: "a", distance: 50 }, { key: "b", distance: 10 }], undefined)).toBe("b");
    expect(pickEdgeTab([], "a")).toBeUndefined();
  });
  it("keeps the current tab unless another is clearly closer, so it does not flicker", () => {
    expect(pickEdgeTab([{ key: "a", distance: 50 }, { key: "b", distance: 45 }], "a")).toBe("a");
    expect(pickEdgeTab([{ key: "a", distance: 50 }, { key: "b", distance: 20 }], "a")).toBe("b");
    expect(pickEdgeTab([{ key: "b", distance: 30 }], "gone")).toBe("b");
  });
});
