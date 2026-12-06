// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { InstancedMesh, Matrix4, MeshBasicMaterial, Scene } from "three";
import { WORLD_HEIGHT, WORLD_WIDTH, type HouseChargeView } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { createMapGuideOverlay } from "../client-map-3d-map-guide-overlay.js";
import { RENDER_ORDER } from "../client-map-3d-render-order.js";
import { chargeTintStyle, houseChargeMarkerTiles, houseChargeTintTiles } from "./client-house-charges-map.js";
import { houseChargeSearchGuide } from "./client-house-charges-search-guide.js";
import { CHARGE_MARKER_GARRISONED, CHARGE_MARKER_OPEN, CHARGE_MARKER_SHADOW, CHARGE_MARKER_UNOWNED, CHARGE_OUTLINE, drawMapGuideOverlays } from "./client-map-guide-overlays-2d.js";

const desert: HouseChargeView = {
  id: "DESERT:region:25,2",
  kind: "DESERT",
  title: "The Ashen Reach",
  rarity: "COMMON",
  renown: 2,
  kept: true,
  held: false,
  size: 0,
  searchCircle: { x: 28, y: 4, radius: 9 },
  targets: [{ key: "region:25,2", name: "The Ashen Reach", x: 28, y: 4 }],
  areaTileKeys: ["25,2", "26,2", "27,2"],
  areaTiles: 3
};
const { areaTileKeys: _desertArea, areaTiles: _desertTiles, ...pointCharge } = desert;
const seat: HouseChargeView = { ...pointCharge, id: "SEAT:town:8,15", kind: "SEAT", title: "Seat of Vell", targets: [{ key: "town:8,15", name: "Vell", x: 8, y: 15 }] };

const mapState = (tiles: Array<[string, Tile]>, charge: HouseChargeView | undefined = desert) => ({
  onboardingHighlightTiles: [] as Array<{ x: number; y: number }>,
  houseCharges: { type: "HOUSE_CHARGES" as const, dealtAt: 0, choiceClosesAt: 0, charges: [desert, seat] },
  houseChargeFocusId: charge?.id,
  tiles: new Map(tiles),
  me: "p1"
});

describe("what Show on map highlights", () => {
  // Review of the 2026-12-05 discard: a charge left on the map when it was set aside must not stay highlighted once
  // the choice closes and its card leaves the deck (no Hide on map button would be left to clear it).
  it("stops highlighting a charge discarded when the keep choice closed, on both renderers' shared lookups", () => {
    const dropped = { ...seat, kept: false };
    const state = { ...mapState([["8,15", { x: 8, y: 15, terrain: "LAND" } as Tile]], dropped), houseCharges: { type: "HOUSE_CHARGES" as const, dealtAt: 0, choiceClosesAt: 0, charges: [desert, dropped] } };
    expect(houseChargeMarkerTiles(state)).toEqual([]);
    expect(houseChargeSearchGuide(state, WORLD_WIDTH, WORLD_HEIGHT)).toEqual({ circles: [], ringDots: [], linkDots: [] });
    // While the choice is open the set-aside card is still in the deck, so it still shows.
    const open = { ...state, houseCharges: { ...state.houseCharges, choiceClosesAt: Number.MAX_SAFE_INTEGER } };
    expect(houseChargeMarkerTiles(open)).toEqual([{ x: 8, y: 15 }]);
  });

  it("marks no target and no ring of markers until a target has been explored", () => {
    expect(houseChargeMarkerTiles(mapState([]))).toEqual([]);
    expect(houseChargeTintTiles(mapState([]))).toEqual([]);
  });

  it("marks a Charter's towns only once each has been scouted", () => {
    const road: HouseChargeView = { ...pointCharge, id: "CHARTER:a|b", kind: "CHARTER", title: "Road", searchCircle: { x: 19, y: 17, radius: 14 }, targets: [{ key: "town:8,15", name: "Vell", x: 8, y: 15 }, { key: "town:30,20", name: "Harrowmere", x: 30, y: 20 }] };
    const state = { ...mapState([["8,15", { x: 8, y: 15, terrain: "LAND" }]], road), houseCharges: { type: "HOUSE_CHARGES" as const, dealtAt: 0, choiceClosesAt: 0, charges: [road] } };
    expect(houseChargeMarkerTiles(state)).toEqual([{ x: 8, y: 15 }]);
    state.tiles.set("30,20", { x: 30, y: 20, terrain: "LAND" });
    expect(houseChargeMarkerTiles(state)).toEqual([{ x: 8, y: 15 }, { x: 30, y: 20 }]);
  });

  it("shades the explored part of a region instead, garrisoned tiles apart from open ones", () => {
    const state = mapState([
      ["25,2", { x: 25, y: 2, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED" }],
      ["26,2", { x: 26, y: 2, terrain: "LAND" }]
    ]);
    expect(houseChargeMarkerTiles(state)).toEqual([]);
    expect(houseChargeTintTiles(state)).toEqual([{ x: 25, y: 2, garrisoned: true }, { x: 26, y: 2, garrisoned: false }]);
  });

  // Regression (playtest pt-explorer): own ungarrisoned frontier and land the player doesn't hold were hatched alike,
  // so "mine but not garrisoned" and "not mine" only told apart on a tap.
  it("tells the player's own ungarrisoned frontier apart from land they don't hold", () => {
    const state = mapState([
      ["25,2", { x: 25, y: 2, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED" }],
      ["26,2", { x: 26, y: 2, terrain: "LAND", ownerId: "p1", ownershipState: "FRONTIER" }],
      ["27,2", { x: 27, y: 2, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" }]
    ]);
    expect(houseChargeTintTiles(state).map(chargeTintStyle)).toEqual(["garrisoned", "ownOpen", "unowned"]);
    expect(chargeTintStyle({ x: 0, y: 0, garrisoned: false })).toBe("unowned");
    expect(chargeTintStyle({ x: 0, y: 0, garrisoned: false, plain: true })).toBe("plain");
  });

  it("marks a point target once its tile is explored, and nothing without a focus", () => {
    expect(houseChargeMarkerTiles(mapState([["8,15", { x: 8, y: 15, terrain: "LAND" }]], seat))).toEqual([{ x: 8, y: 15 }]);
    expect(houseChargeMarkerTiles({ ...mapState([]), houseChargeFocusId: undefined })).toEqual([]);
  });
});

const recordingContext = () => {
  // Each fill/stroke with its style and the first point of its path, so tile markers can be told apart by place.
  const draws: Array<{ op: "fill" | "stroke" | "fillRect"; style: string; at: [number, number] | undefined }> = [];
  let at: [number, number] | undefined;
  const context = {
    save: vi.fn(), restore: vi.fn(), closePath: vi.fn(), lineTo: vi.fn(), rect: vi.fn(), clip: vi.fn(),
    globalAlpha: 1, strokeStyle: "", fillStyle: "", lineWidth: 1,
    beginPath: vi.fn(() => { at = undefined; }),
    moveTo: vi.fn((x: number, y: number) => { at ??= [x, y]; }),
    arc: vi.fn((x: number, y: number) => { at ??= [x, y]; }),
    fill() { draws.push({ op: "fill", style: this.fillStyle, at }); },
    stroke() { draws.push({ op: "stroke", style: this.strokeStyle, at }); },
    fillRect(x: number, y: number) { draws.push({ op: "fillRect", style: this.fillStyle, at: [x, y] }); }
  };
  return { context, draws };
};

describe("renderer parity", () => {
  it("draws the same focused-charge shading and markers in 2D and true-3D", () => {
    const state = mapState([
      ["25,2", { x: 25, y: 2, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED" }],
      ["26,2", { x: 26, y: 2, terrain: "LAND", ownerId: "p1", ownershipState: "FRONTIER" }],
      ["27,2", { x: 27, y: 2, terrain: "LAND" }]
    ]);
    const { context, draws } = recordingContext();
    drawMapGuideOverlays(state, { ctx: context as unknown as CanvasRenderingContext2D, worldToScreen: (x, y) => ({ sx: x * 10, sy: y * 10 }), size: 10, halfW: 0, halfH: 0, nowMs: 0 });
    // Regression (owner 2026-12-06): every area tile got its own hatched or dotted square, which looked broken and,
    // in true-3D, sank into hills. Now no tile square at all: one centre marker per tile, kinds still told apart.
    expect(draws.filter((draw) => draw.op === "fillRect")).toEqual([]);
    expect(context.rect).not.toHaveBeenCalled();
    const markers = draws.filter((draw) => draw.style !== CHARGE_OUTLINE).map(({ op, style, at }) => ({ op, style, x: at?.[0] }));
    expect(markers).toEqual([
      { op: "fill", style: CHARGE_MARKER_SHADOW, x: 250 },
      { op: "fill", style: CHARGE_MARKER_GARRISONED, x: 250 },
      { op: "fill", style: CHARGE_MARKER_SHADOW, x: 260 },
      { op: "stroke", style: CHARGE_MARKER_OPEN, x: 260 },
      { op: "fill", style: CHARGE_MARKER_UNOWNED, x: 270 }
    ]);

    const scene = new Scene();
    const overlay = createMapGuideOverlay(scene);
    overlay.sync(state, (x, y) => ({ sceneX: x, sceneZ: y, surfaceY: 0.2 }), 0);
    const meshNamed = (name: string) => scene.children.find((child): child is InstancedMesh => child instanceof InstancedMesh && child.name === name)!;
    const garrisoned = meshNamed("house-charge-area-garrisoned");
    const open = meshNamed("house-charge-area-open");
    const unowned = meshNamed("house-charge-area-unowned");
    const shadow = meshNamed("house-charge-area-marker-shadow");
    expect([garrisoned.count, open.count, unowned.count, shadow.count]).toEqual([1, 1, 1, 2]);
    // Markers and outline skip the depth test so hills can't swallow them.
    for (const mesh of [garrisoned, open, unowned, shadow]) expect((mesh.material as MeshBasicMaterial).depthTest).toBe(false);
    const matrix = new Matrix4();
    open.getMatrixAt(0, matrix);
    expect([matrix.elements[12], matrix.elements[14]]).toEqual([26, 2]);
    unowned.getMatrixAt(0, matrix);
    expect([matrix.elements[12], matrix.elements[14]]).toEqual([27, 2]);
    garrisoned.getMatrixAt(0, matrix);
    expect([matrix.elements[12], matrix.elements[14]]).toEqual([25, 2]);
    // Outline: the two shaded tiles side by side have 6 outer sides (2 vertices each).
    const outlineMesh = scene.children.find((child) => child.name === "house-charge-area-outline") as unknown as { geometry: { drawRange: { count: number } }; visible: boolean };
    expect(outlineMesh.visible).toBe(true);
    expect(outlineMesh.geometry.drawRange.count).toBe(16);

    // Unexplored: both renderers draw the same dotted search circle instead, and no ring markers.
    const unexplored = mapState([]);
    const dotCount = houseChargeSearchGuide(unexplored, WORLD_WIDTH, WORLD_HEIGHT).ringDots.length;
    expect(dotCount).toBeGreaterThan(12);
    context.arc.mockClear();
    drawMapGuideOverlays(unexplored, { ctx: context as unknown as CanvasRenderingContext2D, worldToScreen: (x, y) => ({ sx: x, sy: y }), size: 10, halfW: 0, halfH: 0, nowMs: 0 });
    expect(context.arc).toHaveBeenCalledTimes(dotCount);
    overlay.sync(unexplored, (x, y) => ({ sceneX: x, sceneZ: y, surfaceY: 0.2 }), 0);
    expect([garrisoned.count, open.count, unowned.count]).toEqual([0, 0, 0]);
    expect(scene.children.find((child) => child.name === "house-charge-area-outline")!.visible).toBe(false);
    expect(meshNamed("house-charge-search-ring").count).toBe(dotCount);
    const rings = scene.children.find((child) => child.name === "onboarding-checklist-highlight-overlay")!;
    expect((rings.children[0] as InstancedMesh).count).toBe(0);
    overlay.dispose();
    expect(scene.children).toHaveLength(0);
  });
});

// Owner 2026-11-19: in true-3D the unexplored storm clouds hid the charge's dotted circles, which mark
// exactly that unexplored ground. Three.js paints transparent meshes in renderOrder, so the circles and link
// must come after the storm and the fogged mist; the explored-only shading sits over the ownership fill and
// fog wash but under the inked names (it was at 0, under the ownership fill).
describe("true-3D charge guide over the storm", () => {
  const layerOrder = (name: string): number => {
    const scene = new Scene();
    createMapGuideOverlay(scene);
    const layer = scene.children.find((child) => child.name === name);
    expect(layer, name).toBeDefined();
    return layer!.renderOrder;
  };

  it("draws the dotted circles and link after the unexplored storm and the fogged mist", () => {
    for (const name of ["house-charge-search-ring", "house-charge-search-link"]) {
      expect(layerOrder(name), name).toBeGreaterThan(RENDER_ORDER.unexploredStorm);
      expect(layerOrder(name), name).toBeGreaterThan(RENDER_ORDER.foggedMist);
    }
  });

  it("draws the shaded area over the ownership fill and fog wash, under the map names", () => {
    for (const name of ["house-charge-area-garrisoned", "house-charge-area-open", "house-charge-area-unowned", "house-charge-area-outline"]) {
      expect(layerOrder(name), name).toBeGreaterThan(RENDER_ORDER.fogDarkenFrontier);
      expect(layerOrder(name), name).toBeLessThan(RENDER_ORDER.groundNames);
    }
  });
});
