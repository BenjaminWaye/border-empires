import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3, type Material, type Scene } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Grid } from "../rules/hex.js";
import { centreOf, hash, HEX } from "./layout.js";
import type { TerrainView } from "./terrain.js";

/** Hexes where each kind of life shows. */
export type Habitat = { readonly birds: readonly number[]; readonly songbirds: readonly number[]; readonly elders: readonly number[]; readonly herds: readonly number[]; readonly flowers: readonly number[]; readonly fish: readonly number[]; readonly reefs: readonly number[] };
export type WildlifeView = { readonly set: (next: Habitat) => void; readonly update: (nowMs: number) => void };

const SONG = ["#ff6b5e", "#ffd24a", "#5ec8ff", "#ff9ad5"].map((color) => new Color(color));
const PALE = new Color("#fbf4e2");
const BLOOMS = ["#ffd24a", "#ff7fb0", "#ffffff", "#b58cff"].map((color) => new Color(color));
const REEF = ["#ff8a6b", "#ff6fa3", "#ffc65c", "#b58cff"].map((color) => new Color(color));
/** Multiplies a green crown into autumn gold. */
const GOLD = new Color(2, 1.15, 0.7);
const FLOWERS_EACH = 46;
const LEAP_S = 1.5;

export const paint = (geometry: BufferGeometry, color: string): BufferGeometry => {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  plain.deleteAttribute("uv");
  const { r, g, b } = new Color(color);
  const n = plain.getAttribute("position").count;
  plain.setAttribute("color", new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [r, g, b]).flat()), 3));
  return plain;
};
export const wing = (side: 1 | -1): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, -0.05, 0.17 * side, 0.02, 0.03, 0, 0, 0.06]), 3));
  geometry.computeVertexNormals();
  return geometry;
};
export const grazer = (): BufferGeometry => mergeGeometries([
  new BoxGeometry(0.09, 0.08, 0.17).translate(0, 0.12, 0),
  new BoxGeometry(0.05, 0.06, 0.07).translate(0, 0.17, 0.11),
  ...[-0.03, 0.03].flatMap((x) => [-0.06, 0.06].map((z) => new BoxGeometry(0.02, 0.09, 0.02).translate(x, 0.045, z)))
]);
/** An ancient tree, about four times the height of the wood around it. */
/** Old trees come in three shapes: a broad oak, a tall cedar in tiers, and a leaning tree with a gap in its crown. Each crown is many small clumps, so no two look alike once turned. */
const crown = (clumps: readonly (readonly [number, number, number, number])[], greens: readonly string[]): BufferGeometry[] =>
  clumps.map(([x, y, z, r], i) => paint(new IcosahedronGeometry(r, 1).scale(1.1, 0.72, 1.1).rotateY(i * 1.3).translate(x, y, z), greens[i % greens.length] ?? "#5f8f34"));
const trunk = (height: number, lean = 0): BufferGeometry => paint(new CylinderGeometry(0.05, 0.15, height, 7).rotateZ(lean).translate(-Math.sin(lean) * height * 0.5, height * 0.5, 0), "#6b4a30");
const GREENS = ["#5f8f34", "#7aa83f", "#517f2e", "#86b548"];
export const ELDERS: readonly (() => BufferGeometry)[] = [
  () => mergeGeometries([trunk(1.25), ...crown([[0, 1.45, 0, 0.42], [0.46, 1.25, 0.12, 0.33], [-0.44, 1.3, -0.14, 0.34], [0.1, 1.24, 0.46, 0.31], [-0.14, 1.28, -0.46, 0.32], [0.24, 1.7, -0.1, 0.29], [-0.2, 1.66, 0.16, 0.3]], GREENS)]),
  () => mergeGeometries([trunk(1.7), ...[0.62, 0.5, 0.38, 0.24].map((r, i) => paint(new ConeGeometry(r, 0.5, 8).rotateY(i * 0.7).translate(0, 0.85 + i * 0.4, 0), GREENS[(i + 2) % 4] ?? "#5f8f34"))]),
  () => mergeGeometries([trunk(1.4, 0.2), ...crown([[-0.3, 1.5, 0, 0.38], [-0.68, 1.3, 0.14, 0.27], [0.12, 1.22, -0.2, 0.3], [-0.1, 1.72, 0.2, 0.24], [0.42, 1.02, 0.1, 0.22]], ["#8a9f3c", "#6f9438", "#a3b14c"])])
];
export const elderTree = (): BufferGeometry => (ELDERS[0] ?? (() => new BufferGeometry()))();
export const fishBody = (): BufferGeometry => mergeGeometries([
  new SphereGeometry(0.14, 10, 8).scale(0.75, 0.85, 2.3).toNonIndexed(),
  new ConeGeometry(0.17, 0.2, 4).rotateX(Math.PI / 2).scale(1, 0.25, 1).translate(0, 0, -0.38).toNonIndexed(),
  new ConeGeometry(0.06, 0.16, 4).translate(0, 0.16, 0).toNonIndexed()
]);

export const createWildlife = (scene: Scene, grid: Grid, terrain: TerrainView): WildlifeView => {
  const pool = (geometry: BufferGeometry, material: Material, most: number, shadow = false): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, most);
    mesh.frustumCulled = false;
    mesh.castShadow = shadow;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };
  const feather = new MeshLambertMaterial({ side: DoubleSide, emissive: "#4a4336" });
  const wings = ([1, -1] as const).map((side) => pool(wing(side), feather, 480));
  const herd = pool(grazer(), new MeshLambertMaterial({ color: "#8a5a34" }), 320, true);
  const elderBark = new MeshLambertMaterial({ vertexColors: true });
  const elders = ELDERS.map((shape) => pool(shape(), elderBark, 120, true));
  const flowers = pool(new IcosahedronGeometry(0.045, 0), new MeshLambertMaterial({ emissive: "#3a3030" }), 4600);
  const fish = pool(fishBody(), new MeshLambertMaterial({ color: "#c7d8e2", emissive: "#23313a" }), 80, true);
  const coral = pool(mergeGeometries([new ConeGeometry(0.09, 0.34, 5).toNonIndexed(), new IcosahedronGeometry(0.1, 0).translate(0.13, -0.04, 0.05), new ConeGeometry(0.05, 0.26, 4).translate(-0.1, 0, 0.07).toNonIndexed()]), new MeshLambertMaterial({ emissive: "#5a2a30" }), 600);
  let life: Habitat = { birds: [], songbirds: [], elders: [], herds: [], flowers: [], fish: [], reefs: [] };
  const matrix = new Matrix4();
  const at = new Vector3();
  const size = new Vector3();
  const shade = new Color();
  const one = new Vector3(1, 1, 1);
  const turn = new Quaternion();
  const tilt = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const ahead = new Vector3(0, 0, 1);
  const side = new Vector3(1, 0, 0);
  const place = (mesh: InstancedMesh, scale: Vector3 = one): boolean => {
    if (mesh.count >= mesh.instanceMatrix.count) return false;
    mesh.setMatrixAt(mesh.count, matrix.compose(at, turn, scale));
    mesh.count += 1;
    return true;
  };
  const flock = (hexes: readonly number[], each: number, scale: number, colors: readonly Color[], t: number): void => {
    for (const hex of hexes) for (let i = 0; i < each; i += 1) {
      const c = centreOf(grid, hex);
      const angle = t * 0.55 + i * 0.32 + hash(hex) * 6;
      const r = 0.9 + hash(hex * 9 + i) * 0.8;
      at.set(c.x + Math.cos(angle) * r, 1.5 + hash(hex * 9 + i, 1) * 0.6 + Math.sin(t * 0.9 + i) * 0.1, c.z + Math.sin(angle) * r);
      const beat = Math.sin(t * 9 + i * 2) * 0.7;
      const color = colors[(hex + i) % colors.length] ?? PALE;
      wings.forEach((mesh, which) => {
        turn.setFromAxisAngle(up, -angle).multiply(tilt.setFromAxisAngle(ahead, which === 0 ? beat : -beat));
        if (place(mesh, size.setScalar(scale))) mesh.setColorAt(mesh.count - 1, color);
      });
    }
  };
  const swim = (t: number): void => {
    for (const hex of life.fish) for (let i = 0; i < 3; i += 1) {
      const beat = t / LEAP_S + hash(hex * 3 + i, 11) * 4;
      const u = beat % 1;
      // Each fish leaps on one beat in three and is under water for the rest.
      if (Math.floor(beat) % 3 !== 0) continue;
      const c = centreOf(grid, hex);
      const heading = hash(hex * 3 + i, 12 + Math.floor(beat / 3) % 5) * 6.28;
      const along = (u - 0.5) * 1.3;
      at.set(c.x + Math.sin(heading) * along, -0.3 + Math.sin(u * Math.PI) * 0.8, c.z + Math.cos(heading) * along);
      turn.setFromAxisAngle(up, heading).multiply(tilt.setFromAxisAngle(side, (u - 0.5) * 1.9));
      place(fish, size.setScalar(1.25));
    }
  };
  /** Trees and flowers stand still, so they are laid out only when the ground or the habitat may have changed. */
  const plant = (): void => {
    for (const mesh of elders) mesh.count = 0;
    flowers.count = 0;
    coral.count = 0;
    for (const hex of life.elders) {
      const c = centreOf(grid, hex);
      const x = c.x + (hash(hex, 21) - 0.5) * 0.7;
      const z = c.z + (hash(hex, 22) - 0.5) * 0.7;
      at.set(x, terrain.heightAt(x, z, hex) - 0.05, z);
      turn.setFromAxisAngle(up, hash(hex, 23) * 6.28);
      const mesh = elders[Math.floor(hash(hex, 31) * elders.length)];
      if (!mesh || !place(mesh, size.setScalar(0.8 + hash(hex, 24) * 0.55))) continue;
      // A few have begun to turn gold; the rest differ a little in how deep a green they are.
      mesh.setColorAt(mesh.count - 1, hash(hex, 32) < 0.18 ? GOLD : shade.setScalar(0.82 + hash(hex, 33) * 0.32));
    }
    for (const hex of life.flowers) for (let i = 0; i < FLOWERS_EACH; i += 1) {
      const c = centreOf(grid, hex);
      const drift = hash(hex * 50 + Math.floor(i / 8), 25) * 6.28;
      const x = c.x + Math.cos(drift) * HEX * 0.5 + (hash(hex * 50 + i, 26) - 0.5) * 0.7;
      const z = c.z + Math.sin(drift) * HEX * 0.5 + (hash(hex * 50 + i, 27) - 0.5) * 0.7;
      at.set(x, terrain.heightAt(x, z, hex) + 0.05, z);
      if (place(flowers, size.setScalar(0.8 + hash(hex * 50 + i, 28) * 0.7))) flowers.setColorAt(flowers.count - 1, BLOOMS[(hex + Math.floor(i / 8)) % BLOOMS.length] ?? PALE);
    }
    for (const hex of life.reefs) for (let i = 0; i < 16; i += 1) {
      const c = centreOf(grid, hex);
      const a = i * 2.4 + hash(hex) * 6;
      const r = Math.sqrt((i + 0.5) / 16) * HEX * 0.72;
      at.set(c.x + Math.cos(a) * r, -0.16 + hash(hex * 20 + i, 29) * 0.08, c.z + Math.sin(a) * r);
      turn.setFromAxisAngle(up, a);
      if (place(coral, size.setScalar(1 + hash(hex * 20 + i, 30) * 0.7))) coral.setColorAt(coral.count - 1, REEF[i % REEF.length] ?? PALE);
    }
    for (const mesh of [...elders, flowers, coral]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  };
  let plantUntil = 0;
  return {
    set: (next) => { life = next; plantUntil = performance.now() + 3000; },
    update: (nowMs) => {
      const t = nowMs / 1000;
      for (const mesh of [...wings, herd, fish]) mesh.count = 0;
      flock(life.birds, 7, 1, [PALE], t);
      flock(life.songbirds, 6, 1.25, SONG, t * 1.2);
      swim(t);
      for (const hex of life.herds) for (let i = 0; i < 4; i += 1) {
        const c = centreOf(grid, hex);
        const a = hash(hex * 5 + i, 3) * 6.28 + Math.sin(t * 0.11 + i * 2 + hex) * 0.5;
        const r = 0.65 + hash(hex * 5 + i, 4) * 0.5;
        const x = c.x + Math.cos(a) * r;
        const z = c.z + Math.sin(a) * r;
        at.set(x, terrain.heightAt(Math.round(x * 20) / 20, Math.round(z * 20) / 20, hex), z);
        turn.setFromAxisAngle(up, -a + Math.sin(t * 0.3 + i));
        place(herd, size.setScalar(1.15));
      }
      for (const mesh of [...wings, herd, fish]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
      if (nowMs < plantUntil) plant();
    }
  };
};
