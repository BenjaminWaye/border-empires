// Trees for the Diorama slice as baked sprites of photo-scanned tree models
// (Poly Haven, CC0; see public/textures/diorama/README.md). Each model was
// rendered from the game's viewing angle into a strip of four turns; a tree
// is one camera-facing card, so thousands cost two triangles each.

import {
  DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, TextureLoader, type Texture
} from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";

export type DioramaTreeKind = {
  readonly file: string;
  /** Sprite edge length per unit of tree height. */
  readonly spanPerHeight: number;
  /** Where the foot of the tree sits up the sprite, 0..1. */
  readonly anchor: number;
  /** Brightness the bake is lifted by. */
  readonly gain: number;
};

/** Values printed by docs/visual-upgrade/phase2/tools/bake_tree.py. */
export const DIORAMA_BROADLEAF: DioramaTreeKind = { file: "tree_broadleaf.png", spanPerHeight: 2.0771, anchor: 0.3453, gain: 2.5 };
export const DIORAMA_FIR: DioramaTreeKind = { file: "tree_fir.png", spanPerHeight: 1.3749, anchor: 0.2662, gain: 1.55 };

export type DioramaTreeSprite = { readonly x: number; readonly y: number; readonly z: number; readonly height: number; readonly turn: number; readonly tint: number };
export type DioramaTreeSprites = { readonly mesh: Mesh; readonly dispose: () => void };

const VIEWS = 4;

export const createDioramaTreeSprites = (kind: DioramaTreeKind, trees: ReadonlyArray<DioramaTreeSprite>, clouds: DioramaCloudUniforms): DioramaTreeSprites => {
  const atlas: Texture = new TextureLoader().load(`/textures/diorama/${kind.file}`);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  const card = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", card.getAttribute("position"));
  geometry.setAttribute("uv", card.getAttribute("uv"));
  geometry.setIndex(card.getIndex());
  const origins = new Float32Array(trees.length * 3);
  const looks = new Float32Array(trees.length * 3);
  trees.forEach((tree, index) => {
    origins.set([tree.x, tree.y, tree.z], index * 3);
    looks.set([tree.height * kind.spanPerHeight, Math.floor(tree.turn * VIEWS) % VIEWS, 0.7 + tree.tint * 0.6], index * 3);
  });
  geometry.setAttribute("aOrigin", new InstancedBufferAttribute(origins, 3));
  geometry.setAttribute("aLook", new InstancedBufferAttribute(looks, 3));
  geometry.instanceCount = trees.length;
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...clouds, uAtlas: { value: atlas }, uAnchor: { value: kind.anchor }, uGain: { value: kind.gain } },
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin; attribute vec3 aLook;
      uniform float uAnchor;
      varying vec2 vUv; varying vec2 vGround; varying float vTint; varying vec2 vCard;
      void main() {
        vCard = uv;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 toCamera = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        // The card faces the camera with the tree's foot on the ground. The
        // crown's near side hangs below the foot on screen, so the card is
        // drawn a little toward the camera to stay clear of the ground.
        vec3 world = aOrigin + (right * position.x + up * (position.y + 0.5 - uAnchor) + toCamera * uAnchor * 0.9) * aLook.x;
        vUv = vec2((uv.x + aLook.y) / ${VIEWS.toFixed(1)}, uv.y);
        vGround = aOrigin.xz;
        vTint = aLook.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas; uniform float uGain;
      varying vec2 vUv; varying vec2 vGround; varying float vTint; varying vec2 vCard;
      ${DIORAMA_GLSL_NOISE}
      ${DIORAMA_GLSL_CLOUDS}
      void main() {
        vec4 texel = texture2D(uAtlas, vUv);
        if (texel.a < 0.4) discard;
        // Lusher and lighter than the raw scan; crowns brighten toward the
        // top and sink into shade at the skirt, so each tree stands apart.
        // Each tree leans a little toward yellow-green or deep green.
        vec3 leaf = texel.rgb * mix(vec3(0.78, 1.22, 0.66), vec3(1.02, 1.3, 0.62), smoothstep(0.75, 1.25, vTint)) * uGain;
        float lift = smoothstep(0.18, 0.8, vCard.y);
        leaf *= mix(0.72, 1.12, lift) * vTint;
        gl_FragColor = vec4(leaf * dioCloudShade(vGround), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      card.dispose();
      material.dispose();
      atlas.dispose();
    }
  };
};
