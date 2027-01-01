import { Color, InstancedMesh, Matrix4, type MeshStandardMaterial, Quaternion, Vector3, type Scene, type Texture } from "three";
import { createLeafGeometry, createPineGeometry, createSpruceGeometry } from "@client/client-map-3d-trees/client-map-3d-tree-models.js";
import { createTreeMaterial, driveTreeWind } from "@client/client-map-3d-trees/client-map-3d-tree-material.js";
import type { Grid } from "../rules/hex.js";
import { centreOf, clamp01, hash, HEX } from "./layout.js";
import { createFinishes, createModel, type ModelId } from "./models.js";
import type { TerrainView } from "./terrain.js";

const MODEL_IDS: readonly ModelId[] = ["camp", "city0", "city1", "city2", "city3", "levee", "pier", "path", "glade", "lighthouse", "fountain", "treehouse", "pavilion", "crane", "windmill", "reactor", "solar", "greenhouse", "mine", "lab", "market", "tower", "worldtree", "arch", "seacrown"];
const MAX_EACH = 90;
const MAX_STONES = 700;
const roomFor = (id: ModelId): number => (id === "path" ? MAX_STONES : MAX_EACH);
const TREES = 34;
const MAX_TREES = 216 * TREES;

/** One thing standing on a hex. `bornAt` starts its construction or growth. */
export type Standing = { readonly hex: number; readonly what: ModelId | "forest"; readonly color: string; readonly bornAt: number; readonly lush?: boolean; /** The most valuable buildings stand larger. */ readonly grand?: boolean; /** Which way it faces, for things that join two hexes. */ readonly turn?: number; /** Steps away from the middle of the hex. */ readonly shift?: readonly [number, number]; /** A clearing deep inside a wood. */ readonly open?: boolean };

export type PiecesView = { /** Lamps and windows burn brighter in the dark; 0 is day. */ readonly night: (dark: number) => void; readonly set: (standing: readonly Standing[]) => void; readonly update: (nowMs: number, groundMoved: boolean) => void };

/** The middle green of a broad-leaved tree. */
const LEAF = new Color("#567533");
const BUILD_MS = 1100;
const GROW_MS = 2600;
const settle = (t: number): number => { const u = clamp01(t); return u >= 1 ? 1 : 1 + 1.6 * (u - 1) ** 3 + 0.6 * (u - 1) ** 2; };

export const createPieces = (scene: Scene, grid: Grid, terrain: TerrainView, environment: Texture): PiecesView => {
  const finishes = createFinishes(environment);
  const pools = new Map(MODEL_IDS.map((id) => [id, createModel(id).parts.map(({ finish, geometry }) => {
    const mesh = new InstancedMesh(geometry, finishes[finish], roomFor(id));
    mesh.castShadow = finish !== "glass";
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = finish === "glass" ? 3 : 0;
    scene.add(mesh);
    return { mesh, tinted: finish === "accent" };
  })] as const));
  const bark = createTreeMaterial();
  const species = [createPineGeometry(), createSpruceGeometry(), createLeafGeometry()].map((geometry) => {
    const mesh = new InstancedMesh(geometry, bark, MAX_TREES);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    driveTreeWind(mesh);
    scene.add(mesh);
    return mesh;
  });

  let standing: readonly Standing[] = [];
  let busyUntil = 0;
  let stale = true;
  const matrix = new Matrix4();
  const spin = new Quaternion();
  const at = new Vector3();
  const size = new Vector3();
  const up = new Vector3(0, 1, 0);
  const tint = new Color();

  /** Each House's broad-leaved trees flower in its own colour, so its woods can be told from its neighbour's. */
  const petals = new Color();
  const bloom = (color: string, share: number): Color => {
    petals.set(color);
    // The tint multiplies the leaves' own green, so that green is divided out first.
    petals.setRGB(petals.r / LEAF.r, petals.g / LEAF.g, petals.b / LEAF.b).multiplyScalar(0.42);
    return tint.setScalar(1).lerp(petals, share);
  };
  const layout = (nowMs: number): void => {
    for (const pool of pools.values()) for (const { mesh } of pool) mesh.count = 0;
    for (const mesh of species) mesh.count = 0;
    for (const { hex, what, color, bornAt, lush, grand, turn, shift, open } of standing) {
      const age = nowMs - bornAt;
      if (age < 0) continue;
      const centre = centreOf(grid, hex);
      if (what === "forest") {
        for (let i = 0; i < TREES; i += 1) {
          // A sunflower spread fills the hex evenly without looking planted in rows.
          const r = Math.sqrt((i + 0.6) / TREES) * HEX * 0.8;
          if (open && r < 0.62) continue;
          const a = i * 2.39996 + hash(hex) * 6;
          const x = centre.x + Math.cos(a) * r + (hash(hex * 40 + i, 1) - 0.5) * 0.18;
          const z = centre.z + Math.sin(a) * r + (hash(hex * 40 + i, 2) - 0.5) * 0.18;
          const grown = settle((age - hash(hex * 40 + i, 3) * GROW_MS * 0.6) / (GROW_MS * 0.4));
          if (grown <= 0.01) continue;
          const leafy = hash(hex * 40 + i, 4) < 0.45;
          const mesh = species[leafy ? 2 : hash(hex * 40 + i, 5) < 0.5 ? 0 : 1];
          if (!mesh || mesh.count >= MAX_TREES) continue;
          const scale = grown * (lush ? 1.4 : 1) * (0.95 + hash(hex * 40 + i, 6) * 0.6);
          matrix.compose(at.set(x, terrain.heightAt(x, z, hex) - 0.02, z), spin.setFromAxisAngle(up, hash(hex * 40 + i, 7) * 6.28), size.setScalar(scale));
          mesh.setMatrixAt(mesh.count, matrix);
          mesh.setColorAt(mesh.count, bloom(color, leafy ? (hash(hex * 40 + i, 10) < (lush ? 0.75 : 0.5) ? 0.75 : 0.1) : 0).multiplyScalar(0.85 + hash(hex * 40 + i, 8) * 0.3));
          mesh.count += 1;
        }
        continue;
      }
      const raised = settle(age / BUILD_MS);
      if (raised <= 0) continue;
      if (shift) { centre.x += shift[0]; centre.z += shift[1]; }
      const y = terrain.heightAt(centre.x, centre.z, hex);
      matrix.compose(at.set(centre.x, y - 0.01, centre.z), spin.setFromAxisAngle(up, turn ?? (what === "camp" ? 0.5 : what === "levee" ? 0 : Math.floor(hash(hex, 9) * 6) * (Math.PI / 3))), size.set(0.9 + raised * 0.1, raised, 0.9 + raised * 0.1).multiplyScalar(what === "camp" || what === "levee" ? 1 : grand ? 1.5 : 1.12));
      for (const { mesh, tinted } of pools.get(what) ?? []) {
        if (mesh.count >= roomFor(what)) continue;
        mesh.setMatrixAt(mesh.count, matrix);
        if (tinted) mesh.setColorAt(mesh.count, tint.set(color));
        mesh.count += 1;
      }
    }
    for (const mesh of [...[...pools.values()].flat().map((entry) => entry.mesh), ...species]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };

  const glow = finishes.glow as MeshStandardMaterial;
  return {
    night: (dark) => { glow.emissiveIntensity = 1.3 + dark * 2.6; },
    set: (next) => { standing = next; stale = true; busyUntil = Math.max(0, ...next.map((entry) => entry.bornAt)) + GROW_MS; },
    update: (nowMs, groundMoved) => { if (stale || groundMoved || nowMs < busyUntil) { layout(nowMs); stale = nowMs < busyUntil; } }
  };
};
