import { RULES, TRAITS } from "../rules/content.js";
import type { Setup } from "../rules/worldgen.js";
import { todaysSeed, type Records } from "../records.js";
import { count, h } from "./dom.js";
import { portrait } from "./faces.js";
import { ordinal } from "./report.js";

const FIRST = ["verdant", "drovers", "tidal"];

export const startScreen = (records: Records, resume: { day: number; go: () => void } | undefined, begin: (trait: string, daily: boolean, setup: Setup) => void): HTMLElement => {
  let chosen = "verdant";
  let all = records.played > 0;
  let short = false;
  let ruthless = false;
  const houses = h("div", { class: "houses" });
  const options = h("div", { class: "options" });
  const fill = (): void => {
    const shown = all ? TRAITS : TRAITS.filter((trait) => FIRST.includes(trait.id));
    houses.replaceChildren(...shown.map((trait) => {
      const best = records.best[trait.id];
      const note = best ? (best.wins ? `${count(best.wins, "win")}. ` : `Best place ${ordinal(best.place)}. `) + (best.points ? `Best score ${best.points}. ` : "") : trait.id === "verdant" && records.played === 0 ? "Good first pick. " : "";
      return h("button", { pressed: trait.id === chosen, style: `--house:${trait.color}`, onclick: () => { chosen = trait.id; fill(); } },
        portrait(trait.id, trait.id === chosen ? "glad" : "calm"),
        h("span", {}, h("h3", {}, trait.house, best?.wins ? h("span", { class: `won${best.hard ? " hard" : ""}`, label: best.hard ? "Won against ruthless rivals" : "Won" }, "★") : undefined), h("small", {}, note, trait.text)));
    }), ...(all ? [] : [h("button", { class: "more", onclick: () => { all = true; fill(); } }, "Show all eight Houses")]));
    options.replaceChildren(
      h("button", { pressed: short, onclick: () => { short = !short; fill(); } }, short ? "Short: about 7 days" : "Full: about 11 days"),
      h("button", { pressed: ruthless, disabled: records.won === 0, onclick: () => { ruthless = !ruthless; fill(); } }, records.won === 0 ? "Win once for ruthless rivals" : ruthless ? `Ruthless: +${RULES.ruthless.coins} coins, +${RULES.ruthless.daily} a day` : "Rivals: fair"));
  };
  fill();
  const wins = TRAITS.filter((trait) => records.best[trait.id]?.wins).length;
  const { daily } = records;
  const today = daily?.seed === todaysSeed() ? `Today's planet: ${ordinal(daily.place)}, ${daily.points} points` : `Today's planet${daily && daily.streak > 1 ? `, ${daily.streak} days running` : ""}`;
  return h("main", { class: "start" },
    h("h1", {}, "Terraform a dead world"),
    h("p", {}, records.played ? `You have won with ${wins} of 8 Houses in ${count(records.played, "contest")}.` : "Warm it, flood it, turn it green. You and seven rival Houses share one planet. When it can support life there is one last day, and the most points wins."),
    houses, options,
    h("div", { class: "pair" }, h("button", { class: "main", onclick: () => begin(chosen, false, { short, ruthless }) }, "Play a new planet"), h("button", { onclick: () => begin(chosen, true, {}) }, today)),
    resume && h("button", { onclick: resume.go }, `Continue your contest, day ${resume.day}`));
};
