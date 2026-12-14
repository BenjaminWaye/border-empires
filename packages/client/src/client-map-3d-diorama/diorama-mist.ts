// Wisps of mist that hang at the foot of the rock, as in the Diorama style
// reference. Soft camera-facing puffs that drift slowly; they sit low, so they
// veil the scree and the base of the faces without hiding owned land.

import { CanvasTexture, Sprite, SpriteMaterial, type Scene } from "three";
import { dioramaSurfaceAt } from "./diorama-height.js";
import { dioramaOwnershipAt } from "./diorama-slice-map.js";
import type { DioramaBounds } from "./diorama-terrain.js";

export type DioramaMist = { readonly count: number; readonly tick: (seconds: number) => void; readonly dispose: () => void };

const puffTexture = (): CanvasTexture => {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "rgba(255,255,255,0.9)");
    gradient.addColorStop(0.45, "rgba(255,255,255,0.4)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  return new CanvasTexture(canvas);
};

const hash = (x: number, z: number, salt: number): number => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 53.3) * 43758.5453;
  return h - Math.floor(h);
};

/** Mist never drifts over owned land: ownership marks stay uncovered. */
const nearOwnedLand = (x: number, z: number): boolean => {
  for (let dz = -2; dz <= 2; dz += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      if (dioramaOwnershipAt(Math.floor(x) + dx, Math.floor(z) + dz).state !== 0) return true;
    }
  }
  return false;
};

export const createDioramaMist = (scene: Scene, bounds: DioramaBounds): DioramaMist => {
  const texture = puffTexture();
  const material = new SpriteMaterial({ map: texture, transparent: true, opacity: 0.42, depthWrite: false, fog: false });
  const puffs: { readonly sprite: Sprite; readonly x: number; readonly z: number; readonly phase: number }[] = [];
  for (let gz = bounds.minZ; gz < bounds.maxZ; gz += 1) {
    for (let gx = bounds.minX; gx < bounds.maxX; gx += 1) {
      for (let i = 0; i < 2; i += 1) {
        const x = gx + hash(gx, gz, 1 + i);
        const z = gz + hash(gx, gz, 5 + i);
        const surface = dioramaSurfaceAt(x, z);
        // Only where rock meets plain: on the apron and the lowest faces.
        if (surface.mountain < 0.12 || surface.mountain > 0.75 || hash(gx, gz, 9 + i) > 0.55) continue;
        if (nearOwnedLand(x, z)) continue;
        const sprite = new Sprite(material);
        const size = 1.8 + hash(gx, gz, 13 + i) * 2.4;
        sprite.scale.set(size * 1.7, size * 0.75, 1);
        sprite.position.set(x, surface.height + 0.4 + hash(gx, gz, 17 + i) * 0.35, z);
        sprite.renderOrder = 4;
        scene.add(sprite);
        puffs.push({ sprite, x, z, phase: hash(gx, gz, 21 + i) * Math.PI * 2 });
      }
    }
  }
  return {
    count: puffs.length,
    tick: (seconds) => {
      for (const puff of puffs) {
        puff.sprite.position.x = puff.x + Math.sin(seconds * 0.05 + puff.phase) * 0.5;
        puff.sprite.position.z = puff.z + Math.cos(seconds * 0.04 + puff.phase) * 0.3;
      }
    },
    dispose: () => {
      for (const puff of puffs) scene.remove(puff.sprite);
      material.dispose();
      texture.dispose();
    }
  };
};
