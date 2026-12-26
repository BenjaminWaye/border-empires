import { TRAITS } from "../rules/content.js";
import type { Records } from "../records.js";
import { h } from "./dom.js";
import { portrait } from "./faces.js";
import { ordinal } from "./report.js";

const FIRST = ["verdant", "drovers", "tidal"];

export const startScreen = (records: Records, resume: { day: number; go: () => void } | undefined, begin: (trait: string, daily: boolean) => void): HTMLElement => {
  let chosen = "verdant";
  let all = records.played > 0;
  const grid = h("div", { class: "houses" });
  const fill = (): void => {
    const shown = all ? TRAITS : TRAITS.filter((trait) => FIRST.includes(trait.id));
    grid.replaceChildren(...shown.map((trait) => {
      const best = records.best[trait.id];
      return h("button", { pressed: trait.id === chosen, style: `--house:${trait.color}`, onclick: () => { chosen = trait.id; fill(); } },
        portrait(trait.id, trait.id === chosen ? "glad" : "calm"),
        h("span", {}, h("h3", {}, trait.house), h("small", {}, best ? `Best ${best.points} points, ${ordinal(best.place)}. ` : trait.id === "verdant" && records.played === 0 ? "Good first pick. " : "", trait.text)));
    }), ...(all ? [] : [h("button", { class: "more", onclick: () => { all = true; fill(); } }, "Show all eight Houses")]));
  };
  fill();
  return h("main", { class: "start" },
    h("h1", {}, "Terraform a dead world"),
    h("p", {}, "Warm it, flood it, turn it green. You and seven rival Houses share one planet. When it can support life there is one last day, and the most points wins."),
    grid,
    h("div", { class: "pair" }, h("button", { class: "main", onclick: () => begin(chosen, false) }, "Play a new planet"), h("button", { onclick: () => begin(chosen, true) }, "Today's planet")),
    resume && h("button", { onclick: resume.go }, `Continue your contest, day ${resume.day}`));
};
