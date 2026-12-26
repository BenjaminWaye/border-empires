import { BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type Scene } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Grid } from "../rules/hex.js";
import { centreOf, hash } from "./layout.js";
import type { TerrainView } from "./terrain.js";

const BIRDS_EACH = 7;
const HERD_EACH = 4;
const MAX_BIRDS = 420;
const MAX_HERD = 260;

export type WildlifeView = { readonly set: (woods: readonly number[], meadows: readonly number[]) => void; readonly update: (nowMs: number) => void };

const wing = (side: 1 | -1): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, -0.05, 0.17 * side, 0.02, 0.03, 0, 0, 0.06]), 3));
  geometry.computeVertexNormals();
  return geometry;
};
const grazer = (): BufferGeometry => mergeGeometries([
  new BoxGeometry(0.09, 0.08, 0.17).translate(0, 0.12, 0),
  new BoxGeometry(0.05, 0.06, 0.07).translate(0, 0.17, 0.11),
  ...[-0.03, 0.03].flatMap((x) => [-0.06, 0.06].map((z) => new BoxGeometry(0.02, 0.09, 0.02).translate(x, 0.045, z)))
]);

/** Birds over upgraded forests and herds on open green land. */
export const createWildlife = (scene: Scene, grid: Grid, terrain: TerrainView): WildlifeView => {
  const feather = new MeshLambertMaterial({ color: "#fbf4e2", side: DoubleSide, emissive: "#6b6252" });
  const wings = ([1, -1] as const).map((side) => new InstancedMesh(wing(side), feather, MAX_BIRDS));
  const herd = new InstancedMesh(grazer(), new MeshLambertMaterial({ color: "#8a5a34" }), MAX_HERD);
  herd.castShadow = true;
  for (const mesh of [...wings, herd]) { mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh); }
  let woods: readonly number[] = [];
  let meadows: readonly number[] = [];
  const matrix = new Matrix4();
  const at = new Vector3();
  const one = new Vector3(1, 1, 1);
  const turn = new Quaternion();
  const flap = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const ahead = new Vector3(0, 0, 1);
  return {
    set: (nextWoods, nextMeadows) => { woods = nextWoods; meadows = nextMeadows; },
    update: (nowMs) => {
      const t = nowMs / 1000;
      let n = 0;
      for (const hex of woods) for (let i = 0; i < BIRDS_EACH && n < MAX_BIRDS; i += 1, n += 1) {
        const c = centreOf(grid, hex);
        const angle = t * 0.55 + i * 0.32 + hash(hex) * 6;
        const r = 1.1 + hash(hex * 9 + i) * 0.7;
        at.set(c.x + Math.cos(angle) * r, 1.55 + hash(hex * 9 + i, 1) * 0.5 + Math.sin(t * 0.9 + i) * 0.1, c.z + Math.sin(angle) * r);
        const beat = Math.sin(t * 9 + i * 2) * 0.7;
        wings.forEach((mesh, side) => {
          turn.setFromAxisAngle(up, -angle).multiply(flap.setFromAxisAngle(ahead, side === 0 ? beat : -beat));
          mesh.setMatrixAt(n, matrix.compose(at, turn, one));
        });
      }
      for (const mesh of wings) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; }
      let k = 0;
      for (const hex of meadows) for (let i = 0; i < HERD_EACH && k < MAX_HERD; i += 1, k += 1) {
        const c = centreOf(grid, hex);
        const a = hash(hex * 5 + i, 3) * 6.28 + Math.sin(t * 0.11 + i * 2 + hex) * 0.5;
        const r = 0.65 + hash(hex * 5 + i, 4) * 0.5;
        const x = c.x + Math.cos(a) * r;
        const z = c.z + Math.sin(a) * r;
        herd.setMatrixAt(k, matrix.compose(at.set(x, terrain.heightAt(Math.round(x * 20) / 20, Math.round(z * 20) / 20, hex), z), turn.setFromAxisAngle(up, -a + Math.sin(t * 0.3 + i)), one));
      }
      herd.count = k;
      herd.instanceMatrix.needsUpdate = true;
    }
  };
};
