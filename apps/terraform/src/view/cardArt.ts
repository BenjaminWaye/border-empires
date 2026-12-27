// Every project card shows a small scene of what it does, built from the same models as the map.
import { ACESFilmicToneMapping, AmbientLight, BoxGeometry, type BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, IcosahedronGeometry, type Material, Mesh, MeshStandardMaterial, type Object3D, PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3, WebGLRenderer } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createLeafGeometry, createPineGeometry, createSpruceGeometry } from "@client/client-map-3d-trees/client-map-3d-tree-models.js";
import { createAfcOverlayGroup } from "@client/client-map-3d-afc-module-family.js";
import { projectOf, type Project } from "../rules/content.js";
import { SCENES } from "./sceneArt.js";
import { hash } from "./layout.js";
import { createFinishes, createModel, type ModelId } from "./models.js";
import { elderTree, fishBody, grazer, paint, wing } from "./wildlife.js";

const SIZE = { width: 288, height: 176 };
const GROUND = { dust: "#b3592c", moss: "#8f8a3c", grass: "#6f9638", sea: "#17788a", snow: "#d9d2c8" } as const;
const SKY = { dust: "#a35a3a", day: "#79b4cf", dusk: "#54405f", night: "#1f2647" } as const;
const HORIZON = { dust: "#e0a070", day: "#e9f1dc", dusk: "#e08a68", night: "#5a5f96" } as const;
export type CardScene = { readonly ground: keyof typeof GROUND; readonly sky: keyof typeof SKY; readonly build: (kit: Kit) => void; /** How far away the camera stands. */ readonly far?: number; readonly high?: number };
type Kit = {
  readonly model: (id: ModelId, x?: number, z?: number, scale?: number, turn?: number) => void;
  readonly solid: (geometry: BufferGeometry, color: string, x: number, y: number, z: number, glow?: number) => Mesh;
  readonly thing: (geometry: BufferGeometry, x: number, y: number, z: number, scale?: number, turn?: number) => Mesh;
  readonly trees: (count: number, from: number, to: number, scale?: number) => void;
  readonly dots: (count: number, colors: readonly string[], size: number, spread: number, y?: number) => void;
  readonly streak: (color: string, x: number, y: number, z: number, long: number, wide: number) => void;
};

const each = (n: number, act: (i: number, x: number, z: number) => void, radius: number): void => { for (let i = 0; i < n; i += 1) act(i, Math.cos(i * 2.4) * radius * Math.sqrt((i + 0.5) / n), Math.sin(i * 2.4) * radius * Math.sqrt((i + 0.5) / n)); };
const flock = ({ thing }: Kit, colors: readonly string[], n: number): void => { for (let i = 0; i < n; i += 1) { const [x, y, z] = [(i - n / 2) * 0.42, 1.15 + hash(i, 3) * 0.8, hash(i, 4) * 0.9 - 0.3]; for (const side of [1, -1] as const) { const mesh = thing(paint(wing(side), colors[i % colors.length] ?? "#fff"), x, y, z, 2.1, 0.7); mesh.rotation.z = side * 0.45; } } };
const cloud = ({ solid }: Kit, x: number, y: number, z: number): void => { for (const [dx, r] of [[-0.42, 0.26], [0, 0.38], [0.42, 0.28]] as const) solid(new IcosahedronGeometry(r, 1), "#f4f1ea", x + dx, y + r * 0.3, z); };

const SETS: Readonly<Record<string, CardScene>> = {
  "ice-comet": { ground: "dust", sky: "night", build: ({ solid, streak }) => { streak("#bfeaff", 0.75, 1.75, -0.4, 2.4, 0.3); solid(new IcosahedronGeometry(0.42, 0), "#d8f3ff", -0.05, 1.05, -0.1, 0.35); solid(new TorusGeometry(0.62, 0.05, 6, 24).rotateX(Math.PI / 2), "#8fd8f0", -0.4, 0.08, 0.2, 0.4); } },
  "ember-shower": { ground: "dust", sky: "dusk", build: ({ solid, streak }) => { for (const [x, y, z] of [[-0.9, 1.2, 0], [0.1, 1.6, -0.5], [0.8, 0.9, 0.3], [-0.3, 0.6, 0.6]] as const) { solid(new IcosahedronGeometry(0.17, 0), "#ff8a3c", x, y, z, 1.6); streak("#ffb45e", x + 0.4, y + 0.42, z, 1, 0.13); } } },
  aquifer: { ground: "dust", sky: "day", build: ({ solid }) => { solid(new CylinderGeometry(0.75, 0.75, 0.06, 24), "#2ca3bd", 0, 0.04, 0); solid(new CylinderGeometry(0.06, 0.14, 1.5, 10), "#bfeeff", 0, 0.75, 0, 0.3); for (let i = 0; i < 9; i += 1) solid(new IcosahedronGeometry(0.09, 0), "#d8f6ff", Math.cos(i * 0.7) * 0.3, 1.45 - (i % 3) * 0.14, Math.sin(i * 0.7) * 0.3, 0.3); } },
  "seed-barrage": { ground: "moss", sky: "day", build: ({ solid, streak }) => { for (let i = 0; i < 7; i += 1) { const [x, y, z] = [(i - 3) * 0.42, 0.5 + hash(i, 1) * 1.2, hash(i, 2) - 0.5]; solid(new SphereGeometry(0.11, 8, 8).scale(0.8, 1.35, 0.8), "#9ccc4a", x, y, z); streak("#e8ffd0", x, y + 0.45, z, 0.7, 0.05); } } },
  "supply-drop": { ground: "dust", sky: "day", build: ({ solid }) => { solid(new BoxGeometry(0.62, 0.5, 0.5), "#d8a24a", 0, 0.62, 0); solid(new BoxGeometry(0.64, 0.1, 0.52), "#3a3f48", 0, 0.62, 0); solid(new SphereGeometry(0.72, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), "#f2ece0", 0, 1.15, 0); for (const x of [-0.45, 0.45]) solid(new CylinderGeometry(0.012, 0.012, 0.75, 4).rotateZ(x > 0 ? -0.4 : 0.4), "#efe6d6", x * 0.75, 1.15, 0); } },
  "algal-tide": { ground: "sea", sky: "day", build: ({ dots }) => { dots(60, ["#8fd14f", "#5fae3a", "#b9e86c"], 0.1, 1.45, 0.05); } },
  plankton: { ground: "sea", sky: "dusk", build: ({ solid }) => { each(46, (i, x, z) => solid(new SphereGeometry(0.045, 6, 5), i % 2 ? "#7ff5e0" : "#b6ff9a", x, 0.08 + hash(i, 1) * 0.1, z, 1.6), 1.5); } },
  "survey-prize": { ground: "dust", sky: "day", build: ({ model, solid }) => { model("camp", 0, 0, 1.7, 0.4); solid(new IcosahedronGeometry(0.2, 0), "#ffd65c", 0.75, 0.2, 0.35, 0.3); } },
  "sky-mirror": { ground: "dust", sky: "night", build: ({ solid, streak }) => { const dish = solid(new CylinderGeometry(0.75, 0.75, 0.04, 32), "#fff0c8", 0, 1.45, 0, 0.8); dish.rotation.set(0.7, 0, 0.35); solid(new TorusGeometry(0.76, 0.05, 8, 32).rotateX(Math.PI / 2), "#7a869a", 0, 1.45, 0).rotation.set(0.7, 0, 0.35); streak("#ffe39a", -0.35, 0.7, 0.2, 1.3, 0.34); } },
  embargo: { ground: "sea", sky: "dusk", build: ({ solid }) => { solid(new BoxGeometry(1.15, 0.22, 0.4), "#e6e0d4", -0.1, 0.14, -0.35); for (const x of [-0.45, -0.05, 0.3]) solid(new BoxGeometry(0.3, 0.24, 0.32), ["#d8a24a", "#5f8fb0", "#b0583e"][Math.round((x + 0.45) * 2.6)] ?? "#d8a24a", x, 0.37, -0.35); for (let i = 0; i < 6; i += 1) solid(new SphereGeometry(0.12, 10, 8), "#ff5a3c", (i - 2.5) * 0.48, 0.08, 0.55, 0.7); } },
  "crew-poaching": { ground: "dust", sky: "dusk", build: ({ solid, model }) => { model("lab", -0.65, -0.3, 0.7); for (let i = 0; i < 4; i += 1) { const x = 0.15 + i * 0.33; solid(new CylinderGeometry(0.06, 0.09, 0.26, 8), i === 3 ? "#ff8a3c" : "#e8e2d6", x, 0.15, 0.5 - i * 0.1); solid(new SphereGeometry(0.08, 10, 8), "#7fd8ee", x, 0.36, 0.5 - i * 0.1, 0.4); } } },
  "night-watch": { ground: "moss", sky: "night", build: ({ solid, streak }) => { solid(new CylinderGeometry(0.09, 0.2, 1.4, 8), "#d8d2c6", 0, 0.7, 0); solid(new SphereGeometry(0.17, 12, 10), "#ffd98a", 0, 1.5, 0, 2.4); solid(new ConeGeometry(0.26, 0.2, 8), "#3a3f48", 0, 1.74, 0); streak("#ffe7ae", 0.75, 1.15, 0.3, 1.5, 0.3); } },
  lichen: { ground: "dust", sky: "dust", build: ({ dots, solid }) => { dots(70, ["#b9c24e", "#dfe08a", "#8fa844"], 0.09, 1.5, 0.02); for (const x of [-0.7, 0.5]) solid(new IcosahedronGeometry(0.26, 0), "#7c4028", x, 0.12, -0.3); } },
  "tundra-moss": { ground: "snow", sky: "day", build: ({ dots }) => { dots(60, ["#6d8f4a", "#8fb05c", "#557a3c"], 0.12, 1.4, 0.02); } },
  grassland: { ground: "grass", sky: "day", build: ({ solid }) => { each(80, (i, x, z) => { solid(new ConeGeometry(0.025, 0.36 + hash(i, 1) * 0.2, 4), i % 3 ? "#8fbf46" : "#c5d86a", x, 0.18, z).rotation.z = hash(i, 2) * 0.5 - 0.25; }, 1.5); } },
  pollinators: { ground: "grass", sky: "day", build: (kit) => { each(26, (i, x, z) => { kit.solid(new CylinderGeometry(0.012, 0.016, 0.34, 4), "#5f8f34", x, 0.17, z); kit.solid(new IcosahedronGeometry(0.09, 0), ["#ffd24a", "#ff7fb0", "#ffffff", "#b58cff"][i % 4] ?? "#fff", x, 0.37, z); }, 1.35); for (const [x, y] of [[-0.6, 0.95], [0.2, 1.25], [0.75, 0.85]] as const) { kit.solid(new SphereGeometry(0.1, 10, 8).scale(1.4, 1, 1), "#ffc53a", x, y, 0.2); for (const side of [1, -1] as const) kit.thing(paint(wing(side), "#eefaff"), x, y + 0.08, 0.2, 1.3, 1.2); } } },
  herds: { ground: "grass", sky: "day", build: ({ thing }) => { for (const [x, z, t] of [[-0.75, 0.1, 0.7], [0.05, -0.35, 1.9], [0.6, 0.4, 0.4], [-0.15, 0.6, 2.6]] as const) thing(paint(grazer(), "#8a5a34"), x, 0, z, 3.1, t); } },
  "great-fish": { ground: "sea", sky: "day", far: 4.4, build: ({ thing, solid }) => { const fish = thing(paint(fishBody(), "#c7d8e2"), 0, 0.85, 0, 2.7, 1.35); fish.rotation.x = -0.45; for (let i = 0; i < 12; i += 1) solid(new IcosahedronGeometry(0.07, 0), "#e4fbff", -0.75 + hash(i, 1) * 0.6, 0.1 + hash(i, 2) * 0.6, hash(i, 3) * 0.5 - 0.2, 0.2); } },
  "first-rain": { ground: "moss", sky: "dusk", build: ({ solid }) => { for (const [x, y, r] of [[-0.6, 1.3, 0.42], [0, 1.4, 0.54], [0.62, 1.3, 0.4]] as const) solid(new IcosahedronGeometry(r, 1), "#c9d6e2", x, y, 0); for (let i = 0; i < 40; i += 1) solid(new BoxGeometry(0.02, 0.26, 0.02), "#8fd8ff", hash(i, 1) * 2.2 - 1.1, 0.15 + hash(i, 2) * 0.8, hash(i, 3) - 0.5, 0.4); } },
  "warm-currents": { ground: "sea", sky: "dusk", far: 4.4, build: ({ solid }) => { for (let i = 0; i < 3; i += 1) solid(new TorusGeometry(0.5 + i * 0.42, 0.05, 6, 40), ["#ff9a4a", "#ffc46b", "#ffe2a0"][i] ?? "#ffc46b", 0, 0.08, 0, 0.5).rotation.set(Math.PI / 2, 0, 0); } },
  orchards: { ground: "grass", sky: "day", build: (kit) => { for (let i = 0; i < 9; i += 1) { const [x, z] = [(i % 3) * 0.75 - 0.75, Math.floor(i / 3) * 0.6 - 0.6]; kit.solid(new CylinderGeometry(0.05, 0.07, 0.4, 5), "#7a5236", x, 0.2, z); kit.solid(new IcosahedronGeometry(0.3, 1), i % 2 ? "#ffb7d0" : "#ffe3ee", x, 0.6, z); } } },
  "river-trade": { ground: "sea", sky: "dusk", far: 4.4, build: ({ model, solid }) => { model("market", -0.6, -0.2, 0.85); for (const [x, z] of [[0.6, 0.5], [1.05, -0.2]] as const) { solid(new BoxGeometry(0.55, 0.14, 0.24), "#b0583e", x, 0.09, z); solid(new ConeGeometry(0.2, 0.6, 3), "#fff2c4", x, 0.5, z); } } },
  "open-air": { ground: "grass", sky: "day", build: ({ solid, trees }) => { trees(7, 0.9, 1.6, 0.8); for (const [x, z] of [[-0.5, 0.2], [0, -0.1], [0.5, 0.25]] as const) { solid(new CylinderGeometry(0.1, 0.13, 0.42, 7), "#f3ede2", x, 0.21, z); solid(new SphereGeometry(0.11, 10, 8), "#c98a62", x, 0.53, z); solid(new SphereGeometry(0.15, 10, 8), "#cfe9f2", x + 0.26, 0.15, z + 0.12, 0.4); } } },
  "great-migration": { ground: "grass", sky: "dusk", far: 5, build: ({ thing }) => { for (let i = 0; i < 9; i += 1) thing(paint(grazer(), i % 2 ? "#8a5a34" : "#6e4527"), (i % 3) * 0.75 - 0.75 + (hash(i, 1) - 0.5) * 0.3, 0, Math.floor(i / 3) * 0.6 - 0.6, 2.5, 0.6); } },
  songbirds: { ground: "grass", sky: "day", build: (kit) => { kit.trees(12, 0.2, 1.4, 0.95); flock(kit, ["#ff6b5e", "#ffd24a", "#5ec8ff", "#ff9ad5"], 6); } },
  "old-growth": { ground: "grass", sky: "day", far: 5.2, high: 1, build: ({ thing, trees }) => { thing(elderTree(), 0, 0, 0, 1); trees(9, 0.8, 1.5, 0.7); } },
  "magnetic-shield": { ground: "moss", sky: "night", far: 5.4, build: ({ model, solid }) => { model("city1", 0, 0, 0.8); const dome = solid(new SphereGeometry(1.25, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), "#7fe8ff", 0, 0, 0, 0.7); Object.assign(dome.material, { transparent: true, opacity: 0.26, side: DoubleSide, depthWrite: false }); } },
  "cloud-weavers": { ground: "moss", sky: "day", build: (kit) => { cloud(kit, -0.4, 1.35, 0); cloud(kit, 0.65, 1.6, -0.4); for (let i = 0; i < 16; i += 1) kit.solid(new CylinderGeometry(0.012, 0.012, 0.3, 4), "#8fdcff", (i % 8) * 0.24 - 0.95, 0.35 + hash(i, 1) * 0.7, hash(i, 2) * 0.6 - 0.2, 0.5); } },
  "shore-parks": { ground: "sea", sky: "day", build: ({ solid, trees }) => { solid(new CylinderGeometry(1.1, 1.2, 0.14, 7), "#7fa544", 0, 0.07, -0.2); trees(9, 0.3, 0.95, 0.85); solid(new BoxGeometry(1, 0.05, 0.22), "#efe6d6", 0.3, 0.13, 0.95); } },
  "guild-charter": { ground: "moss", sky: "day", far: 5.6, build: ({ model }) => { model("market", -0.8, 0.35, 0.62); model("mine", 0.75, 0.35, 0.62); model("reactor", 0, -0.75, 0.62); } },
  "city-league": { ground: "grass", sky: "day", far: 5.8, build: ({ model }) => { model("city2", -0.8, 0.1, 0.62); model("city2", 0.85, -0.2, 0.62, 1.2); } },
  "long-walk": { ground: "grass", sky: "day", build: ({ trees, solid }) => { trees(26, 0.35, 1.6, 0.8); for (let i = 0; i < 6; i += 1) solid(new CylinderGeometry(0.11, 0.12, 0.04, 7), "#efe6d6", Math.sin(i) * 0.14, 0.03, 1.4 - i * 0.42); } },
  "wild-census": { ground: "grass", sky: "dusk", far: 5.6, high: 1, build: ({ thing }) => { thing(elderTree(), -0.8, 0, 0, 0.85); thing(elderTree(), 0.75, 0, -0.4, 0.95, 2); thing(paint(grazer(), "#c48a52"), 0, 0, 0.75, 2.4, 1); } },
  "open-range": { ground: "grass", sky: "dust", build: ({ model, thing }) => { model("camp", -0.8, -0.1, 1.15); model("camp", 0.8, -0.4, 1.15); thing(paint(grazer(), "#8a5a34"), 0, 0, 0.45, 2.6, 1.3); } },
  "landing-day": { ground: "moss", sky: "dusk", build: ({ model, solid }) => { model("market", 0, 0, 0.8); for (let i = 0; i < 34; i += 1) solid(new BoxGeometry(0.07, 0.07, 0.01), ["#ffd65c", "#ff6b8e", "#7fd8ff", "#a8e05f"][i % 4] ?? "#fff", hash(i, 1) * 3 - 1.5, 0.7 + hash(i, 2) * 1.3, hash(i, 3) - 0.5, 0.7).rotation.set(i, i * 2, 0); } },
  "deep-bore": { ground: "dust", sky: "dusk", far: 3.7, build: ({ model, solid }) => { model("reactor", 0.2, 0, 1); for (let i = 0; i < 5; i += 1) solid(new CylinderGeometry(0.13, 0.16, 0.05, 9), "#ff7a2e", -0.95 + (i % 2) * 0.28, 0.03, -0.5 + i * 0.3, 1.5); } },
  "greenhouse-stacks": { ground: "moss", sky: "dust", far: 4.3, high: 0.75, build: (kit) => { kit.model("reactor"); for (const [x, y, z, r] of [[-0.35, 1.2, -0.2, 0.26], [-0.1, 1.6, -0.3, 0.34], [0.4, 1.05, 0.1, 0.2], [0.65, 1.4, 0, 0.27]] as const) kit.solid(new IcosahedronGeometry(r, 1), "#f0e6dc", x, y, z); } },
  biodome: { ground: "grass", sky: "day", far: 4, build: (kit) => { kit.trees(10, 0.15, 0.75, 0.7); const dome = kit.solid(new SphereGeometry(1, 30, 14, 0, Math.PI * 2, 0, Math.PI / 2), "#bff2ff", 0, 0, 0, 0.12); Object.assign(dome.material, { transparent: true, opacity: 0.3, side: DoubleSide, depthWrite: false, roughness: 0.1 }); kit.solid(new TorusGeometry(1.01, 0.06, 8, 36).rotateX(Math.PI / 2), "#e6e0d4", 0, 0.04, 0); } },
  harbour: { ground: "sea", sky: "day", far: 4.2, build: ({ model, solid }) => { solid(new CylinderGeometry(1.05, 1.15, 0.12, 7), "#8f8a3c", -0.45, 0, -0.35); model("market", -0.45, -0.35, 0.8); solid(new BoxGeometry(0.9, 0.05, 0.2), "#efe6d6", 0.75, 0.08, 0.3); solid(new BoxGeometry(0.6, 0.16, 0.26), "#b0583e", 0.95, 0.08, 0.72); solid(new ConeGeometry(0.22, 0.65, 3), "#ffb84a", 0.95, 0.5, 0.72); } },
  "world-archive": { ground: "moss", sky: "night", far: 4.1, build: ({ model, solid }) => { model("lab", 0, 0.1, 1.15); for (let i = 0; i < 5; i += 1) solid(new BoxGeometry(0.16, 0.9 + (i % 2) * 0.35, 0.16), "#9fe8ff", (i - 2) * 0.42, 0.5, -0.85, 0.9); } },
  "field-lab": { ground: "dust", sky: "day", far: 3.6, build: ({ model, dots }) => { model("lab"); dots(14, ["#8fb05c", "#b9c24e"], 0.09, 1.4); } },
  "geothermal-plant": { ground: "dust", sky: "day", far: 3.7, build: ({ model }) => model("reactor") },
  "world-tree": { ground: "grass", sky: "day", far: 7.4, high: 1.25, build: ({ model, trees }) => { model("worldtree", 0, 0, 1); trees(8, 1.3, 1.9, 0.6); } },
  "meeting-arch": { ground: "grass", sky: "dusk", far: 5.6, high: 0.75, build: ({ model }) => { model("arch", 0, 0, 1); } },
  "sea-crown": { ground: "sea", sky: "day", far: 6.4, high: 0.85, build: ({ model }) => { model("seacrown", 0, 0, 1); } },
  "seed-ark": { ground: "dust", sky: "night", build: ({ solid }) => { solid(new CylinderGeometry(0.42, 0.42, 1.05, 20), "#e6e0d4", 0, 0.75, 0); solid(new SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), "#a9e4ee", 0, 1.27, 0, 0.3); solid(new CylinderGeometry(0.44, 0.44, 0.09, 20), "#7fae3a", 0, 0.75, 0, 0.6); solid(new ConeGeometry(0.34, 0.5, 14).rotateX(Math.PI), "#ffb45e", 0, 0.02, 0, 1.8); } }
};

/** Paints a card's scene the first time it is asked for, then keeps it. */
export const createCardArt = (): ((id: string) => string) => {
  const made = new Map<string, string>();
  let studio: { renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; draw: (id: string) => string } | undefined;
  const open = (): NonNullable<typeof studio> => {
    const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE.width, SIZE.height, false);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    const scene = new Scene();
    const camera = new PerspectiveCamera(32, SIZE.width / SIZE.height, 0.1, 60);
    const air = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const finishes = createFinishes(air);
    const sun = new DirectionalLight("#fff0d8", 3);
    sun.position.set(-3, 5, 3.5);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
    sun.shadow.bias = -0.002;
    scene.add(sun, new HemisphereLight("#e8f2ff", "#6b4636", 1.1), new AmbientLight("#ffffff", 0.25));
    const barks = [createPineGeometry(), createSpruceGeometry(), createLeafGeometry()];
    const wood = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const painted = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide });
    const machines = new Map<string, Group>();
    const machine = (model: string): Group => {
      let group = machines.get(model);
      if (group) return group;
      // The overlay adds itself to a scene, so it gets its own and is moved across.
      const own = new Scene();
      const overlay = createAfcOverlayGroup(own, 1, air, [model]);
      overlay.addAfc(0, 0, 0, 0, 0, [model]);
      overlay.commit();
      overlay.update(performance.now());
      group = new Group();
      group.add(...own.children);
      group.userData["socket"] = overlay.attachmentFor(0, 0, model);
      machines.set(model, group);
      return group;
    };
    const backdrops = new Map<string, CanvasTexture>();
    const skies = (sky: keyof typeof SKY): CanvasTexture => {
      const had = backdrops.get(sky);
      if (had) return had;
      const canvas = document.createElement("canvas");
      Object.assign(canvas, { width: 4, height: 64 });
      const pen = canvas.getContext("2d");
      const fade = pen?.createLinearGradient(0, 0, 0, 64);
      if (pen && fade) { fade.addColorStop(0, SKY[sky]); fade.addColorStop(1, HORIZON[sky]); pen.fillStyle = fade; pen.fillRect(0, 0, 4, 64); }
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      backdrops.set(sky, texture);
      return texture;
    };
    const draw = (id: string): string => {
      // Places and legacies are painted here too, though they are not cards.
      const project: Partial<Project> = SCENES[id] ? {} : projectOf(id);
      const stage = new Group();
      const spare: (BufferGeometry | Material)[] = [];
      const put = (mesh: Mesh): Mesh => { mesh.castShadow = true; mesh.receiveShadow = true; stage.add(mesh); return mesh; };
      const kit: Kit = {
        model: (model, x = 0, z = 0, scale = 1, turn = 0.5) => { for (const { finish, geometry } of createModel(model).parts) { spare.push(geometry); const mesh = put(new Mesh(geometry, finish === "accent" ? new MeshStandardMaterial({ color: "#ffb84a", roughness: 0.5 }) : finishes[finish])); mesh.position.set(x, 0, z); mesh.scale.setScalar(scale); mesh.rotation.y = turn; } },
        solid: (geometry, color, x, y, z, glow = 0) => { const material = new MeshStandardMaterial({ color, roughness: 0.7, flatShading: true, emissive: new Color(color), emissiveIntensity: glow }); spare.push(geometry, material); const mesh = put(new Mesh(geometry, material)); mesh.position.set(x, y, z); return mesh; },
        thing: (geometry, x, y, z, scale = 1, turn = 0) => { spare.push(geometry); if (!geometry.getAttribute("normal")) geometry.computeVertexNormals(); const mesh = put(new Mesh(geometry, painted)); mesh.position.set(x, y, z); mesh.scale.setScalar(scale); mesh.rotation.y = turn; return mesh; },
        trees: (count, from, to, scale = 1) => { for (let i = 0; i < count; i += 1) { const r = from + (to - from) * Math.sqrt((i + 0.5) / count); const mesh = put(new Mesh(barks[i % 3], wood)); mesh.position.set(Math.cos(i * 2.4) * r, 0, Math.sin(i * 2.4) * r); mesh.scale.setScalar(scale * (0.9 + hash(i, 6) * 0.6)); mesh.rotation.y = i; } },
        dots: (count, colors, size, spread, y = 0) => each(count, (i, x, z) => { kit.solid(new IcosahedronGeometry(size * (0.6 + hash(i, 1) * 0.8), 0).scale(1, 0.45, 1), colors[i % colors.length] ?? "#fff", x, y + 0.02, z); }, spread),
        streak: (color, x, y, z, long, wide) => { const mesh = kit.solid(new ConeGeometry(wide, long, 12, 1, true), color, x, y, z, 1.4); mesh.castShadow = false; Object.assign(mesh.material, { transparent: true, opacity: 0.38, depthWrite: false, side: DoubleSide }); mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(0.62, 0.7, -0.1).normalize()); }
      };
      const set: CardScene = SCENES[id] ?? SETS[id] ?? { ground: project.kind === "module" ? "dust" : "moss", sky: project.kind === "module" ? "dusk" : "day", far: project.look === "tower" ? 6.8 : 3.7, high: project.look === "tower" ? 1.7 : 0.35, build: () => undefined };
      let borrowed: Object3D | undefined;
      set.build(kit);
      if (!SETS[id] && project.look) kit.model(project.look, 0, 0, 1);
      if (project.model) stage.add((borrowed = machine(project.model)));
      const floor = kit.solid(new CylinderGeometry(2.05, 2.2, 0.3, 6), GROUND[set.ground], 0, -0.15, 0);
      if (set.ground === "sea") Object.assign(floor.material, { roughness: 0.15, metalness: 0.1 });
      scene.background = skies(set.sky);
      const far = set.far ?? 4.9;
      camera.position.set(0, far * 0.55 + 0.3, far * 0.86);
      camera.lookAt(0, set.high ?? 0.55, 0);
      const socket = borrowed?.userData["socket"] as { x: number; y: number; z: number } | undefined;
      // An upgrade is a small part of a big machine, so the camera goes to where it sits.
      if (socket) { const away = new Vector3(socket.x, 0, socket.z).normalize(); camera.position.set(socket.x + away.x * 0.85 + 0.35, socket.y + 0.72, socket.z + away.z * 0.85 + 0.45); camera.lookAt(socket.x * 0.85, socket.y + 0.12, socket.z * 0.85); }
      scene.add(stage);
      renderer.render(scene, camera);
      scene.remove(stage);
      if (borrowed) stage.remove(borrowed);
      for (const thing of spare) thing.dispose();
      return renderer.domElement.toDataURL("image/jpeg", 0.86);
    };
    return { renderer, scene, camera, draw };
  };
  return (id) => {
    let image = made.get(id);
    if (image === undefined) { try { studio ??= open(); image = studio.draw(id); } catch { image = ""; } made.set(id, image); }
    return image;
  };
};
