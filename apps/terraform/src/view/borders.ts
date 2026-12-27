import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, type Scene } from "three";
import { neighbourSlots, type Grid } from "../rules/hex.js";
import { centreOf, corner, EDGE_OF_SLOT, HEX } from "./layout.js";
import type { TerrainView } from "./terrain.js";

type Ribbon = { readonly hexes: Iterable<number>; readonly color: string; readonly same: (a: number, b: number) => boolean; readonly width: number; readonly inset: number; readonly lift: number };

export type BordersView = {
  /** Redraws every line that lies on the ground. */
  readonly draw: (layers: { owners: readonly number[]; colors: readonly string[]; reach: ReadonlySet<number> | undefined; allowed: ReadonlySet<number> | undefined; /** Colour of the allowed hexes, when it isn't the usual one. */ glow?: string | undefined; selected: number; doomed: readonly number[] }) => void;
};

const STEPS = 5;

export const createBorders = (scene: Scene, grid: Grid, terrain: TerrainView): BordersView => {
  const group = new Group();
  scene.add(group);
  const clear = (): void => { for (const child of [...group.children]) { group.remove(child); if (child instanceof Mesh) { child.geometry.dispose(); (child.material as MeshBasicMaterial).dispose(); } } };

  const ribbons = (list: readonly Ribbon[], opacity: number): void => {
    const position: number[] = [];
    const colour: number[] = [];
    const index: number[] = [];
    const tint = new Color();
    for (const ribbon of list) {
      tint.set(ribbon.color);
      for (const hex of ribbon.hexes) {
        const at = centreOf(grid, hex);
        const slots = neighbourSlots(grid, hex);
        const open = slots.map((n) => n < 0 || !ribbon.same(hex, n));
        const openEdge = (edge: number): boolean => open[EDGE_OF_SLOT.findIndex((e) => e === (edge + 6) % 6)] ?? false;
        for (let edge = 0; edge < 6; edge += 1) {
          if (!openEdge(edge)) continue;
          const outer = HEX - ribbon.inset;
          const inner = outer - ribbon.width;
          // Where the next edge isn't drawn, the ribbon runs straight on into the neighbouring hex.
          const from = openEdge(edge - 1) ? 0 : -ribbon.inset / HEX;
          const to = openEdge(edge + 1) ? 1 : 1 + ribbon.inset / HEX;
          for (let step = 0; step <= STEPS; step += 1) {
            const t = from + ((to - from) * step) / STEPS;
            for (const size of [outer, inner]) {
              const a = corner(edge, size);
              const b = corner(edge + 1, size);
              const x = at.x + a.x + (b.x - a.x) * t;
              const z = at.z + a.z + (b.z - a.z) * t;
              position.push(x, terrain.heightAt(x, z, hex) + ribbon.lift, z);
              colour.push(tint.r, tint.g, tint.b);
            }
            if (step > 0) { const n = position.length / 3; index.push(n - 4, n - 3, n - 2, n - 3, n - 1, n - 2); }
          }
        }
      }
    }
    if (index.length === 0) return;
    const geometry = new BufferGeometry();
    geometry.setIndex(index);
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(colour), 3));
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false, side: DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    group.add(mesh);
  };

  return {
    draw: ({ owners, colors, reach, allowed, glow, selected, doomed }) => {
      clear();
      const every = owners.map((_, i) => i);
      ribbons([{ hexes: every, color: "#1b0d08", same: () => false, width: 0.025, inset: 0, lift: 0.012 }], 0.3);
      if (reach) ribbons([{ hexes: reach, color: "#ffffff", same: (_, b) => reach.has(b), width: 0.08, inset: 0.02, lift: 0.03 }], 0.8);
      ribbons(every.filter((i) => (owners[i] ?? -1) >= 0).map((i) => ({ hexes: [i], color: colors[owners[i] ?? 0] ?? "#fff", same: (a: number, b: number) => owners[a] === owners[b], width: 0.13, inset: 0.05, lift: 0.035 })), 0.95);
      if (doomed.length) ribbons([{ hexes: doomed, color: "#52c8f5", same: () => false, width: 0.09, inset: 0.32, lift: 0.04 }], 0.9);
      if (allowed) ribbons([{ hexes: allowed, color: glow ?? "#7fe8ff", same: () => false, width: 0.16, inset: 0.2, lift: 0.045 }], 0.85);
      if (selected >= 0) ribbons([{ hexes: [selected], color: "#ffffff", same: () => false, width: 0.16, inset: 0.02, lift: 0.05 }], 1);
    }
  };
};
