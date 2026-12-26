import { TRAITS } from "../rules/content.js";
import { h } from "./dom.js";

export const startScreen = (resume: { day: number; go: () => void } | undefined, begin: (trait: string) => void): HTMLElement => {
  let chosen = "builders";
  const buttons = TRAITS.map((trait) => h("button", { pressed: trait.id === chosen, style: `--house:${trait.color}`, onclick: () => { chosen = trait.id; buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(TRAITS[i]?.id === chosen))); } },
    h("h3", {}, h("span", { class: "chip" }), trait.house), h("small", {}, trait.text)));
  return h("main", { class: "start" },
    h("h1", {}, "Terraform a dead world"),
    h("p", {}, "Eight Houses warm, water and green the same planet. Each wants it to suit them. You have 60 manpower a day, and seven rivals who play by the same rules."),
    h("div", { class: "houses" }, ...buttons),
    h("button", { class: "main", onclick: () => begin(chosen) }, "Choose a landing site"),
    resume && h("button", { onclick: resume.go }, `Continue your contest, day ${resume.day}`));
};
