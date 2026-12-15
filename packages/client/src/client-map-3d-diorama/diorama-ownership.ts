// Ownership overlay for the Diorama slice: territory as the live true-3D map
// draws it (owner, 2026-12-15, "like it works today"), with the live values.
//  - frontier (all land in reach that is not garrisoned): diagonal stripes
//    over a faint wash, no outline (client-map-3d-frontier-hatch);
//  - garrisoned land: the owner's colour strong at the rim, fading inward,
//    with a thin darker line on the boundary (client-settled-edge-glow);
//  - never on sea or mountain; unlit and drawn over the ground, so terrain
//    colour and shadows never dim it. Only models and tree crowns stand in
//    front.

import { BufferAttribute, BufferGeometry, Color, DataTexture, Mesh, NearestFilter, RGBAFormat, ShaderMaterial, UnsignedByteType, Vector3 } from "three";
import { dioramaHeightAt } from "./diorama-height.js";
import { DIORAMA_OWNER_COLORS, DIORAMA_SLICE_SIZE, dioramaBuildings, dioramaOwnershipAt } from "./diorama-slice-map.js";

export type DioramaOwnershipOverlay = { readonly mesh: Mesh; readonly dispose: () => void };

/** Clearance above the ground so the overlay never z-fights the terrain. */
// The game's own figure (OVERLAY_RISE_ABOVE_HEIGHTFIELD): below the top of a town's base (TOWN_BASE_LIFT, 0.016),
// so the marks never paint over a marker's marble.
const LIFT = 0.012;
// Same density as the terrain mesh, so the overlay follows every bump and the
// ground never pokes through an outline.
const SUBDIVISIONS = 12;
const SIZE = DIORAMA_SLICE_SIZE;
// A town stands on an octagonal marble base with a brass band and a flared
// wall below its top. Those sit lower than the marks do, so the marks are cut
// away over the base's whole footprint: nothing is painted on a marker.
// The cut is the base's flat-to-flat half-width as it stands in the slice
// (measured from the Town story: 0.36 of a tile) plus a hair for the band.
const TOWN_BASE_CUT = 0.395;
const MAX_CUTS = 8;

/** (x, z, half-width) of each town base in the slice. */
const baseCuts = (): Vector3[] => {
  const cuts = dioramaBuildings().filter((building) => building.kind === "TOWN").map((building) => new Vector3(building.x + 0.5, building.z + 0.5, TOWN_BASE_CUT));
  while (cuts.length < MAX_CUTS) cuts.push(new Vector3(-99, -99, 0));
  return cuts.slice(0, MAX_CUTS);
};

/** rgb = owner colour, alpha = 0 unowned, 128 dashes, 255 garrison fill. */
const bakeOwnerTexture = (ownerOf: (x: number, z: number) => number): DataTexture => {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let z = 0; z < SIZE; z += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const held = dioramaOwnershipAt(x, z);
      const owner = ownerOf(x, z);
      const state = owner === 0 ? 0 : held.state === 2 ? 2 : 1;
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

/** `ownerOf` says whose land a tile is shown as; garrisoned tiles are those the slice map marks so. */
export const createDioramaOwnershipOverlay = (ownerOf: (x: number, z: number) => number): DioramaOwnershipOverlay => {
  const ownerTexture = bakeOwnerTexture(ownerOf);
  const geometry = buildGeometry();
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // No polygon offset: it would pull the marks in front of the towns' low marble bases.
    uniforms: { uOwners: { value: ownerTexture }, uSize: { value: SIZE }, uCuts: { value: baseCuts() } },
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vWorld = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uOwners;
      uniform float uSize;
      uniform vec3 uCuts[8];
      varying vec2 vWorld;
      vec4 ownerAt(vec2 tile) {
        if (tile.x < 0.0 || tile.y < 0.0 || tile.x >= uSize || tile.y >= uSize) return vec4(0.0);
        return texture2D(uOwners, (tile + 0.5) / uSize);
      }
      // 1 when the neighbouring tile is not the same owner's garrisoned land.
      float foreign(vec4 self, vec2 tile) {
        vec4 other = ownerAt(tile);
        return (other.a < 0.75 || distance(other.rgb, self.rgb) > 0.02) ? 1.0 : 0.0;
      }
      void main() {
        vec2 tile = floor(vWorld);
        vec2 f = vWorld - tile;
        vec4 self = ownerAt(tile);
        if (self.a < 0.25) discard;
        // Distance to the nearest edge of this tile where garrisoned land ends.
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
        vec3 rgb = self.rgb;
        float alpha;
        if (self.a < 0.75) {
          // DEFAULT_FRONTIER_HATCH: 4 stripe pairs a tile, 0.55 on a 0.1 wash.
          float t = (vWorld.x + vWorld.y) * 4.0;
          float fw = fwidth(t);
          float stripe = smoothstep(0.25 - fw * 0.75, 0.25 + fw * 0.75, abs(fract(t) - 0.5));
          alpha = mix(mix(0.1, 0.55, stripe), 0.325, smoothstep(0.2, 0.5, fw));
        } else {
          // DEFAULT_SETTLED_EDGE_GLOW: rim 0.85, interior 0.35, one tile wide, boundary line 0.035 at 0.55 of the colour.
          alpha = mix(0.85, 0.35, smoothstep(0.0, 1.0, edge));
          float boundary = 1.0 - smoothstep(0.035 - aa, 0.035 + aa, edge);
          rgb = mix(self.rgb, self.rgb * 0.55, boundary);
          alpha = max(alpha, boundary * 0.95);
        }
        for (int k = 0; k < 8; k += 1) {
          // Distance to an octagon whose flats face the axes and diagonals.
          vec2 q = abs(vWorld - uCuts[k].xy);
          float octagon = max(max(q.x, q.y), (q.x + q.y) * 0.70710678);
          alpha *= smoothstep(uCuts[k].z - aa, uCuts[k].z + aa, octagon);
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
