// True-3D parity for the refinery picker's map highlight (2D:
// refinery-canvas-2d.ts): the town's reach, its fields (eligible bright,
// taken / unlinked grey), the focused field and the chosen ring tile, as
// tinted ground plates, each edged with a frame like the 2D stroke. The
// chosen site gets a thick, pulsing frame so it reads at a
// glance even over green land (2026-12-11 playtest: the town plot pick's
// chosen plot was a faint blue tint among green ones). Synced every frame by
// the placement overlay (client-map-3d-placement-overlay.ts) from the single
// picker slot.
import { BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, Path, PlaneGeometry, Shape, ShapeGeometry, type Scene } from "three";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { tileCornerMeanY } from "../client-map-3d-beacon-placement-overlay/client-map-3d-beacon-placement-overlay.js";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import type { Tile, TileVisibilityState } from "../client-types.js";
import { REFINERY_HIGHLIGHT_COLORS, refineryPickerHighlight, type RefineryHighlightTone, type RefineryPickerHighlight } from "./refinery-picker-highlight.js";

/** Reach (21 x 21) plus every field around it fits well inside this. */
export const MAX_REFINERY_HIGHLIGHT_TILES = 1024;
const RISE_ABOVE_HEIGHTFIELD = 0.016;
/** Frames sit just over the plates so the tint never hides their edge. */
const FRAME_RISE = 0.006;
const PULSE_PERIOD_MS = 1100;

/** A flat square ring, `outer` across with a `band`-wide rim, centred on the origin and lying on the ground. */
export const squareFrameGeometry = (outer: number, band: number): BufferGeometry => {
  const o = outer / 2, i = o - band;
  const shape = new Shape();
  shape.moveTo(-o, -o); shape.lineTo(o, -o); shape.lineTo(o, o); shape.lineTo(-o, o); shape.closePath();
  const hole = new Path();
  hole.moveTo(-i, -i); hole.lineTo(-i, i); hole.lineTo(i, i); hole.lineTo(i, -i); hole.closePath();
  shape.holes.push(hole);
  const geometry = new ShapeGeometry(shape);
  geometry.rotateX(-Math.PI * 0.5);
  return geometry;
};

/**
 * The chosen tile -- the town plot pick's plot, "Refine at…"'s ring tile -- gets the thick pulsing frame. Only that
 * one: the refinery's focused field keeps its gold plate and a thin edge, so the two never look alike.
 */
const isPick = (tone: RefineryHighlightTone): boolean => tone === "site";

export type RefineryHighlight3DSyncDeps = {
  readonly state: { readonly tiles: ReadonlyMap<string, Tile> };
  readonly sceneOrigin: { camX: number; camY: number };
  readonly tileVisibilityStateAt: (x: number, y: number, tile?: Tile) => TileVisibilityState;
  readonly cornerYAt: (x: number, y: number) => number;
  /** Tests pass a highlight; the map reads the open picker's. */
  readonly highlight?: RefineryPickerHighlight | undefined;
  /** Tests pass a clock; the map uses performance time. */
  readonly nowMs?: number;
};

export type RefineryHighlight3D = {
  readonly sync: (deps: RefineryHighlight3DSyncDeps) => number;
  readonly dispose: () => void;
  /** Inspection for tests: the tint plates, the thin edges and the thick pick frames. */
  readonly meshes: { readonly reach: InstancedMesh; readonly marks: InstancedMesh; readonly edges: InstancedMesh; readonly picks: InstancedMesh };
};

export const createRefineryHighlight3D = (scene: Scene): RefineryHighlight3D => {
  const plate = new PlaneGeometry(0.94, 0.94);
  plate.rotateX(-Math.PI * 0.5);
  const thinFrame = squareFrameGeometry(0.94, 0.045);
  const thickFrame = squareFrameGeometry(1.0, 0.13);
  // Depth-tested, so models stay in front.
  const layer = (name: string, geometry: BufferGeometry, opacity: number, renderOrder: number): InstancedMesh => {
    const material = new MeshBasicMaterial({ toneMapped: false, transparent: true, opacity, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new InstancedMesh(geometry, material, MAX_REFINERY_HIGHLIGHT_TILES);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.count = 0;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  };
  const reach = layer("refinery-picker-reach", plate, REFINERY_HIGHLIGHT_COLORS.reach.alpha * 1.6, 13);
  const marks = layer("refinery-picker-highlight", plate, 0.55, 13);
  const edges = layer("refinery-picker-edges", thinFrame, 0.9, 14);
  const picks = layer("refinery-picker-pick-frame", thickFrame, 1, 15);
  const matrix = new Matrix4(), color = new Color();
  const finish = (mesh: InstancedMesh, count: number): void => {
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  const put = (mesh: InstancedMesh, index: number, x: number, y: number, z: number, hex: string): void => {
    matrix.makeTranslation(x, y, z);
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, color.set(hex));
  };
  return {
    meshes: { reach, marks, edges, picks },
    sync: (deps) => {
      const highlight = deps.highlight ?? refineryPickerHighlight();
      let reachCount = 0, markCount = 0, edgeCount = 0, pickCount = 0;
      for (const [key, tone] of highlight ?? []) {
        if (reachCount + markCount >= MAX_REFINERY_HIGHLIGHT_TILES) break;
        const [x, y] = key.split(",").map(Number) as [number, number];
        if (deps.tileVisibilityStateAt(x, y, deps.state.tiles.get(key)) === "unexplored") continue;
        const px = toroidDelta(deps.sceneOrigin.camX, x, WORLD_WIDTH) + 0.5;
        const py = tileCornerMeanY(deps.cornerYAt, x, y) + RISE_ABOVE_HEIGHTFIELD;
        const pz = toroidDelta(deps.sceneOrigin.camY, y, WORLD_HEIGHT) + 0.5;
        const colors = REFINERY_HIGHLIGHT_COLORS[tone];
        if (tone === "reach") {
          put(reach, reachCount++, px, py, pz, colors.fill);
          continue;
        }
        put(marks, markCount++, px, py, pz, colors.fill);
        if (isPick(tone)) put(picks, pickCount++, px, py + FRAME_RISE, pz, colors.edge);
        else put(edges, edgeCount++, px, py + FRAME_RISE, pz, colors.edge);
      }
      const now = deps.nowMs ?? (typeof performance !== "undefined" ? performance.now() : Date.now());
      (picks.material as MeshBasicMaterial).opacity = 0.7 + 0.3 * Math.sin((now / PULSE_PERIOD_MS) * Math.PI * 2);
      finish(reach, reachCount);
      finish(marks, markCount);
      finish(edges, edgeCount);
      finish(picks, pickCount);
      return reachCount + markCount;
    },
    dispose: () => {
      for (const mesh of [reach, marks, edges, picks]) { scene.remove(mesh); mesh.dispose(); (mesh.material as MeshBasicMaterial).dispose(); }
      for (const geometry of [plate, thinFrame, thickFrame]) geometry.dispose();
    }
  };
};
