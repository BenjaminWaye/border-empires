// @vitest-environment happy-dom
// Fast playtest run 2, pt-oldphone: Expand To on a fish tile beside the player's land, but beyond their reach, was
// sent at once. Only tiles further off asked "Ends outside your reach" first.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClientActionFlow } from "../client-action-flow.js";
import { createInitialState } from "../client-state/client-state.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const flowFor = (reach: string[]) => {
  const state = createInitialState();
  state.me = "me";
  state.authSessionReady = true;
  state.manpower = 1_000;
  state.gold = 1_000;
  state.serverReach = new Set(reach);
  state.tiles.set("20,20", { x: 20, y: 20, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  state.tiles.set("20,21", { x: 20, y: 21, terrain: "LAND", resource: "FISH" });
  state.selected = { x: 20, y: 21 };
  const enqueueTarget = vi.fn(() => true);
  const sent: Array<{ type: string }> = [];
  const real: Record<string, unknown> = {
    state,
    enqueueTarget,
    ws: { readyState: 1, OPEN: 1, send: (raw: string) => sent.push(JSON.parse(raw) as { type: string }) },
    sendGameMessage: (message: { type: string }) => { sent.push(message); return true; },
    canvas: document.createElement("canvas"),
    techPickEl: document.createElement("select"),
    tileActionMenuEl: document.createElement("div"),
    placementOverlayEl: document.createElement("div"),
    placementLabelEl: document.createElement("div"),
    keyFor,
    parseKey: (key: string) => { const [x, y] = key.split(",").map(Number); return { x: x!, y: y! }; },
    wrapX: (x: number) => x,
    wrapY: (y: number) => y,
    terrainAt: () => "LAND",
    tileVisibilityStateAt: () => "visible",
    pickOriginForTarget: () => state.tiles.get("20,20"),
    prettyToken: (value: string) => value,
    terrainLabel: () => "Land",
    tileHistoryLines: () => [],
    viewportSize: () => ({ width: 375, height: 667 }),
    isAdjacent: () => true
  };
  const deps = new Proxy(real, { get: (target, key: string) => (key in target ? target[key] : (target[key] = vi.fn())) });
  return { state, sent, enqueueTarget, flow: createClientActionFlow(deps as Parameters<typeof createClientActionFlow>[0]) };
};

const orders = (f: ReturnType<typeof flowFor>): number => f.enqueueTarget.mock.calls.length + f.state.actionQueue.length + f.state.waypoint.length;

describe("Expand To on a tile beside your land", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("asks first when it is beyond reach, and sends nothing until confirmed", () => {
    const f = flowFor(["20,20"]);
    f.flow.handleTileAction("settle_land");
    expect(document.body.textContent).toContain("Ends outside your reach");
    expect(orders(f)).toBe(0);
  });

  it.each([["beyond reach asks first", ["20,20"], true, 0], ["inside reach claims at once", ["20,20", "20,21"], false, 1]] as const)("a second tap %s", (_name, reach, asks, sent) => {
    const f = flowFor([...reach]);
    f.flow.handleTileSelection(20, 21, 0, 0);
    f.flow.handleTileSelection(20, 21, 0, 0);
    expect(document.body.textContent?.includes("Ends outside your reach")).toBe(asks);
    expect(orders(f)).toBe(sent);
  });

  it("is sent straight away inside reach", () => {
    const f = flowFor(["20,20", "20,21"]);
    f.flow.handleTileAction("settle_land");
    expect(document.body.textContent).not.toContain("Ends outside your reach");
    expect(orders(f)).toBe(1);
  });
});
