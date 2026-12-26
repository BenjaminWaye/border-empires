import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Mesh, MeshStandardMaterial, RepeatWrapping, type Scene } from "three";
import { neighbours, type Grid } from "../rules/hex.js";
import { centreOf, corner, HEX, hash, mapWidth, SEA_LEVEL, wrapDelta } from "./layout.js";

const DETAIL = 7;
const BLEND = HEX * 1.5;
// Trees, pieces and border points on a full map come to about 25,000.
const MAX_SPOTS = 40_000;

/** What one hex looks like. The surface blends these across borders and eases towards new values. */
export type Ground = { height: number; water: number; green: number; frost: number; damp: number; flat: number };

export type TerrainView = {
  readonly setTarget: (hex: number, ground: Ground, instant?: boolean) => void;
  readonly heightAt: (x: number, z: number, hex: number) => number;
  readonly update: (dt: number, nowMs: number) => boolean;
  readonly mesh: Mesh;
};

const RUST_LOW = new Color("#7a3a24");
const RUST_HIGH = new Color("#c9784a");
const BASIN = new Color("#4d2a22");
const GREEN_LOW = new Color("#4d7a35");
const GREEN_HIGH = new Color("#86a651");
const FROST = new Color("#e8f1f5");
const SAND = new Color("#c9a877");
const SEABED = new Color("#24464a");

const noise = (x: number, z: number): number =>
  0.5 * Math.sin(x * 1.31 + Math.sin(z * 0.93) * 1.4) * Math.cos(z * 1.17 + x * 0.41) + 0.3 * Math.sin(x * 2.9 + z * 2.3) * Math.sin(z * 3.1 - x * 1.7) + 0.2 * Math.sin(x * 6.1 - z * 5.2);

const rippleTexture = (): CanvasTexture => {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const image = ctx.createImageData(size, size);
    const turn = (Math.PI * 2) / size;
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      const nx = Math.cos((x * 3 + y * 2) * turn) * 0.5 + Math.cos((x * 7 - y * 4) * turn) * 0.3;
      const ny = Math.sin((y * 4 + x * 2) * turn) * 0.5 + Math.sin((y * 6 - x * 5) * turn) * 0.3;
      image.data.set([128 + nx * 70, 128 + ny * 70, 235, 255], (y * size + x) * 4);
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
};

type Influence = { readonly hexes: readonly number[]; readonly weights: readonly number[] };

export const createTerrain = (scene: Scene, grid: Grid): TerrainView => {
  const count = grid.width * grid.height;
  const width = mapWidth(grid);
  const blank = (): Ground => ({ height: 0.2, water: 0, green: 0, frost: 0, damp: 0, flat: 0 });
  const now = Array.from({ length: count }, blank);
  const target = Array.from({ length: count }, blank);
  let moving = true;

  // Every point is shaped by its own hex and that hex's neighbours.
  const influenceAt = (x: number, z: number, hex: number): Influence => {
    const hexes: number[] = [];
    const weights: number[] = [];
    for (const n of [hex, ...neighbours(grid, hex)]) {
      const at = centreOf(grid, n);
      const reach = 1 - Math.hypot(wrapDelta(at.x - x, width), at.z - z) / BLEND;
      if (reach > 0) { hexes.push(n); weights.push(reach * reach * reach); }
    }
    const total = weights.reduce((sum, w) => sum + w, 0);
    return { hexes, weights: weights.map((w) => w / total) };
  };
  const mix = (at: Influence, key: keyof Ground): number => at.hexes.reduce((sum, hex, i) => sum + (now[hex]?.[key] ?? 0) * (at.weights[i] ?? 0), 0);
  // The relief repeats across the seam, so the two map edges meet.
  const relief = (x: number, z: number): number => { const turn = (x / width) * Math.PI * 2; return noise(Math.cos(turn) * 8.4 + z * 0.3, Math.sin(turn) * 8.4 + z); };

  const xs: number[] = [];
  const zs: number[] = [];
  const influences: Influence[] = [];
  const index: number[] = [];
  const seen = new Map<string, number>();
  const vertex = (x: number, z: number, hex: number): number => {
    const key = `${Math.round(x * 500)},${Math.round(z * 500)}`;
    const known = seen.get(key);
    if (known !== undefined) return known;
    seen.set(key, xs.length);
    xs.push(x); zs.push(z); influences.push(influenceAt(x, z, hex));
    return xs.length - 1;
  };
  for (let hex = 0; hex < count; hex += 1) {
    const at = centreOf(grid, hex);
    for (let side = 0; side < 6; side += 1) {
      const a = corner(side);
      const b = corner(side + 1);
      const point = (i: number, j: number): number => vertex(at.x + (a.x * i + b.x * j) / DETAIL, at.z + (a.z * i + b.z * j) / DETAIL, hex);
      for (let i = 0; i < DETAIL; i += 1) for (let j = 0; i + j < DETAIL; j += 1) {
        index.push(point(i, j), point(i, j + 1), point(i + 1, j));
        if (i + j < DETAIL - 1) index.push(point(i + 1, j), point(i, j + 1), point(i + 1, j + 1));
      }
    }
  }
  const total = xs.length;
  const reliefs = xs.map((x, i) => relief(x, zs[i] ?? 0));
  const grain = xs.map((_, i) => hash(i));
  const land = new Float32Array(total * 3);
  const colour = new Float32Array(total * 3);
  const sea = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  for (let i = 0; i < total; i += 1) { uv[i * 2] = (xs[i] ?? 0) / width * 14; uv[i * 2 + 1] = (zs[i] ?? 0) * 0.27; }

  const landGeometry = new BufferGeometry();
  landGeometry.setIndex(index);
  landGeometry.setAttribute("position", new BufferAttribute(land, 3));
  landGeometry.setAttribute("color", new BufferAttribute(colour, 3));
  const landMesh = new Mesh(landGeometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  landMesh.receiveShadow = true;
  landMesh.castShadow = true;

  const seaGeometry = new BufferGeometry();
  // Only triangles touching water are drawn, so no sea shows past the edge of dry land.
  const wetIndex = new Uint32Array(index.length);
  const wet = new Uint8Array(total);
  seaGeometry.setIndex(new BufferAttribute(wetIndex, 1));
  seaGeometry.setAttribute("position", new BufferAttribute(sea, 3));
  seaGeometry.setAttribute("uv", new BufferAttribute(uv, 2));
  const up = new Float32Array(total * 3);
  for (let i = 0; i < total; i += 1) up[i * 3 + 1] = 1;
  seaGeometry.setAttribute("normal", new BufferAttribute(up, 3));
  const ripples = rippleTexture();
  const seaMaterial = new MeshStandardMaterial({ color: "#1c7f9c", roughness: 0.38, metalness: 0.05, transparent: true, opacity: 0.86, normalMap: ripples, envMapIntensity: 0.9 });
  seaMaterial.normalScale.set(0.13, 0.13);
  const seaMesh = new Mesh(seaGeometry, seaMaterial);
  seaMesh.receiveShadow = true;
  for (const mesh of [landMesh, seaMesh]) mesh.frustumCulled = false;
  scene.add(landMesh, seaMesh);

  const surface = (at: Influence, bump: number): number => mix(at, "height") + bump * 0.22 * (1 - mix(at, "flat"));
  const spots = new Map<number, { at: Influence; bump: number }>();
  const shade = new Color();
  const meadow = new Color();
  const rebuild = (): void => {
    for (let i = 0; i < total; i += 1) {
      const at = influences[i];
      if (!at) continue;
      const bump = reliefs[i] ?? 0;
      const speck = (grain[i] ?? 0.5) - 0.5;
      const y = surface(at, bump);
      const water = mix(at, "water");
      wet[i] = water > 0.01 ? 1 : 0;
      const level = SEA_LEVEL - 1.1 * (1 - Math.min(1, water * 1.55));
      land.set([xs[i] ?? 0, y, zs[i] ?? 0], i * 3);
      sea.set([xs[i] ?? 0, level, zs[i] ?? 0], i * 3);
      shade.lerpColors(RUST_LOW, RUST_HIGH, Math.max(0, Math.min(1, 0.5 + bump * 0.75 + speck * 0.18)));
      shade.lerp(BASIN, mix(at, "damp") * 0.75);
      const green = Math.max(0, Math.min(1, mix(at, "green") * 1.5 + bump * 0.35 - 0.2 + speck * 0.05));
      if (green > 0) shade.lerp(meadow.lerpColors(GREEN_LOW, GREEN_HIGH, Math.max(0, Math.min(1, 0.5 + bump * 0.7 + speck * 0.25))), green * 0.9);
      const shore = y - level;
      if (water > 0.12 && shore < 0.22) shade.lerp(shore < -0.12 ? SEABED : SAND, shore < -0.12 ? Math.min(1, -shore * 2.2) : 0.75 * Math.min(1, (0.22 - shore) * 5));
      const frost = Math.max(0, Math.min(1, mix(at, "frost") * 1.7 - 0.25 + bump * 0.3));
      if (frost > 0) shade.lerp(FROST, frost);
      const lift = 1 + speck * 0.07;
      colour.set([shade.r * lift, shade.g * lift, shade.b * lift], i * 3);
    }
    for (const name of ["position", "color"] as const) { const attribute = landGeometry.getAttribute(name); attribute.needsUpdate = true; }
    let used = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a = 0, b = 0, c = 0] = [index[i], index[i + 1], index[i + 2]];
      if (wet[a] || wet[b] || wet[c]) { wetIndex[used] = a; wetIndex[used + 1] = b; wetIndex[used + 2] = c; used += 3; }
    }
    seaGeometry.setDrawRange(0, used);
    if (seaGeometry.index) seaGeometry.index.needsUpdate = true;
    seaGeometry.getAttribute("position").needsUpdate = true;
    landGeometry.computeVertexNormals();
  };

  return {
    mesh: landMesh,
    setTarget: (hex, ground, instant = false) => {
      target[hex] = ground;
      if (instant) now[hex] = { ...ground };
      moving = true;
    },
    heightAt: (x, z, hex) => {
      // Asked every frame for every tree while the ground moves, so the fixed part is kept.
      const key = Math.round(x * 200) * 20_000 + Math.round(z * 200);
      let spot = spots.get(key);
      if (!spot) {
        if (spots.size > MAX_SPOTS) spots.clear();
        spots.set(key, (spot = { at: influenceAt(x, z, hex), bump: relief(x, z) }));
      }
      return Math.max(surface(spot.at, spot.bump), SEA_LEVEL);
    },
    update: (dt, nowMs) => {
      ripples.offset.set((nowMs * 0.000012) % 1, (nowMs * 0.000019) % 1);
      if (!moving) return false;
      const step = 1 - Math.exp(-dt * 2.4);
      let far = 0;
      for (let hex = 0; hex < count; hex += 1) {
        const a = now[hex];
        const b = target[hex];
        if (!a || !b) continue;
        for (const key of ["height", "water", "green", "frost", "damp", "flat"] as const) {
          const gap = b[key] - a[key];
          far = Math.max(far, Math.abs(gap));
          a[key] = Math.abs(gap) < 0.002 ? b[key] : a[key] + gap * step;
        }
      }
      if (far < 0.002) moving = false;
      rebuild();
      return true;
    }
  };
};
