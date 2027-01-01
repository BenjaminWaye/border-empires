import { elderTree } from "./wildlife.js";
import type { CardScene } from "./cardArt.js";

const ring = (count: number, r: number, put: (x: number, z: number, i: number) => void): void => { for (let i = 0; i < count; i += 1) put(Math.cos(i * (6.283 / count) + 0.4) * r, Math.sin(i * (6.283 / count) + 0.4) * r, i); };
const CORAL = ["#ff8a6b", "#ff6fa3", "#ffc65c", "#b58cff"];

/** Small dioramas of things that aren't cards: the places a map can turn into, and what a House is remembered for. */
export const SCENES: Readonly<Record<string, CardScene>> = {
  "place-harbour": { ground: "sea", sky: "day", far: 5.6, high: 0.6, build: ({ model }) => { model("city1", -0.5, 0, 0.8); model("lighthouse", 0.95, 0.2, 1); model("pier", 0.1, 0.7, 0.8); } },
  "place-garden": { ground: "grass", sky: "day", far: 5.6, build: ({ model, trees }) => { model("city2", 0, 0, 0.85); trees(16, 1.15, 1.9, 0.7); } },
  "place-heartwood": { ground: "grass", sky: "dusk", far: 5.2, high: 0.8, build: ({ model, trees }) => { model("treehouse", 0, 0, 1); trees(26, 0.6, 1.9, 0.8); } },
  "place-lagoon": { ground: "sea", sky: "day", far: 5, build: ({ model, dots }) => { model("pavilion", 0, 0, 0.9); dots(40, CORAL, 0.13, 1.8); } },
  "place-yard": { ground: "moss", sky: "dusk", far: 5.6, high: 0.7, build: ({ model }) => { model("crane", 0, -0.4, 1); model("mine", -0.95, 0.5, 0.6); model("lab", 0.95, 0.5, 0.6); } },
  "place-belt": { ground: "grass", sky: "day", far: 5.6, high: 0.7, build: ({ model, trees }) => { model("windmill", 0, 0, 1); trees(14, 0.6, 1.3, 0.7); model("city0", -1.35, 0.2, 0.5); model("city0", 1.35, 0.2, 0.5); } },
  "place-mangrove": { ground: "sea", sky: "dusk", far: 5, build: ({ trees, model }) => { trees(18, 0.1, 1.2, 0.8); model("pavilion", 0.9, 0.9, 0.5); } },
  "place-elders": { ground: "grass", sky: "dusk", far: 5.6, high: 0.9, build: ({ thing, trees }) => { ring(3, 0.8, (x, z, i) => thing(elderTree(), x, 0, z, 0.9, i * 2)); trees(8, 1.2, 1.9, 0.6); } },
  "place-terraces": { ground: "grass", sky: "dusk", far: 6.4, high: 0.9, build: ({ model, trees }) => { model("city3", 0, 0, 0.9); trees(14, 1.2, 1.9, 0.6); } },
  "place-quarter": { ground: "moss", sky: "dusk", far: 5.4, build: ({ model }) => { model("market", -0.6, 0.3, 0.85); model("city1", 0.75, -0.2, 0.7); } },
  "place-port": { ground: "sea", sky: "dusk", far: 5.4, build: ({ model, dots }) => { model("city1", 0, 0, 0.9); dots(34, CORAL, 0.12, 1.85); } },
  "place-works": { ground: "grass", sky: "day", far: 5.4, build: ({ model, trees }) => { model("mine", 0, 0, 0.8); trees(18, 0.95, 1.9, 0.75); } },
  "place-crossing": { ground: "moss", sky: "day", far: 5.6, build: ({ model }) => { model("city1", 0, 0, 0.8); model("camp", -1.2, 0.7, 1); model("camp", 1.2, 0.7, 1); model("market", 0, -1.1, 0.6); } },
  "place-plaza": { ground: "moss", sky: "night", far: 6.4, high: 0.9, build: ({ model }) => { model("city3", 0, -0.3, 0.8); model("fountain", 0, 1.1, 0.9); model("lab", -1.2, 0.5, 0.5); model("market", 1.2, 0.5, 0.5); } },
  "place-island": { ground: "sea", sky: "dusk", far: 5, build: ({ model, trees }) => { model("pavilion", 0, 0, 0.8); trees(5, 0.5, 0.8, 0.6); } },
  "place-polder": { ground: "sea", sky: "day", far: 5.2, build: ({ model }) => { model("levee", 0, 0, 1); model("windmill", 0, 0, 0.8); } },
  "place-court": { ground: "grass", sky: "dusk", far: 5.8, high: 0.8, build: ({ model, trees }) => { model("arch", 0, 0, 0.9); model("fountain", 0, 0.9, 0.7); trees(10, 1.2, 1.9, 0.6); } },
  "place-commons": { ground: "grass", sky: "day", far: 5.2, build: ({ trees, model }) => { trees(24, 0.3, 1.9, 0.75); model("camp", 0, 0, 1); } },
  "legacy-reserve": { ground: "grass", sky: "day", far: 5.6, high: 0.9, build: ({ thing, trees }) => { ring(4, 0.9, (x, z, i) => thing(elderTree(), x, 0, z, 0.85, i * 2)); trees(12, 0.3, 1.9, 0.6); } },
  "legacy-metropolis": { ground: "moss", sky: "night", far: 6.2, high: 0.8, build: ({ model }) => { model("city3", -0.55, -0.2, 0.8); model("city2", 0.95, 0.3, 0.7); } },
  "legacy-archive": { ground: "dust", sky: "night", far: 5.2, build: ({ model }) => { model("lab", 0, 0, 1.1); } },
  "legacy-blue-world": { ground: "sea", sky: "day", far: 5, build: ({ dots, model }) => { dots(46, CORAL, 0.12, 1.85); model("pier", -0.4, 0, 0.8); } },
  "legacy-homeland": { ground: "grass", sky: "dusk", far: 4.6, build: ({ model }) => { ring(5, 1.1, (x, z) => model("camp", x, z, 1)); } },
  "legacy-guild": { ground: "dust", sky: "dusk", far: 5.8, high: 0.6, build: ({ model }) => { model("market", -0.9, 0.4, 0.7); model("reactor", 0.9, 0.3, 0.7); model("mine", 0, -0.8, 0.7); } }
};
