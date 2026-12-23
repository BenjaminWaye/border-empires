// Regression coverage for the real checked-in marine model, parsed straight
// off disk (GLTFLoader.parse on the raw bytes, no network fetch). This
// matters because popup-marine-overlay-fx.test.ts mocks the asset module out
// entirely (vi.mock("./popup-marine-asset.js", ...)), so without this file
// nothing exercises a real parse of the real asset.
//
// Every case here pins a bug that shipped a CLEAN-LOOKING glb with silently
// wrong data — no exporter warning, no console error, just a battle that
// renders wrong (see bake-popup-marine-titan-model.py's header for the full
// list). They are cheap; please keep them.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { AnimationMixer, Bone, Box3, SkinnedMesh, Vector3 } from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MARINE_CLIP_NAMES } from "./popup-marine-asset.js";
import { MARINE_SURFACE_MASK_ATTRIBUTE } from "./popup-marine-material.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MODEL_DIR = resolve(__dirname, "../../public/models");
// Every soldier model the overlay loads (popup-marine-asset.ts's
// MODEL_URL_BY_BAKE): each must pass the same rig checks.
const MODELS = [
  "popup-marine-titan-24bone.glb",
  "popup-marine-heavy-24bone.glb",
  "popup-marine-lancet-24bone.glb",
  "popup-marine-lancet-titan-24bone.glb",
  "popup-marine-planetary-defense-24bone.glb",
  "popup-marine-void-legion-24bone.glb",
  "popup-marine-void-legion-titan-24bone.glb"
] as const;

// The height the bake script normalises the rig to (TARGET_HEIGHT there).
const EXPECTED_HEIGHT = 0.052;

const parseModel = (file: string): Promise<GLTF> => {
  const bytes = readFileSync(resolve(MODEL_DIR, file));
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((res, rej) => {
    new GLTFLoader().parse(arrayBuffer, "", res, rej);
  });
};

describe.each(MODELS)("%s (real checked-in asset)", (file) => {
  it("carries every clip the overlay plays", async () => {
    const gltf = await parseModel(file);
    const names = gltf.animations.map((clip) => clip.name);
    for (const clipName of Object.values(MARINE_CLIP_NAMES)) {
      expect(names).toContain(clipName);
    }
    // Read by name directly (not via MARINE_CLIP_NAMES) by the muster-transit
    // march overlay — see popup-marine-asset.ts's header comment.
    expect(names).toContain("PistolWalk");
  });

  it("ships a real humanoid rig, including the bone the muzzle flash hangs off", async () => {
    const gltf = await parseModel(file);
    let skinned: SkinnedMesh | undefined;
    gltf.scene.traverse((o) => {
      if (!skinned && o instanceof SkinnedMesh) skinned = o;
    });
    expect(skinned).toBeDefined();
    const boneNames = skinned!.skeleton.bones.map((b) => b.name);
    // popup-marine-overlay-fx.ts pins the muzzle flash to this bone by name.
    expect(boneNames).toContain("RightHand");
    expect(boneNames).toContain("Hips");
    expect(skinned!.skeleton.bones.every((b) => b instanceof Bone)).toBe(true);
  });

  it("keeps its scale on the ROOT NODE, and renders at the pipeline's height", async () => {
    const gltf = await parseModel(file);
    gltf.scene.updateMatrixWorld(true);
    // The bake script deliberately leaves the scale as an unapplied root-node
    // transform so bone rest data and animation translations stay at ONE
    // consistent scale. Baking it into the data instead rescaled the rest
    // pose but NOT the clips' translation keyframes, which flung the marine
    // ~1000x its own height off-screen the moment a clip played.
    const root = gltf.scene.children.find((c) => c.name === "Armature");
    expect(root).toBeDefined();
    expect(root!.scale.x).toBeLessThan(1);
    expect(root!.scale.x).toBeGreaterThan(0);

    const size = new Box3().setFromObject(gltf.scene).getSize(new Vector3());
    expect(size.y).toBeGreaterThan(EXPECTED_HEIGHT * 0.5);
    expect(size.y).toBeLessThan(EXPECTED_HEIGHT * 2);
  });

  it("has no clip that animates the root node's own transform", async () => {
    const gltf = await parseModel(file);
    // Each source clip carried the SOURCE armature's object-level scale
    // (0.01) as a track on the root node. Left in, playing any clip
    // overwrote the root-node scale above and resized the whole rig ~32x the
    // instant a battle started. Clips must only ever drive bones.
    for (const clip of gltf.animations) {
      for (const track of clip.tracks) {
        expect(track.name.startsWith("Armature.")).toBe(false);
      }
    }
  });

  it("loops its in-place clips without walking the marine off its tile", async () => {
    const gltf = await parseModel(file);
    // Horizontal root motion is stripped at bake time because the timeline
    // (popup-marine-timeline.ts) owns each marine's position; a clip that
    // still translated would fight it and drift across the tile.
    //
    // Clip translations are authored in the rig's own (source) units — the
    // root node's scale is what brings them to final size — so convert
    // before comparing against a final-size threshold.
    const rootScale = gltf.scene.children.find((c) => c.name === "Armature")!.scale.x;
    for (const clip of gltf.animations) {
      const hips = clip.tracks.find((t) => t.name === "Hips.position");
      if (!hips) continue;
      const xs: number[] = [];
      const zs: number[] = [];
      for (let i = 0; i < hips.values.length; i += 3) {
        xs.push(hips.values[i]! * rootScale);
        zs.push(hips.values[i + 2]! * rootScale);
      }
      const spread = (v: number[]): number => Math.max(...v) - Math.min(...v);
      // Small residual hip sway is fine; a stride's worth of travel is not.
      expect(spread(xs)).toBeLessThan(EXPECTED_HEIGHT);
      expect(spread(zs)).toBeLessThan(EXPECTED_HEIGHT);
    }
  });
});


const skinnedMeshOf = (gltf: GLTF): SkinnedMesh => {
  let skinned: SkinnedMesh | undefined;
  gltf.scene.traverse((o) => {
    if (!skinned && o instanceof SkinnedMesh) skinned = o;
  });
  return skinned!;
};

// The heavy armour (bake-popup-marine-heavy-model.py): its titanium edging
// renders as bare metal through the surface mask, and Meshy's A-pose sculpt
// came with empty hands, so the bake grafts the standard marine's rifle on.
describe("popup-marine-heavy-24bone.glb surface", () => {
  it("carries a surface mask with titanium edging, mostly team-colour plates", async () => {
    const geometry = skinnedMeshOf(await parseModel("popup-marine-heavy-24bone.glb")).geometry;
    const mask = geometry.getAttribute(MARINE_SURFACE_MASK_ATTRIBUTE);
    expect(mask).toBeDefined();
    let metal = 0;
    for (let i = 0; i < mask.count; i++) if (mask.getX(i) > 0.5) metal++;
    const share = metal / mask.count;
    // Edging and rivets, not a chrome suit: the plates must stay paintable.
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.4);
  });
});

// The Planetary Defense sentry (bake-popup-marine-planetary-defense-model.py):
// a colour-classified Meshy sculpt -- weathered steel, no metallic map -- so
// only a few scuffed highlights are bare metal.
describe("popup-marine-planetary-defense-24bone.glb surface", () => {
  it("carries a surface mask that leaves the steel and cloth paintable", async () => {
    const geometry = skinnedMeshOf(await parseModel("popup-marine-planetary-defense-24bone.glb")).geometry;
    const mask = geometry.getAttribute(MARINE_SURFACE_MASK_ATTRIBUTE);
    expect(mask).toBeDefined();
    let metal = 0;
    for (let i = 0; i < mask.count; i++) if (mask.getX(i) > 0.5) metal++;
    expect(metal / mask.count).toBeLessThan(0.1);
  });
});

// Both sculpts came out of Meshy's A-pose with empty hands, so both bakes
// graft the standard marine's rifle on and retarget its clips.
describe.each([
  "popup-marine-heavy-24bone.glb",
  "popup-marine-planetary-defense-24bone.glb",
  "popup-marine-void-legion-24bone.glb",
  "popup-marine-void-legion-titan-24bone.glb"
])("%s rifle and clips", (file) => {
  it("holds a rifle in its right hand, reaching well past the gauntlet", async () => {
    const skinned = skinnedMeshOf(await parseModel(file));
    const geometry = skinned.geometry;
    const hand = skinned.skeleton.bones.findIndex((b) => b.name === "RightHand");
    const position = geometry.getAttribute("position");
    const joints = geometry.getAttribute("skinIndex");
    const weights = geometry.getAttribute("skinWeight");
    const onHand: Vector3[] = [];
    for (let v = 0; v < position.count; v++) {
      for (let k = 0; k < 4; k++) {
        if (joints.getComponent(v, k) === hand && weights.getComponent(v, k) > 0.99) {
          onHand.push(new Vector3().fromBufferAttribute(position, v));
        }
      }
    }
    const box = new Box3().setFromPoints(onHand);
    const height = new Box3().setFromBufferAttribute(position as never).getSize(new Vector3()).z;
    // The grafted hand + rifle shell is rigid on RightHand; a bare gauntlet
    // spans a fraction of the rifle's length.
    expect(onHand.length).toBeGreaterThan(200);
    expect(box.getSize(new Vector3()).length()).toBeGreaterThan(height * 0.2);
  });

  // Regression: the bake copied the standard marine's absolute bone
  // orientations onto the differently posed heavy rig, so every clip hunched
  // the armour over (PistolIdle's head sat ~14% lower than the standard
  // marine's). retarget-popup-marine-heavy-clips.py fixes it; a re-bake (of
  // either model) that skips that step must fail here.
  it("stands as tall as the standard marine in every clip it shares", async () => {
    const headHeight = async (file: string, clipName: string, t: number): Promise<number> => {
      const gltf = await parseModel(file);
      const mixer = new AnimationMixer(gltf.scene);
      const action = mixer.clipAction(gltf.animations.find((c) => c.name === clipName)!);
      action.play();
      action.time = t;
      mixer.update(0);
      gltf.scene.updateMatrixWorld(true);
      return gltf.scene.getObjectByName("Head")!.getWorldPosition(new Vector3()).y;
    };
    // Dead only at its start (still upright): once down, head heights are
    // too close to the ground for a ratio to mean anything.
    const samples: [string, number][] = [["PistolIdle", 0], ["PistolIdle", 0.6], ["PistolKneelingIdle", 1], ["PistolRun", 0.3], ["PistolWalk", 0.4], ["Dead", 0.5]];
    for (const [clipName, t] of samples) {
      const ratio = (await headHeight(file, clipName, t)) / (await headHeight("popup-marine-titan-24bone.glb", clipName, t));
      expect(ratio, `${clipName} @ ${t}s`).toBeGreaterThan(0.94);
      expect(ratio, `${clipName} @ ${t}s`).toBeLessThan(1.08);
    }
  });
});

// The Void Legion (bake-popup-marine-void-legion-model.py): a kit built onto
// the standard marine and the heavy armour, spliced into their .glb files so
// their rigs and clips are kept as they are.
describe.each([
  ["popup-marine-void-legion-24bone.glb", "popup-marine-titan-24bone.glb"],
  ["popup-marine-void-legion-titan-24bone.glb", "popup-marine-heavy-24bone.glb"]
])("%s surface and rig", (file, base) => {
  const shares = (gltf: GLTF): { metal: number; glow: number; plate: number } => {
    const geometry = skinnedMeshOf(gltf).geometry;
    const mask = geometry.getAttribute(MARINE_SURFACE_MASK_ATTRIBUTE);
    const color = geometry.getAttribute("color");
    let metal = 0;
    let glow = 0;
    let plate = 0;
    for (let i = 0; i < mask.count; i++) {
      if (mask.getX(i) > 0.5) metal++;
      else if (mask.getY(i) > 0.5) glow++;
      else if (color.getX(i) > 0.8) plate++;
    }
    return { metal: metal / mask.count, glow: glow / mask.count, plate: plate / mask.count };
  };

  it("is mostly black plate, with aether lights and House-colour plates", async () => {
    const { metal, glow, plate } = shares(await parseModel(file));
    expect(metal).toBeGreaterThan(0.5);
    expect(glow).toBeGreaterThan(0.005);
    expect(plate).toBeGreaterThan(0.01);
  });

  it("keeps its base's skeleton and clips exactly", async () => {
    const [own, original] = await Promise.all([parseModel(file), parseModel(base)]);
    const bones = (gltf: GLTF): string[] => skinnedMeshOf(gltf).skeleton.bones.map((b) => b.name);
    expect(bones(own)).toEqual(bones(original));
    for (const clip of own.animations) {
      const source = original.animations.find((c) => c.name === clip.name)!;
      expect(source, clip.name).toBeDefined();
      expect(clip.tracks.map((t) => t.name)).toEqual(source.tracks.map((t) => t.name));
      clip.tracks.forEach((track, i) => expect(Array.from(track.values)).toEqual(Array.from(source.tracks[i]!.values)));
    }
  });
});
