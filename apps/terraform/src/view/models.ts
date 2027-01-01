import { BoxGeometry, type BufferGeometry, ConeGeometry, CylinderGeometry, DoubleSide, IcosahedronGeometry, MeshStandardMaterial, SphereGeometry, TorusGeometry, type Material, type Texture } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Look } from "../rules/content.js";

// Colony architecture: white shells, dark footings, warm light and one band in the House's colour.
export type Finish = "shell" | "dark" | "accent" | "glass" | "glow" | "leaf" | "panel";
export type ModelId = Look | "camp" | "city0" | "city1" | "city2" | "city3" | "levee" | "pier" | "path" | "glade" | "lighthouse" | "fountain" | "treehouse" | "pavilion" | "crane" | "windmill";
export type Model = { readonly parts: readonly { readonly finish: Finish; readonly geometry: BufferGeometry }[] };

export const createFinishes = (environment: Texture): Record<Finish, Material> => {
  const metal = (color: string, roughness: number, metalness: number): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness, metalness, envMap: environment, envMapIntensity: 0.6 });
  return {
    shell: metal("#e6e0d4", 0.55, 0.1),
    dark: metal("#3a3f48", 0.6, 0.45),
    accent: metal("#ffffff", 0.5, 0.15),
    glass: new MeshStandardMaterial({ color: "#a9e4ee", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.34, envMap: environment, envMapIntensity: 1.4, side: DoubleSide, depthWrite: false }),
    glow: new MeshStandardMaterial({ color: "#5a3a12", emissive: "#ffb648", emissiveIntensity: 1.5, roughness: 0.6 }),
    leaf: new MeshStandardMaterial({ color: "#5f9a3f", roughness: 0.9 }),
    panel: metal("#1d3d78", 0.22, 0.55)
  };
};

type Bag = Map<Finish, BufferGeometry[]>;
const kit = (): { bag: Bag; add: (finish: Finish, geometry: BufferGeometry, x: number, y: number, z: number, turn?: number) => void } => {
  const bag: Bag = new Map();
  return { bag, add: (finish, geometry, x, y, z, turn = 0) => { const plain = geometry.index ? geometry.toNonIndexed() : geometry; plain.rotateY(turn).translate(x, y, z); bag.set(finish, [...(bag.get(finish) ?? []), plain]); } };
};
const box = (w: number, h: number, d: number): BufferGeometry => new BoxGeometry(w, h, d);
const tube = (top: number, bottom: number, h: number, sides = 20): BufferGeometry => new CylinderGeometry(top, bottom, h, sides);
const domeShell = (r: number): BufferGeometry => new SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);

const build = (id: ModelId): Bag => {
  const { bag, add } = kit();
  const dome = (x: number, z: number, r: number, planted = true): void => {
    add("dark", tube(r * 1.08, r * 1.16, 0.09, 28), x, 0.03, z);
    add("accent", new TorusGeometry(r * 1.04, 0.025, 6, 32).rotateX(Math.PI / 2), x, 0.09, z);
    add("glass", domeShell(r), x, 0.08, z);
    if (planted) for (let i = 0; i < 4; i += 1) { const a = i * 1.7 + r; add("leaf", new IcosahedronGeometry(r * 0.2, 0), x + Math.cos(a) * r * 0.5, 0.08 + r * 0.15, z + Math.sin(a) * r * 0.5); }
    add("shell", tube(r * 0.13, r * 0.17, r * 0.62, 8), x, 0.08 + r * 0.31, z);
    add("glow", tube(r * 0.14, r * 0.14, r * 0.06, 8), x, 0.08 + r * 0.45, z);
  };
  const tower = (x: number, z: number, h: number, w: number): void => {
    add("shell", tube(w * 0.8, w, h, 8), x, h / 2, z, Math.PI / 8);
    for (let y = h * 0.25; y < h * 0.9; y += 0.17) add("glow", tube(w * 0.93, w * 0.95, 0.025, 8), x, y, z, Math.PI / 8);
    add("accent", tube(w * 0.84, w * 0.84, 0.05, 8), x, h, z, Math.PI / 8);
    add("dark", tube(0.012, 0.02, 0.25, 5), x, h + 0.13, z);
  };
  const block = (x: number, z: number, w: number, h: number, d: number, turn = 0): void => {
    add("shell", box(w, h, d), x, h / 2, z, turn);
    add("glow", box(w * 1.01, 0.03, d * 1.01), x, h * 0.6, z, turn);
    add("dark", box(w * 0.9, 0.03, d * 0.9), x, h + 0.015, z, turn);
  };
  switch (id) {
    case "camp":
      add("dark", tube(0.16, 0.2, 0.05, 6), 0, 0.02, 0);
      add("shell", tube(0.025, 0.035, 0.75, 6), 0, 0.38, 0);
      add("accent", box(0.34, 0.19, 0.012), 0.18, 0.63, 0);
      add("glow", new SphereGeometry(0.035, 8, 6), 0, 0.78, 0);
      break;
    // Reaches out along +x from the edge of a seaside city.
    case "pier":
      add("shell", box(1.25, 0.05, 0.2), 1.55, 0.02, 0);
      add("shell", box(0.2, 0.05, 0.7), 1.95, 0.02, 0);
      for (const [x, z] of [[1.2, 0.08], [1.2, -0.08], [1.7, 0.08], [1.7, -0.08], [1.95, 0.32], [1.95, -0.32]] as const) add("dark", tube(0.03, 0.03, 1.1, 5), x, -0.5, z);
      for (const z of [0.3, -0.3]) add("glow", new SphereGeometry(0.04, 8, 6), 1.95, 0.14, z);
      for (const [x, z] of [[1.6, 0.42], [2.25, -0.12]] as const) {
        add("shell", box(0.34, 0.09, 0.14), x, -0.42, z);
        add("dark", tube(0.01, 0.01, 0.42, 4), x, -0.2, z);
        add("accent", new ConeGeometry(0.15, 0.34, 3), x, -0.14, z);
      }
      break;
    case "path":
      add("shell", tube(0.1, 0.12, 0.05, 7), 0, 0.02, 0.07);
      add("dark", tube(0.08, 0.09, 0.05, 6), 0.09, 0.015, -0.1);
      add("dark", tube(0.01, 0.014, 0.24, 5), 0.02, 0.12, 0.2);
      add("glow", new SphereGeometry(0.035, 7, 5), 0.02, 0.26, 0.2);
      break;
    case "glade":
      add("panel", tube(0.36, 0.36, 0.02, 20), 0, 0.07, 0);
      add("dark", tube(0.4, 0.44, 0.06, 20), 0, 0.025, 0);
      for (let i = 0; i < 9; i += 1) add("dark", new IcosahedronGeometry(0.05 + (i % 3) * 0.015, 0), Math.cos(i * 0.7) * 0.42, 0.03, Math.sin(i * 0.7) * 0.42);
      for (let i = 0; i < 16; i += 1) { const a = i * 2.4; const r = 0.5 + (i % 4) * 0.07; add("leaf", tube(0.006, 0.01, 0.12, 4), Math.cos(a) * r, 0.06, Math.sin(a) * r); add(i % 3 ? "accent" : "shell", new IcosahedronGeometry(0.036, 0), Math.cos(a) * r, 0.13, Math.sin(a) * r); }
      break;
    case "lighthouse":
      add("dark", tube(0.26, 0.3, 0.1, 10), 0, 0.04, 0);
      add("shell", tube(0.12, 0.2, 1.3, 14), 0, 0.72, 0);
      for (const y of [0.45, 0.85]) add("accent", tube(0.185 - y * 0.06, 0.195 - y * 0.06, 0.16, 14), 0, y, 0);
      add("dark", tube(0.2, 0.2, 0.04, 14), 0, 1.38, 0);
      add("glow", tube(0.11, 0.11, 0.2, 12), 0, 1.5, 0);
      add("accent", new ConeGeometry(0.19, 0.2, 12), 0, 1.7, 0);
      break;
    case "fountain":
      add("dark", tube(0.42, 0.46, 0.08, 24), 0, 0.03, 0);
      add("panel", tube(0.36, 0.36, 0.03, 24), 0, 0.08, 0);
      add("shell", tube(0.05, 0.09, 0.4, 10), 0, 0.24, 0);
      add("shell", tube(0.2, 0.06, 0.07, 18), 0, 0.45, 0);
      add("glass", new ConeGeometry(0.16, 0.36, 12), 0, 0.64, 0);
      for (let i = 0; i < 12; i += 1) { const a = i * 0.524; add("leaf", new IcosahedronGeometry(0.085, 0), Math.cos(a) * 0.54, 0.06, Math.sin(a) * 0.54); add(i % 2 ? "accent" : "glow", new IcosahedronGeometry(0.045, 0), Math.cos(a) * 0.54, 0.15, Math.sin(a) * 0.54); }
      break;
    // Stands above the trees around it.
    case "treehouse":
      add("dark", tube(0.09, 0.17, 1.5, 8), 0, 0.75, 0);
      for (const [y, r0] of [[0.85, 0.46], [1.3, 0.34]] as const) { add("dark", tube(r0, r0 * 0.9, 0.05, 8), 0, y, 0); add("shell", tube(r0 * 0.6, r0 * 0.66, 0.24, 8), 0, y + 0.15, 0); add("glow", tube(r0 * 0.67, r0 * 0.67, 0.05, 8), 0, y + 0.15, 0); add("accent", new ConeGeometry(r0 * 0.95, 0.24, 8), 0, y + 0.39, 0); }
      for (let i = 0; i < 6; i += 1) add("glow", new SphereGeometry(0.035, 7, 5), Math.cos(i * 1.047) * 0.45, 0.76, Math.sin(i * 1.047) * 0.45);
      break;
    case "pavilion":
      for (let i = 0; i < 6; i += 1) { const a = i * 1.047; add("dark", tube(0.03, 0.03, 1.1, 5), Math.cos(a) * 0.42, -0.25, Math.sin(a) * 0.42); add("glow", new SphereGeometry(0.04, 7, 5), Math.cos(a) * 0.5, 0.4, Math.sin(a) * 0.5); }
      add("shell", tube(0.54, 0.54, 0.05, 6), 0, 0.28, 0);
      add("glass", domeShell(0.36), 0, 0.3, 0);
      add("shell", tube(0.3, 0.33, 0.1, 6), 0, 0.35, 0);
      add("accent", new ConeGeometry(0.44, 0.22, 6), 0, 0.72, 0);
      add("shell", box(0.7, 0.04, 0.13), 0.85, 0.27, 0);
      break;
    case "crane":
      add("dark", tube(0.2, 0.26, 0.1, 8), 0, 0.04, 0);
      add("accent", box(0.1, 1.5, 0.1), 0, 0.8, 0);
      add("accent", box(1.3, 0.08, 0.08), 0.3, 1.52, 0);
      add("dark", box(0.22, 0.2, 0.16), -0.36, 1.44, 0);
      add("dark", tube(0.01, 0.01, 0.6, 4), 0.8, 1.2, 0);
      add("shell", box(0.24, 0.18, 0.18), 0.8, 0.85, 0);
      add("glow", new SphereGeometry(0.045, 7, 5), 0, 1.62, 0);
      break;
    case "windmill":
      add("shell", tube(0.13, 0.24, 1.35, 10), 0, 0.68, 0);
      add("accent", new ConeGeometry(0.2, 0.26, 10), 0, 1.47, 0);
      add("dark", tube(0.04, 0.04, 0.16, 8).rotateX(Math.PI / 2), 0, 1.3, 0.2);
      for (let i = 0; i < 4; i += 1) add(i % 2 ? "shell" : "accent", box(0.13, 0.66, 0.02).translate(0, 0.38, 0).rotateZ(i * 1.571 + 0.5), 0, 1.3, 0.28);
      add("glow", box(0.09, 0.12, 0.02), 0, 0.5, 0.21);
      break;
    case "levee":
      for (let i = 0; i < 6; i += 1) {
        const a = (Math.PI / 3) * i;
        add("dark", box(0.2, 0.42, 1.5), Math.cos(a) * 1.27, 0.12, Math.sin(a) * 1.27, -a);
        add("shell", box(0.12, 0.08, 1.46), Math.cos(a) * 1.27, 0.36, Math.sin(a) * 1.27, -a);
        add("accent", tube(0.05, 0.07, 0.6, 6), Math.cos(a + 0.52) * 1.44, 0.2, Math.sin(a + 0.52) * 1.44);
      }
      break;
    case "city0": case "city1": case "city2": case "city3": {
      const level = Number(id.at(-1));
      dome(0, 0, 0.5);
      dome(0.68, 0.3, 0.27);
      dome(-0.55, 0.5, 0.3);
      block(-0.62, -0.32, 0.3, 0.16, 0.22, 0.4);
      add("dark", box(0.5, 0.05, 0.08), 0.42, 0.06, 0.18, -0.4);
      if (level >= 1) { tower(0.5, -0.55, 0.85, 0.13); tower(0.76, -0.3, 0.55, 0.11); block(0.05, 0.85, 0.42, 0.2, 0.2, 0.1); dome(-0.2, -0.85, 0.26); }
      if (level >= 2) { tower(0.2, -0.75, 1.35, 0.16); tower(-0.85, 0.08, 0.95, 0.13); tower(0.62, 0.78, 0.7, 0.12); block(-0.5, -0.72, 0.3, 0.32, 0.24, 0.9); block(1, 0.05, 0.22, 0.26, 0.3, 0.2); }
      if (level >= 3) { tower(0, 0, 2.3, 0.2); dome(0, 0, 0.62); for (const y of [0.9, 1.5]) add("accent", new TorusGeometry(0.42, 0.035, 6, 28).rotateX(Math.PI / 2), 0, y, 0); }
      break;
    }
    case "reactor":
      add("dark", tube(0.72, 0.78, 0.07, 6), 0, 0.03, 0);
      for (const [x, z, s] of [[-0.28, -0.12, 1], [0.32, 0.2, 0.78]] as const) {
        add("shell", tube(0.17 * s, 0.29 * s, 0.75 * s, 24), x, 0.375 * s + 0.05, z);
        add("accent", tube(0.185 * s, 0.185 * s, 0.05, 24), x, 0.7 * s + 0.05, z);
        add("glow", tube(0.13 * s, 0.13 * s, 0.03, 20), x, 0.755 * s + 0.05, z);
      }
      block(0.2, -0.38, 0.4, 0.2, 0.24, 0.3);
      add("dark", tube(0.035, 0.035, 0.6, 8).rotateZ(Math.PI / 2), 0, 0.14, 0.42);
      break;
    case "solar":
      for (let row = 0; row < 3; row += 1) for (let col = 0; col < 2; col += 1) {
        const x = (col - 0.5) * 0.78;
        const z = (row - 1) * 0.5;
        add("dark", tube(0.02, 0.03, 0.2, 6), x, 0.1, z);
        add("panel", box(0.66, 0.02, 0.36).rotateX(0.5), x, 0.24, z);
        add("accent", box(0.68, 0.03, 0.025), x, 0.33, z - 0.16);
      }
      block(0, 0.98, 0.26, 0.17, 0.18);
      break;
    case "greenhouse":
      for (const z of [-0.45, 0, 0.45]) {
        add("dark", box(1.2, 0.06, 0.34), 0, 0.03, z);
        add("glass", new CylinderGeometry(0.17, 0.17, 1.16, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), 0, 0.06, z);
        for (let i = -2; i <= 2; i += 1) add("leaf", new IcosahedronGeometry(0.075, 0), i * 0.22, 0.12, z);
        add("accent", box(0.03, 0.2, 0.36), 0.6, 0.12, z);
      }
      block(-0.78, 0, 0.2, 0.28, 0.5);
      break;
    case "mine":
      add("dark", tube(0.42, 0.5, 0.06, 10), 0.18, 0.03, 0.1);
      for (const [x, z] of [[-0.02, -0.1], [0.38, -0.1], [0.38, 0.3], [-0.02, 0.3]] as const) add("shell", tube(0.02, 0.03, 0.9, 5), x, 0.47, z);
      add("accent", box(0.5, 0.06, 0.5), 0.18, 0.9, 0.1);
      add("glow", tube(0.09, 0.02, 0.8, 8), 0.18, 0.45, 0.1);
      block(-0.55, 0.25, 0.42, 0.26, 0.34, 0.2);
      add("dark", new ConeGeometry(0.27, 0.25, 9), -0.45, 0.12, -0.5);
      add("dark", box(0.75, 0.05, 0.1).rotateZ(0.3), -0.2, 0.28, -0.32);
      break;
    case "lab":
      block(-0.3, 0.1, 0.62, 0.26, 0.42, 0.15);
      block(-0.35, 0.05, 0.3, 0.46, 0.26, 0.15);
      add("dark", tube(0.04, 0.07, 0.4, 8), 0.45, 0.2, -0.15);
      add("shell", new SphereGeometry(0.34, 20, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38).rotateX(0.65), 0.45, 0.72, -0.15);
      add("accent", tube(0.012, 0.012, 0.3, 5).rotateX(0.65), 0.45, 0.6, -0.05);
      dome(0.35, 0.55, 0.22, false);
      break;
    case "market":
      add("dark", tube(0.85, 0.9, 0.05, 6), 0, 0.02, 0);
      for (let i = 0; i < 3; i += 1) { const a = i * 2.1; block(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.42, 0.2 + i * 0.07, 0.3, -a); }
      add("accent", new ConeGeometry(0.34, 0.24, 6), 0, 0.42, 0);
      add("shell", tube(0.05, 0.05, 0.36, 6), 0, 0.18, 0);
      for (const [x, z] of [[-0.1, -0.68], [0.12, -0.7], [0, -0.55]] as const) add("panel", box(0.16, 0.12, 0.1), x, 0.1, z);
      break;
    case "tower":
      add("dark", tube(0.6, 0.75, 0.12, 8), 0, 0.06, 0);
      add("shell", tube(0.06, 0.24, 3.4, 12), 0, 1.75, 0);
      for (const y of [0.7, 1.4, 2.1, 2.8]) add("glow", new TorusGeometry(0.24 - y * 0.05, 0.02, 6, 20).rotateX(Math.PI / 2), 0, y, 0);
      add("accent", tube(0.2, 0.1, 0.16, 12), 0, 3.4, 0);
      for (let i = 0; i < 3; i += 1) block(Math.cos(i * 2.1) * 0.55, Math.sin(i * 2.1) * 0.55, 0.26, 0.22, 0.26, i);
      break;
      // The three wonders stand above everything else on the planet.
    case "worldtree":
      add("dark", tube(0.16, 0.42, 2.1, 9), 0, 1.05, 0);
      for (let i = 0; i < 6; i += 1) { const a = i * 1.047; add("dark", tube(0.05, 0.14, 0.7, 6).rotateZ(1.1), -Math.cos(a) * 0.38, 0.12, Math.sin(a) * 0.38, a); }
      for (let i = 0; i < 11; i += 1) { const a = i * 2.4; const r = Math.sqrt(i / 11) * 0.95; add("leaf", new IcosahedronGeometry(0.44 - r * 0.12, 1).scale(1.1, 0.66, 1.1), Math.cos(a) * r, 2.35 - r * 0.42, Math.sin(a) * r); }
      for (let i = 0; i < 14; i += 1) { const a = i * 2.4 + 0.6; const r = 0.4 + (i % 4) * 0.18; add("glow", new SphereGeometry(0.045, 7, 5), Math.cos(a) * r, 1.75 + (i % 3) * 0.1, Math.sin(a) * r); }
      add("accent", new TorusGeometry(0.5, 0.03, 6, 28).rotateX(Math.PI / 2), 0, 0.5, 0);
      break;
    case "arch":
      add("dark", tube(0.85, 0.95, 0.08, 6), 0, 0.03, 0);
      add("shell", new TorusGeometry(0.72, 0.11, 10, 30, Math.PI).scale(1, 1.7, 1), 0, 0.08, 0);
      add("accent", new TorusGeometry(0.6, 0.03, 8, 30, Math.PI).scale(1, 1.75, 1), 0, 0.08, 0);
      add("shell", new TorusGeometry(0.72, 0.08, 10, 30, Math.PI).scale(1, 1.25, 1), 0, 0.08, 0, Math.PI / 2);
      add("glow", new SphereGeometry(0.13, 14, 10), 0, 1.02, 0);
      for (let i = 0; i < 6; i += 1) add("glow", new SphereGeometry(0.04, 7, 5), Math.cos(i * 1.047) * 0.82, 0.12, Math.sin(i * 1.047) * 0.82);
      break;
    case "seacrown":
      add("dark", tube(0.72, 0.8, 0.1, 24), 0, 0.04, 0);
      add("panel", tube(0.62, 0.62, 0.04, 24), 0, 0.11, 0);
      for (let i = 0; i < 8; i += 1) { const a = i * 0.785; const high = i % 2 ? 1.1 : 1.65; add("shell", tube(0.02, 0.1, high, 6), Math.cos(a) * 0.62, high / 2 + 0.1, Math.sin(a) * 0.62); add("glow", new SphereGeometry(0.055, 8, 6), Math.cos(a) * 0.62, high + 0.14, Math.sin(a) * 0.62); }
      add("accent", new TorusGeometry(0.62, 0.04, 8, 32).rotateX(Math.PI / 2), 0, 0.55, 0);
      add("glass", domeShell(0.45), 0, 0.12, 0);
      break;
  }
  return bag;
};

export const createModel = (id: ModelId): Model => ({
  parts: [...build(id)].map(([finish, list]) => {
    const merged = mergeGeometries(list.map((geometry) => { geometry.deleteAttribute("uv"); return geometry; }));
    return { finish, geometry: merged };
  })
});
