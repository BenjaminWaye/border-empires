// Stylised trees for the Diorama slice, built the way games build soft, puffy
// trees (research notes in docs/visual-upgrade/phase2/README.md): a crown is a
// cloud of small leaf-cluster cards, each turned to face the camera, and every
// card is lit as if it were part of one smooth rounded crown (its "normal"
// points out from the crown's middle). So a tree is shaded by the scene's own
// sun from any camera heading, like the models beside it, and nothing in it
// is a photograph.

import {
  BufferAttribute, CanvasTexture, DirectionalLight, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter,
  Mesh, ShaderMaterial, Vector3, type Scene, type Texture
} from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";

export type DioramaLeafCardKind = "broadleaf" | "fir";
export type DioramaLeafCardTree = { readonly x: number; readonly y: number; readonly z: number; readonly height: number; readonly turn: number; readonly tint: number };
export type DioramaLeafCardTrees = { readonly mesh: Mesh; readonly cardsPerTree: number; readonly dispose: () => void };

type Card = { readonly x: number; readonly y: number; readonly z: number; readonly nx: number; readonly ny: number; readonly nz: number; readonly size: number; readonly core: number };

const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const unit = (x: number, y: number, z: number): [number, number, number] => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

/** A trunk card: `core` 2 marks it, and it is drawn as an upright brown strip. */
const TRUNK = (height: number, width: number): Card => ({ x: 0, y: height / 2, z: 0, nx: width / height, ny: 0, nz: 0, size: height, core: 2 });

/** A broadleaf crown, one unit tall: a few overlapping puffs of cards round dark cores. */
const broadleafCards = (): Card[] => {
  const random = seeded(7);
  const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
    [0, 0.66, 0, 0.34], [0.26, 0.53, 0.08, 0.25], [-0.22, 0.55, -0.14, 0.26], [0.02, 0.55, 0.26, 0.23], [-0.05, 0.52, -0.27, 0.21]
  ];
  const cards: Card[] = [TRUNK(0.36, 0.085)];
  for (const [cx, cy, cz, radius] of puffs) {
    cards.push({ x: cx, y: cy, z: cz, nx: 0, ny: 1, nz: 0, size: radius * 1.9, core: 1 });
    const count = Math.round(5 + radius * 20);
    for (let i = 0; i < count; i += 1) {
      // Evenly spread directions over the puff, skipping its underside.
      const dy = 1 - ((i + 0.5) / count) * 1.5;
      const ring = Math.sqrt(Math.max(0, 1 - dy * dy));
      const angle = i * 2.39996 + random() * 0.6;
      const [dx, , dz] = [Math.cos(angle) * ring, dy, Math.sin(angle) * ring];
      const x = cx + dx * radius * 0.74;
      const y = cy + dy * radius * 0.74;
      const z = cz + dz * radius * 0.74;
      // Mostly the whole crown's roundness, a little of the puff's own.
      const [wx, wy, wz] = unit(x, y - 0.46, z);
      const [nx, ny, nz] = unit(wx * 0.6 + dx * 0.4, wy * 0.6 + dy * 0.4, wz * 0.6 + dz * 0.4);
      cards.push({ x, y, z, nx, ny, nz, size: radius * (1.0 + random() * 0.45), core: 0 });
    }
  }
  return cards;
};

/** A fir, one unit tall: tiers of cards narrowing to a point round a dark spine. */
const firCards = (): Card[] => {
  const random = seeded(19);
  const cards: Card[] = [TRUNK(0.26, 0.06)];
  const tiers = 6;
  for (let k = 0; k < tiers; k += 1) {
    const t = k / (tiers - 1);
    const y = 0.2 + 0.72 * t;
    const radius = 0.25 * (1 - t) + 0.025;
    cards.push({ x: 0, y, z: 0, nx: 0, ny: 1, nz: 0, size: radius * 1.7 + 0.05, core: 1 });
    const count = Math.round(6 - 3 * t);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + k * 0.9 + random() * 0.4;
      const [nx, ny, nz] = unit(Math.cos(angle), 0.5, Math.sin(angle));
      cards.push({ x: Math.cos(angle) * radius * 0.72, y: y + (random() - 0.5) * 0.03, z: Math.sin(angle) * radius * 0.72, nx, ny, nz, size: radius * 1.15 + 0.05, core: 0 });
    }
  }
  cards.push({ x: 0, y: 0.98, z: 0, nx: 0, ny: 1, nz: 0, size: 0.09, core: 0 });
  return cards;
};

/** The card's picture, drawn not photographed: red is the cut-out, green the
 *  shading inside it. Broadleaf: a cluster of round leaf clumps. Fir: a spray of needles. */
const drawLeafTexture = (kind: DioramaLeafCardKind): Texture => {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2d canvas for the leaf card texture");
  const random = seeded(kind === "fir" ? 5 : 3);
  context.fillStyle = "rgb(0, 96, 0)";
  context.fillRect(0, 0, size, size);
  const half = size / 2;
  if (kind === "broadleaf") {
    const clumps = 11;
    for (let i = 0; i < clumps; i += 1) {
      const angle = (i / (clumps - 1)) * Math.PI * 2 + random() * 0.5;
      const reach = i === 0 ? 0 : half * (0.34 + random() * 0.2);
      const x = half + Math.cos(angle) * reach;
      const y = half + Math.sin(angle) * reach;
      const radius = half * (i === 0 ? 0.46 : 0.26 + random() * 0.1);
      // Each clump is lighter toward its upper side, so the card has depth.
      const shade = context.createRadialGradient(x - radius * 0.25, y - radius * 0.35, radius * 0.1, x, y, radius);
      shade.addColorStop(0, "rgb(255, 235, 0)");
      shade.addColorStop(1, "rgb(255, 120, 0)");
      context.fillStyle = shade;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
  } else {
    const needles = 13;
    for (let i = 0; i < needles; i += 1) {
      const angle = (i / needles) * Math.PI * 2 + random() * 0.3;
      const length = half * (0.72 + random() * 0.22);
      const width = half * 0.2;
      context.save();
      context.translate(half, half);
      context.rotate(angle);
      const shade = context.createLinearGradient(0, 0, length, 0);
      shade.addColorStop(0, "rgb(255, 110, 0)");
      shade.addColorStop(1, "rgb(255, 230, 0)");
      context.fillStyle = shade;
      context.beginPath();
      context.moveTo(0, -width);
      context.quadraticCurveTo(length * 0.6, -width * 0.9, length, 0);
      context.quadraticCurveTo(length * 0.6, width * 0.9, 0, width);
      context.fill();
      context.restore();
    }
    context.fillStyle = "rgb(255, 120, 0)";
    context.beginPath();
    context.arc(half, half, half * 0.34, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  return texture;
};

const PALETTE: Record<DioramaLeafCardKind, { readonly lit: readonly [number, number, number]; readonly shade: readonly [number, number, number] }> = {
  broadleaf: { lit: [0.17, 0.28, 0.075], shade: [0.022, 0.075, 0.035] },
  fir: { lit: [0.1, 0.24, 0.085], shade: [0.018, 0.06, 0.035] }
};

const findSun = (scene: Scene): DirectionalLight | undefined => {
  let sun: DirectionalLight | undefined;
  scene.traverse((object) => {
    if (!sun && object instanceof DirectionalLight) sun = object;
  });
  return sun;
};

export const createDioramaLeafCardTrees = (kind: DioramaLeafCardKind, trees: ReadonlyArray<DioramaLeafCardTree>, clouds: DioramaCloudUniforms): DioramaLeafCardTrees => {
  const cards = kind === "fir" ? firCards() : broadleafCards();
  const random = seeded(kind === "fir" ? 41 : 29);
  const positions = new Float32Array(cards.length * 12);
  const normals = new Float32Array(cards.length * 12);
  const uvs = new Float32Array(cards.length * 8);
  const looks = new Float32Array(cards.length * 16);
  const index: number[] = [];
  const corners: ReadonlyArray<readonly [number, number]> = [[0, 0], [1, 0], [1, 1], [0, 1]];
  cards.forEach((card, c) => {
    const spin = card.core > 1.5 ? 0 : random() * Math.PI * 2;
    const vary = random();
    corners.forEach(([u, v], k) => {
      const i = c * 4 + k;
      positions.set([card.x, card.y, card.z], i * 3);
      normals.set([card.nx, card.ny, card.nz], i * 3);
      uvs.set([u, v], i * 2);
      looks.set([card.size, spin, vary, card.core], i * 4);
    });
    index.push(c * 4, c * 4 + 1, c * 4 + 2, c * 4, c * 4 + 2, c * 4 + 3);
  });
  const geometry = new InstancedBufferGeometry();
  const plain = (array: Float32Array, itemSize: number): BufferAttribute => new BufferAttribute(array, itemSize);
  geometry.setAttribute("position", plain(positions, 3));
  geometry.setAttribute("aCrown", plain(normals, 3));
  geometry.setAttribute("uv", plain(uvs, 2));
  geometry.setAttribute("aCard", plain(looks, 4));
  geometry.setIndex(index);
  const origins = new Float32Array(trees.length * 3);
  const treeLooks = new Float32Array(trees.length * 3);
  trees.forEach((tree, i) => {
    origins.set([tree.x, tree.y, tree.z], i * 3);
    treeLooks.set([tree.height, tree.turn * Math.PI * 2, tree.tint], i * 3);
  });
  geometry.setAttribute("aOrigin", new InstancedBufferAttribute(origins, 3));
  geometry.setAttribute("aTree", new InstancedBufferAttribute(treeLooks, 3));
  geometry.instanceCount = trees.length;
  const leaf = drawLeafTexture(kind);
  const sunDirection = new Vector3(-0.7, 0.6, 0.3).normalize();
  const palette = PALETTE[kind];
  const material = new ShaderMaterial({
    side: DoubleSide,
    alphaToCoverage: true,
    uniforms: {
      ...clouds,
      uLeaf: { value: leaf },
      uSun: { value: sunDirection },
      uLit: { value: new Vector3(...palette.lit) },
      uShade: { value: new Vector3(...palette.shade) }
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin; attribute vec3 aTree; attribute vec3 aCrown; attribute vec4 aCard;
      varying vec2 vUv; varying vec2 vGround; varying vec3 vCrown; varying vec4 vLook; varying float vTrunk;
      void main() {
        vTrunk = aCard.w > 1.5 ? aCrown.x : 0.0;
        float c = cos(aTree.y); float s = sin(aTree.y);
        vec3 local = vec3(c * position.x + s * position.z, position.y, c * position.z - s * position.x);
        vec3 crown = vec3(c * aCrown.x + s * aCrown.z, aCrown.y, c * aCrown.z - s * aCrown.x);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        // Each card faces the camera, turned its own amount so no two match.
        vec2 corner = uv - 0.5;
        float cs = cos(aCard.y); float sn = sin(aCard.y);
        corner = vec2(cs * corner.x - sn * corner.y, sn * corner.x + cs * corner.y);
        vec3 spread = aCard.w > 1.5 ? right * corner.x + vec3(0.0, corner.y, 0.0) : right * corner.x + up * corner.y;
        vec3 world = aOrigin + (local + spread * aCard.x) * aTree.x;
        vUv = uv;
        vGround = aOrigin.xz;
        // The card bulges a little toward its own edges, so a clump is round too.
        vCrown = normalize(crown + spread * 0.9);
        vLook = vec4(position.y, aCard.z, aCard.w, aTree.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uLeaf; uniform vec3 uSun; uniform vec3 uLit; uniform vec3 uShade;
      varying vec2 vUv; varying vec2 vGround; varying vec3 vCrown; varying vec4 vLook; varying float vTrunk;
      ${DIORAMA_GLSL_NOISE}
      ${DIORAMA_GLSL_CLOUDS}
      void main() {
        if (vTrunk > 0.0) {
          // The trunk: an upright strip, lighter on its sunward side.
          float across = (vUv.x - 0.5) / (vTrunk * 0.5);
          if (abs(across) > 1.0) discard;
          vec3 bark = mix(vec3(0.06, 0.04, 0.03), vec3(0.2, 0.14, 0.09), smoothstep(-0.9, 0.5, -across * sign(uSun.x)));
          gl_FragColor = vec4(bark * dioCloudShade(vGround), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        vec4 leaf = texture2D(uLeaf, vUv);
        // A crisp cut-out edge at any size, smoothed by the canvas's own
        // anti-aliasing instead of blending (so the cards need no sorting).
        float cover = clamp((leaf.r - 0.5) / max(fwidth(leaf.r), 0.0001) + 0.5, 0.0, 1.0);
        if (cover < 0.03) discard;
        // Lit as one rounded crown: light wraps round to the shaded side.
        vec3 crownN = normalize(vCrown);
        float wrap = clamp((dot(crownN, uSun) * 0.5 + 0.5) * 0.78 + crownN.y * 0.22, 0.0, 1.0);
        vec3 col = mix(uShade, uLit, smoothstep(0.34, 0.78, wrap));
        col = mix(col, uLit * vec3(1.35, 1.25, 0.8), smoothstep(0.78, 1.0, wrap) * 0.5);
        // Depth inside a clump, a darker skirt, a dark heart, and each card and tree a little its own green.
        col *= mix(0.6, 1.12, leaf.g) * mix(0.5, 1.0, smoothstep(0.12, 0.62, vLook.x)) * (0.88 + 0.24 * vLook.y);
        col = mix(col, uShade * 0.75, min(vLook.z, 1.0));
        col *= mix(vec3(0.82, 0.96, 0.92), vec3(1.14, 1.06, 0.8), vLook.w);
        gl_FragColor = vec4(col * dioCloudShade(vGround), cover);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  // Lit by the scene's own sun, wherever the scene puts it.
  let sun: DirectionalLight | undefined;
  mesh.onBeforeRender = (_renderer, scene) => {
    sun ??= findSun(scene as Scene);
    if (sun) sunDirection.copy(sun.position).sub(sun.target.position).normalize();
  };
  return {
    mesh,
    cardsPerTree: cards.length,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      leaf.dispose();
    }
  };
};
