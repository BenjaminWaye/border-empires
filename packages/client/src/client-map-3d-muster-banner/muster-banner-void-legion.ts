// The Void Legion standard's piece on the true-3D map (set-cosmetics.ts):
// the muster plinth carved from the set's black marble with faintly lit cyan
// veins, the pole, crossbar and fittings in dark gunmetal, and two rings of
// cyan light round the plinth's lip and its raised tier, each with a soft
// halo. The cloth is the standard banner painted as design 4
// (muster-banner-waystation-designs.ts); the owner-coloured enamel band and
// gems stay as they are, so the House colour reads exactly as on the default.
//
// Drawn in place of the default plinth and metalwork, and sized by the
// number of Void Legion flags: it costs nothing when there are none.
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DoubleSide,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Scene,
  type Texture,
  TorusGeometry
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { VOID_LEGION_CORE, VOID_LEGION_CYAN, VOID_LEGION_MARBLE, VOID_LEGION_TOWN_RECOLOR, VOID_LEGION_TOWN_FINISH } from "../client-building-skin/building-skin.js";
import { recolorGeometry, releaseRecoloredGeometry } from "../client-building-skin/town-skin-geometry.js";
import { applyBuildingEnvMap } from "../client-map-3d-building-envmap/client-map-3d-building-envmap.js";
import { applyMarbleFinish } from "./muster-banner-marble-material.js";
import { getMusterBannerGeometry, MUSTER_PLINTH_LEDGES, MUSTER_PLINTH_RADIUS } from "./muster-banner-geometry.js";

/** Where a Void Legion flag's piece stands (its plinth's base). */
export type VoidLegionFlag = { x: number; y: number; z: number };

export type MusterVoidLegionLayer = {
  readonly commit: (flags: readonly VoidLegionFlag[]) => void;
  readonly dispose: () => void;
};

const OCTAGON_TURN = Math.PI / 8;
// The plinth's lip and its raised tier's ledge (muster-banner-geometry.ts), and how far out each ring sits.
const RINGS = [
  { radius: MUSTER_PLINTH_RADIUS * 1.045, y: 0.037, tube: 0.0042 },
  { radius: MUSTER_PLINTH_RADIUS * 0.62 * 1.045, y: 0.052, tube: 0.0034 }
] as const;
const HALO_HEIGHT = 0.03;

const ringGeometry = () =>
  mergeGeometries(RINGS.map(({ radius, y, tube }) => new TorusGeometry(radius, tube, 4, 8).rotateX(Math.PI / 2).rotateY(OCTAGON_TURN).translate(0, y, 0)));

/** An open octagonal band round each ring, bright at its middle and black at its top and bottom edges. */
const haloGeometry = () => {
  const bands = RINGS.map(({ radius, y }) => {
    const band = new CylinderGeometry(radius * 1.01, radius * 1.01, HALO_HEIGHT, 8, 2, true).rotateY(OCTAGON_TURN).translate(0, y, 0);
    const positions = band.getAttribute("position");
    const shade = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i += 1) shade.fill(Math.abs(positions.getY(i) - y) < 1e-4 ? 1 : 0, i * 3, i * 3 + 3);
    band.setAttribute("color", new BufferAttribute(shade, 3));
    return band;
  });
  return mergeGeometries(bands);
};

export const createMusterVoidLegionLayer = (scene: Scene, max: number, envMap?: Texture, depthMaterial?: Material): MusterVoidLegionLayer => {
  const base = getMusterBannerGeometry();
  const plinthMaterial = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.08, flatShading: true });
  applyMarbleFinish(plinthMaterial, MUSTER_PLINTH_LEDGES, VOID_LEGION_MARBLE, "void-legion");
  const metalMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, ...VOID_LEGION_TOWN_FINISH.metal });
  for (const material of [plinthMaterial, metalMaterial]) applyBuildingEnvMap(material, envMap);
  const metalGeometry = recolorGeometry(base.metal, VOID_LEGION_TOWN_RECOLOR.metal);
  const rings = ringGeometry();
  const halos = haloGeometry();
  const ringMaterial = new MeshBasicMaterial({ toneMapped: false, color: new Color(...VOID_LEGION_CYAN).lerp(new Color(...VOID_LEGION_CORE), 0.5) });
  const haloMaterial = new MeshBasicMaterial({
    toneMapped: false,
    color: new Color(...VOID_LEGION_CYAN),
    vertexColors: true, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false
  });

  const plinth = new InstancedMesh(base.body, plinthMaterial, max);
  const metal = new InstancedMesh(metalGeometry, metalMaterial, max);
  const ring = new InstancedMesh(rings, ringMaterial, max);
  const halo = new InstancedMesh(halos, haloMaterial, max);
  const all = [plinth, metal, ring, halo];
  for (const [i, mesh] of all.entries()) {
    mesh.name = `muster-void-legion-${["plinth", "metal", "ring", "halo"][i]}`;
    if (mesh !== plinth) mesh.instanceMatrix = plinth.instanceMatrix;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    const solid = mesh === plinth || mesh === metal;
    mesh.castShadow = solid;
    mesh.receiveShadow = solid;
    if (solid && depthMaterial) mesh.customDepthMaterial = depthMaterial;
  }
  scene.add(...all);
  const matrix = new Matrix4();

  return {
    commit: (flags) => {
      const count = Math.min(flags.length, max);
      for (let i = 0; i < count; i += 1) {
        const flag = flags[i]!;
        plinth.setMatrixAt(i, matrix.makeTranslation(flag.x, flag.y, flag.z));
      }
      for (const mesh of all) {
        mesh.count = count;
        mesh.visible = count > 0;
      }
      plinth.instanceMatrix.clearUpdateRanges();
      if (count === 0) return;
      plinth.instanceMatrix.addUpdateRange(0, count * 16);
      plinth.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      scene.remove(...all);
      // The plinth's geometry is the shared bake; the recoloured metal shares its vertex buffers, so only its colours are ours.
      releaseRecoloredGeometry(metalGeometry);
      rings.dispose();
      halos.dispose();
      for (const material of [plinthMaterial, metalMaterial, ringMaterial, haloMaterial]) material.dispose();
      for (const mesh of all) mesh.dispose();
    }
  };
};
