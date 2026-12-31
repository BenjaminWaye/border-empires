// The Worldbreaker's gun for its firing animation (scripts/fx_worldbreaker_gun.gd):
// the finished Sovereign Siege Engine cut into the pieces that move on their own.
//
// - bld-siege-gun-base: the round footing and turntable ring; never moves.
// - bld-siege-gun-carriage: beds, trunnions and pistons; turns to the target.
// - bld-siege-gun-barrel: breech, barrel and accelerator spines; elevates and recoils.
//
// All three keep the whole model's origin, so drawn together untouched they are
// exactly structure-sovereign-siege-engine. The web builds the engine from
// separate closed solids, so each solid goes to a piece by where it lies.
//
// Run only these: EXPORT_ONLY=^bld-siege-gun apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-models.mts

type Three = any;
type WriteModel = (name: string, build: (scene: any) => void, approximateShaders?: boolean) => Promise<void>;
type Piece = "base" | "carriage" | "barrel";
interface Solid { triangles: number[]; min: number[]; max: number[]; offAxis: number }

const PIECES: readonly Piece[] = ["base", "carriage", "barrel"];
// The barrel's axis in monument-siege.ts: y = 0.43 + 0.55 z, x = 0.
const AXIS_RISE = 0.43;
const AXIS_SLOPE = 0.55;
/** The widest barrel part (the muzzle collar) reaches 0.138 from the axis. */
const BARREL_REACH = 0.15;
/** The top of the turntable's brass ring. */
const BASE_TOP = 0.16;
const TURNING_RADIUS = 0.36;

const pieceOf = ({ min, max, offAxis }: Solid): Piece => {
  if (offAxis <= BARREL_REACH) return "barrel";
  const centred = Math.abs(min[0]! + max[0]!) < 0.004 && Math.abs(min[2]! + max[2]!) < 0.06;
  // Lamps and posts at the plinth's corners stand clear of the turning circle.
  if (Math.hypot((min[0]! + max[0]!) / 2, (min[2]! + max[2]!) / 2) > TURNING_RADIUS) return "base";
  return max[1]! < 0.05 || (centred && max[1]! < BASE_TOP) ? "base" : "carriage";
};

/** The closed solids of a triangle soup: triangles joined where they share a corner. */
const solidsOf = (position: any): Solid[] => {
  const corners = new Map<string, number>();
  const parent: number[] = [];
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const triangles = position.count / 3;
  const cornerOf: number[] = [];
  for (let v = 0; v < position.count; v += 1) {
    const key = [position.getX(v), position.getY(v), position.getZ(v)].map((n) => Math.round(n * 1e5)).join(",");
    let id = corners.get(key);
    if (id === undefined) { id = parent.length; parent.push(id); corners.set(key, id); }
    cornerOf.push(id);
  }
  for (let t = 0; t < triangles; t += 1) {
    parent[find(cornerOf[t * 3 + 1]!)] = find(cornerOf[t * 3]!);
    parent[find(cornerOf[t * 3 + 2]!)] = find(cornerOf[t * 3]!);
  }
  const solids = new Map<number, Solid>();
  const length = Math.hypot(1, AXIS_SLOPE);
  for (let t = 0; t < triangles; t += 1) {
    const root = find(cornerOf[t * 3]!);
    const solid = solids.get(root) ?? { triangles: [], min: [9, 9, 9], max: [-9, -9, -9], offAxis: 0 };
    solids.set(root, solid);
    solid.triangles.push(t);
    for (let v = t * 3; v < t * 3 + 3; v += 1) {
      const at = [position.getX(v), position.getY(v), position.getZ(v)];
      for (let k = 0; k < 3; k += 1) { solid.min[k] = Math.min(solid.min[k]!, at[k]!); solid.max[k] = Math.max(solid.max[k]!, at[k]!); }
      solid.offAxis = Math.max(solid.offAxis, Math.hypot(at[0]!, (at[1]! - AXIS_RISE - AXIS_SLOPE * at[2]!) / length));
    }
  }
  return [...solids.values()];
};

/** `geometry` with only the triangles of `piece`; undefined when it has none. */
const cut = (THREE: Three, geometry: any, piece: Piece): any => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const keep = solidsOf(flat.attributes.position).filter((solid) => pieceOf(solid) === piece).flatMap((solid) => solid.triangles);
  if (keep.length === 0) return undefined;
  const out = new THREE.BufferGeometry();
  for (const [name, source] of Object.entries(flat.attributes) as Array<[string, any]>) {
    if (source.isInstancedBufferAttribute) continue;
    const values = new Float32Array(keep.length * 3 * source.itemSize);
    keep.forEach((t, n) => {
      for (let v = 0; v < 3; v += 1) for (let k = 0; k < source.itemSize; k += 1) values[(n * 3 + v) * source.itemSize + k] = source.getComponent(t * 3 + v, k);
    });
    out.setAttribute(name, new THREE.BufferAttribute(values, source.itemSize));
  }
  return out;
};

export const bakeSiegeGun = async ({ THREE, writeModel, clientSrc }: { THREE: Three; writeModel: WriteModel; clientSrc: (path: string) => string }): Promise<void> => {
  const { createStructureReviewModel } = await import(clientSrc("client-structure-info-catalog/structure-review-model.ts"));
  for (const piece of PIECES) {
    await writeModel(`bld-siege-gun-${piece}`, (scene) => {
      createStructureReviewModel(scene, "SOVEREIGN_SIEGE_ENGINE", undefined, false).update(0);
      for (const mesh of [...scene.children]) {
        const part = mesh.geometry ? cut(THREE, mesh.geometry, piece) : undefined;
        if (part) mesh.geometry = part; else scene.remove(mesh);
      }
    });
  }
};
