// Building on after the contest: no coins, no rivals, no points. Only the map, and the places it can turn into.
import type { Game, Hex } from "./rules/types.js";
import { placesOf } from "./rules/places.js";
import { WONDERS } from "./rules/content.js";
import { h } from "./ui/dom.js";

type Brush = "forest" | "wild" | "city" | "towers" | "reef" | "works" | "wonder" | "clear";
const BRUSHES: readonly (readonly [Brush, string])[] = [["forest", "Forest"], ["wild", "Wild forest"], ["city", "City"], ["towers", "Towers"], ["reef", "Reef"], ["works", "Building"], ["wonder", "Wonder"], ["clear", "Clear"]];
const WORKS = ["trade-hall", "glasshouse", "field-lab", "sun-field", "sky-elevator"];

/** Paints one hex. Returns what is wrong if the brush doesn't suit the ground. */
export const paintHex = (hex: Hex, brush: Brush, turn = 0): string | undefined => {
  if (hex.piece?.kind === "afc") return "A lander stands here";
  if (brush === "clear") { Object.assign(hex, { owner: -1, piece: undefined, reef: undefined }); return undefined; }
  if (brush === "reef") { if (hex.terrain !== "ocean") return "Reefs grow in the sea"; hex.reef = 0; return undefined; }
  if (hex.terrain !== "land") return "This needs dry land";
  // Painting young trees over old ones would only take something away.
  if (brush === "forest" && hex.piece?.kind === "forest") return "A forest grows here already";
  if (brush === "city" && hex.piece?.kind === "city") return "A city stands here already";
  const grown = brush === "wild" || brush === "towers";
  hex.owner = 0;
  hex.bonus = undefined;
  hex.piece = brush === "wonder" ? { kind: "building", grown: true, project: WONDERS[turn % WONDERS.length]?.id ?? "world-tree" } : brush === "works" ? { kind: "building", project: WORKS[turn % WORKS.length] ?? "trade-hall" } : { kind: brush === "city" || brush === "towers" ? "city" : "forest", ...(grown ? { grown } : {}) };
  return undefined;
};

export type Garden = { readonly paint: (hex: number) => boolean; readonly bar: () => HTMLElement };
export const createGarden = ({ game, built, say, redraw, done }: { readonly game: () => Game; readonly built: (hex: number) => void; readonly say: (text: string) => void; readonly redraw: () => void; readonly done: () => void }): Garden => {
  let brush: Brush = "forest";
  let works = 0;
  const past: (() => void)[] = [];
  const names = (): readonly string[] => { const [me] = game().houses; return me ? placesOf(game(), me).map(({ kind, name }) => `${kind.name}: ${name}`) : []; };
  return {
    paint: (index) => {
      const hex = game().hexes[index];
      if (!hex) return false;
      const before = names();
      const was = { owner: hex.owner, piece: hex.piece, reef: hex.reef, bonus: hex.bonus };
      const problem = paintHex(hex, brush, works);
      if (problem) { say(problem); return false; }
      past.push(() => Object.assign(hex, was));
      if (brush === "works" || brush === "wonder") works += 1;
      say(names().find((name) => !before.includes(name)) ?? "");
      built(index);
      return true;
    },
    bar: () => h("div", { class: "list" }, h("div", { class: "brushes" }, ...BRUSHES.map(([id, name]) => h("button", { pressed: brush === id, onclick: () => { brush = id; redraw(); } }, name))), h("button", { disabled: past.length === 0, onclick: () => { past.pop()?.(); say(""); redraw(); } }, "Undo"), h("button", { class: "main", onclick: done }, "Keep a picture and finish"))
  };
};
