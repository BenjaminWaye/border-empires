// Ownership overlay for the Diorama slice. The land has no visible tiles, so
// this overlay is the only thing that shows the grid, and it has to be exact.
// Owner rules it guarantees by construction (docs/visual-upgrade/
// art-directions.md, acceptance checklist):
//  - owned land is short straight diagonal dashes, one angle, weight, spacing;
//  - garrisoned land is one flat solid fill;
//  - exactly one solid outline, only where a tile borders a different owner;
//  - never on sea or mountain, never outside the territory;
//  - unlit and drawn over the ground, so terrain colour and cloud or sun
//    shadows never dim it. Only models and tree crowns may stand in front.

import { BufferAttribute, BufferGeometry, Color, DataTexture, Mesh, NearestFilter, RGBAFormat, ShaderMaterial, UnsignedByteType } from "three";
import { dioramaHeightAt } from "./diorama-height.js";
import { DIORAMA_OWNER_COLORS, DIORAMA_SLICE_SIZE, dioramaOwnershipAt } from "./diorama-slice-map.js";

export type DioramaOwnershipOverlay = { readonly mesh: Mesh; readonly dispose: () => void };

/** Clearance above the ground so the overlay never z-fights the terrain. */
const LIFT = 0.022;
// Same density as the terrain mesh, so the overlay follows every bump and the
// ground never pokes through an outline.
const SUBDIVISIONS = 12;
const SIZE = DIORAMA_SLICE_SIZE;

/** rgb = owner colour, alpha = 0 unowned, 128 dashes, 255 garrison fill. */
const bakeOwnerTexture = (ownerOf?: (x: number, z: number) => number): DataTexture => {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let z = 0; z < SIZE; z += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const held = dioramaOwnershipAt(x, z);
      const owner = ownerOf ? ownerOf(x, z) : held.owner;
      const state = ownerOf ? (owner === 0 ? 0 : held.state === 2 ? 2 : 1) : held.state;
      if (state === 0) continue;
      // Shader output is linear; convert so the on-screen colour matches the hex.
      const color = new Color(DIORAMA_OWNER_COLORS[owner] ?? "#ffffff");
      const i = (z * SIZE + x) * 4;
      data[i] = Math.round(color.r * 255);
      data[i + 1] = Math.round(color.g * 255);
      data[i + 2] = Math.round(color.b * 255);
      data[i + 3] = state === 2 ? 255 : 128;
    }
  }
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
};

const buildGeometry = (): BufferGeometry => {
  const cells = SIZE * SUBDIVISIONS;
  const positions = new Float32Array((cells + 1) * (cells + 1) * 3);
  let v = 0;
  for (let r = 0; r <= cells; r += 1) {
    for (let c = 0; c <= cells; c += 1) {
      const x = c / SUBDIVISIONS;
      const z = r / SUBDIVISIONS;
      positions[v] = x;
      positions[v + 1] = dioramaHeightAt(x, z) + LIFT;
      positions[v + 2] = z;
      v += 3;
    }
  }
  const indices = new Uint32Array(cells * cells * 6);
  let i = 0;
  for (let r = 0; r < cells; r += 1) {
    for (let c = 0; c < cells; c += 1) {
      const a = r * (cells + 1) + c;
      const d = a + cells + 1;
      indices[i] = a; indices[i + 1] = d; indices[i + 2] = a + 1;
      indices[i + 3] = a + 1; indices[i + 4] = d; indices[i + 5] = d + 1;
      i += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
};

/** `walled`: dashes everywhere, no solid fill and no flat outline (the wall trial, diorama-territory-wall.ts).
 *  `garrisonGlow`: territory as the live game draws it today. Frontier is diagonal stripes over a faint wash
 *  (client-map-3d-frontier-hatch); settled land is the owner's colour strong at the rim, fading inward, with a
 *  thin darker line on the boundary (client-settled-edge-glow). */
export const createDioramaOwnershipOverlay = (walled = false, ownerOf?: (x: number, z: number) => number, garrisonGlow = false): DioramaOwnershipOverlay => {
  const ownerTexture = bakeOwnerTexture(ownerOf);
  const geometry = buildGeometry();
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: { uOwners: { value: ownerTexture }, uSize: { value: SIZE }, uWalled: { value: walled ? 1 : 0 }, uGlow: { value: garrisonGlow ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vWorld = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uOwners;
      uniform float uSize;
      uniform float uWalled;
      uniform float uGlow;
      varying vec2 vWorld;
      const float OUTLINE = 0.085;
      const float CASING = 0.022;
      vec4 ownerAt(vec2 tile) {
        if (tile.x < 0.0 || tile.y < 0.0 || tile.x >= uSize || tile.y >= uSize) return vec4(0.0);
        return texture2D(uOwners, (tile + 0.5) / uSize);
      }
      // 1 when the neighbouring tile belongs to someone else (or to nobody).
      float foreign(vec4 self, vec2 tile) {
        vec4 other = ownerAt(tile);
        return (other.a < mix(0.25, 0.75, uGlow) || distance(other.rgb, self.rgb) > 0.02) ? 1.0 : 0.0;
      }
      void main() {
        vec2 tile = floor(vWorld);
        vec2 f = vWorld - tile;
        vec4 self = ownerAt(tile);
        if (self.a < 0.25) discard;
        // Distance to the nearest edge of this tile that is a territory edge.
        float edge = 1.0;
        edge = min(edge, mix(1.0, f.x, foreign(self, tile + vec2(-1.0, 0.0))));
        edge = min(edge, mix(1.0, 1.0 - f.x, foreign(self, tile + vec2(1.0, 0.0))));
        edge = min(edge, mix(1.0, f.y, foreign(self, tile + vec2(0.0, -1.0))));
        edge = min(edge, mix(1.0, 1.0 - f.y, foreign(self, tile + vec2(0.0, 1.0))));
        // Inner corners: both side neighbours are ours but the diagonal is not.
        edge = min(edge, mix(1.0, max(f.x, f.y), foreign(self, tile + vec2(-1.0, -1.0))));
        edge = min(edge, mix(1.0, max(1.0 - f.x, f.y), foreign(self, tile + vec2(1.0, -1.0))));
        edge = min(edge, mix(1.0, max(f.x, 1.0 - f.y), foreign(self, tile + vec2(-1.0, 1.0))));
        edge = min(edge, mix(1.0, max(1.0 - f.x, 1.0 - f.y), foreign(self, tile + vec2(1.0, 1.0))));
        float aa = fwidth(vWorld.x) + fwidth(vWorld.y);
        float outline = 1.0 - smoothstep(OUTLINE - aa, OUTLINE + aa, edge);
        float casing = (1.0 - smoothstep(OUTLINE + CASING - aa, OUTLINE + CASING + aa, edge)) - outline;

        vec3 rgb = self.rgb;
        float alpha;
        outline *= 1.0 - uWalled;
        casing *= 1.0 - uWalled;
        if (self.a > 0.75 && uWalled < 0.5) {
          alpha = 0.86;
        } else {
          // Short straight diagonal dashes in world space, so they line up
          // across tiles: one angle, one weight, one spacing everywhere.
          float across = (vWorld.x + vWorld.y) * 0.70710678;
          float along = (vWorld.x - vWorld.y) * 0.70710678;
          float line = abs(fract(across * 3.0) - 0.5);
          float row = floor(across * 3.0);
          float dash = abs(fract(along * 1.35 + row * 0.5) - 0.5);
          float body = (1.0 - smoothstep(0.13 - aa * 3.0, 0.13 + aa * 3.0, line)) * (1.0 - smoothstep(0.3 - aa * 1.35, 0.3 + aa * 1.35, dash));
          alpha = body * 0.95;
        }
        alpha = max(alpha, outline);
        rgb = mix(rgb, rgb * 0.35, clamp(casing, 0.0, 1.0) * (1.0 - outline));
        alpha = max(alpha, clamp(casing, 0.0, 1.0) * 0.55);
        if (uGlow > 0.5 && self.a < 0.75) {
          // Frontier, as the live game draws it (DEFAULT_FRONTIER_HATCH): 4 stripe pairs a tile, 0.55 on a 0.1 wash, no outline.
          float t = (vWorld.x + vWorld.y) * 4.0;
          float fw = fwidth(t);
          float stripe = smoothstep(0.25 - fw * 0.75, 0.25 + fw * 0.75, abs(fract(t) - 0.5));
          rgb = self.rgb;
          alpha = mix(mix(0.1, 0.55, stripe), 0.325, smoothstep(0.2, 0.5, fw));
        } else if (uGlow > 0.5) {
          // DEFAULT_SETTLED_EDGE_GLOW: rim 0.85, interior 0.35, one tile wide, boundary line 0.035 at 0.55 of the colour.
          alpha = mix(0.85, 0.35, smoothstep(0.0, 1.0, edge));
          float boundary = 1.0 - smoothstep(0.035 - aa, 0.035 + aa, edge);
          rgb = mix(self.rgb, self.rgb * 0.55, boundary);
          alpha = max(alpha, boundary * 0.95);
        }
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(rgb, alpha);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "diorama-ownership";
  mesh.renderOrder = 3;
  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      ownerTexture.dispose();
    }
  };
};
