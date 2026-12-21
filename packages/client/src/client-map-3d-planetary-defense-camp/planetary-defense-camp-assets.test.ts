// Checks on the real checked-in camp models, read straight from the .glb
// JSON chunk (GLTFLoader cannot decode their JPEG textures under Node), so a
// re-bake that breaks the size, footprint or texture fails here rather than
// on a phone.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Box3, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { BoxGeometry } from "three";
import { describe, expect, it } from "vitest";
import { OUTPOST_PATROL_YARD } from "../client-planetary-defense-style.js";
import { FIST_CUTS_PATH, FIST_SILHOUETTE_PATH } from "../client-insurgent-insignia.js";
import { PLANETARY_DEFENSE_BANNER_HEIGHT, PLANETARY_DEFENSE_BANNER_OFFSET } from "./planetary-defense-camp-overlay.js";
import { campModelParts, PLANETARY_DEFENSE_BANNER_MODEL_URL, PLANETARY_DEFENSE_CAMP_MODEL_URL } from "./planetary-defense-camp-assets.js";

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), "../../public");

type GltfJson = {
  nodes: { mesh?: number; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices?: number; material?: number }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: unknown } }[];
  images?: { mimeType?: string }[];
};

const readGlb = (url: string): { json: GltfJson; bytes: number } => {
  const buf = readFileSync(resolve(PUBLIC, `.${url}`));
  const jsonLength = buf.readUInt32LE(12);
  return { json: JSON.parse(buf.subarray(20, 20 + jsonLength).toString("utf8")) as GltfJson, bytes: buf.byteLength };
};

const summarise = (json: GltfJson): { triangles: number; bounds: Box3 } => {
  let triangles = 0;
  const bounds = new Box3();
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    const m = new Matrix4().compose(
      new Vector3(...(node.translation ?? [0, 0, 0])),
      new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
      new Vector3(...(node.scale ?? [1, 1, 1]))
    );
    for (const prim of json.meshes[node.mesh]!.primitives) {
      const pos = json.accessors[prim.attributes.POSITION]!;
      triangles += (prim.indices === undefined ? pos.count : json.accessors[prim.indices]!.count) / 3;
      const box = new Box3(new Vector3(...pos.min!), new Vector3(...pos.max!)).applyMatrix4(m);
      bounds.union(box);
    }
  }
  return { triangles, bounds };
};

describe("checked-in Planetary Defense camp models", () => {
  it("the outpost fits inside its tile, stands on the ground and stays within budget", () => {
    const { json, bytes } = readGlb(PLANETARY_DEFENSE_CAMP_MODEL_URL);
    const { triangles, bounds } = summarise(json);
    expect(triangles).toBeLessThanOrEqual(8000);
    expect(bytes).toBeLessThan(600_000);
    for (const axis of ["x", "z"] as const) {
      expect(bounds.min[axis]).toBeGreaterThanOrEqual(-0.5);
      expect(bounds.max[axis]).toBeLessThanOrEqual(0.5);
    }
    expect(bounds.min.y).toBeCloseTo(0, 2);
    expect(bounds.max.y).toBeLessThan(0.8);
  });

  it("the banner is normalised to height 1 on a thin footprint", () => {
    const { json, bytes } = readGlb(PLANETARY_DEFENSE_BANNER_MODEL_URL);
    const { triangles, bounds } = summarise(json);
    expect(triangles).toBeLessThanOrEqual(2000);
    expect(bytes).toBeLessThan(200_000);
    expect(bounds.min.y).toBeCloseTo(0, 2);
    expect(bounds.max.y).toBeCloseTo(1, 2);
    expect(bounds.max.x - bounds.min.x).toBeLessThan(0.6);
  });

  // The outermost town geometry: the Monumental City tower ring (town-tier-large.ts,
  // radius 0.37, towers 0.066 wide) and the street grid's buildings (within
  // +/-0.335 of the centre on each axis).
  const TOWN_FOOTPRINT_RADIUS = 0.37 + 0.066 / 2;
  // Review: at (0.3, 0.3) the cloth went through the Great City and
  // Monumental City tower rings.
  it("the banner's cloth stands clear of every town's towers", () => {
    const { bounds } = summarise(readGlb(PLANETARY_DEFENSE_BANNER_MODEL_URL).json);
    const nearestZ = PLANETARY_DEFENSE_BANNER_OFFSET.z + bounds.min.z * PLANETARY_DEFENSE_BANNER_HEIGHT;
    expect(nearestZ).toBeGreaterThan(TOWN_FOOTPRINT_RADIUS);
  });

  it("the banner, planted at its offset, stays inside its own tile", () => {
    const { bounds } = summarise(readGlb(PLANETARY_DEFENSE_BANNER_MODEL_URL).json);
    for (const axis of ["x", "z"] as const) {
      expect(PLANETARY_DEFENSE_BANNER_OFFSET[axis] + bounds.max[axis] * PLANETARY_DEFENSE_BANNER_HEIGHT).toBeLessThanOrEqual(0.5);
      expect(PLANETARY_DEFENSE_BANNER_OFFSET[axis] + bounds.min[axis] * PLANETARY_DEFENSE_BANNER_HEIGHT).toBeGreaterThanOrEqual(-0.5);
    }
  });

  it.each([PLANETARY_DEFENSE_CAMP_MODEL_URL, PLANETARY_DEFENSE_BANNER_MODEL_URL])("%s keeps a small JPEG base-colour texture on every material", (url) => {
    const { json } = readGlb(url);
    expect(json.materials?.length).toBeGreaterThan(0);
    for (const material of json.materials ?? []) expect(material.pbrMetallicRoughness?.baseColorTexture).toBeDefined();
    for (const image of json.images ?? []) expect(image.mimeType).toBe("image/jpeg");
  });
});

describe("the outpost patrol yard", () => {
  // Soldiers are about 0.08 of a tile across: keep their centres this far off any part.
  const SOLDIER_HALF_WIDTH = 0.03;
  it("is clear of every part of the checked-in outpost model, so soldiers never walk through it", () => {
    const { json } = readGlb(PLANETARY_DEFENSE_CAMP_MODEL_URL);
    for (const node of json.nodes) {
      if (node.mesh === undefined) continue;
      const single = { ...json, nodes: [node] };
      const { bounds } = summarise(single);
      const overlapX = OUTPOST_PATROL_YARD.maxX + SOLDIER_HALF_WIDTH > bounds.min.x && OUTPOST_PATROL_YARD.minX - SOLDIER_HALF_WIDTH < bounds.max.x;
      const overlapZ = OUTPOST_PATROL_YARD.maxZ + SOLDIER_HALF_WIDTH > bounds.min.z && OUTPOST_PATROL_YARD.minZ - SOLDIER_HALF_WIDTH < bounds.max.z;
      expect(overlapX && overlapZ, `yard overlaps ${JSON.stringify(bounds)}`).toBe(false);
    }
  });
});

describe("the banner's fist emblem", () => {
  // planetary_defense_banner_fist.py paints the map's own mark; keep its copy
  // of the path data in step with client-insurgent-insignia.ts.
  it("uses the same fist path as the map's Insurgent mark", () => {
    const script = readFileSync(resolve(PUBLIC, "../scripts/planetary_defense_banner_fist.py"), "utf8");
    const literal = (name: string): string => {
      const block = new RegExp(`${name} = \\(?([\\s\\S]*?)\\n(?:[A-Z_]+ =|\\n)`).exec(script)![1]!;
      return [...block.matchAll(/"([^"]*)"/g)].map((m) => m[1]).join("");
    };
    expect(literal("FIST_SILHOUETTE_PATH")).toBe(FIST_SILHOUETTE_PATH);
    expect(literal("FIST_CUTS_PATH")).toBe(FIST_CUTS_PATH);
  });
});

describe("campModelParts", () => {
  it("bakes each mesh's world transform into its geometry and keeps a standard material", () => {
    const root = new Group();
    const child = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: "#ff0000" }));
    child.position.set(2, 0, 0);
    root.add(child);
    const parts = campModelParts(root);
    expect(parts).toHaveLength(1);
    parts[0]!.geometry.computeBoundingBox();
    expect(parts[0]!.geometry.boundingBox!.min.x).toBeCloseTo(1.5);
    expect(parts[0]!.material).toBeInstanceOf(MeshStandardMaterial);
    expect((parts[0]!.material as MeshStandardMaterial).color.getHexString()).toBe("ff0000");
  });
});
