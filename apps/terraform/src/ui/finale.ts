import { RULES, TRAITS, traitOf } from "../rules/content.js";
import { placeOf, scoreOf, standings } from "../rules/score.js";
import type { Game } from "../rules/types.js";
import { lessonOf } from "./coach.js";
import { count, h, unfold } from "./dom.js";
import { portrait } from "./faces.js";
import { scoreTable } from "./panels.js";
import { readRecords } from "../records.js";
import { legaciesOf, legacyFull } from "../rules/visions.js";
import { justOpened } from "./start.js";
import { ordinal } from "./report.js";

const REVEAL_MS = 420;
const STAGE_MS = 2300;
const MEDALS = ["#ffd65c", "#dfe6ea", "#e0986a"];

const confetti = (pieces: number): HTMLElement => h("div", { class: "confetti" }, ...Array.from({ length: pieces }, (_, i) => h("i", { style: `left:${(i * 37) % 100}%;background:${TRAITS[i % TRAITS.length]?.color};animation-delay:${(i % 12) * 0.09}s;animation-duration:${2.2 + (i % 7) * 0.25}s;--spin:${(i % 2 ? 1 : -1) * (300 + i * 20)}deg` })));

export type FinaleDeps = { readonly game: Game; /** What rivals took on the last night, in words. */ readonly losses: readonly string[]; readonly record: { readonly record: boolean; readonly before: number | undefined }; readonly again: () => void; readonly look: () => void; readonly onReveal: (last: boolean, won: boolean) => void };

/** Counts the Houses in from last to first, then hands over the result. */
export const finale = ({ game, record, losses, again, look, onReveal }: FinaleDeps): HTMLElement => {
  const table = standings(game);
  const place = placeOf(game.houses.map((house) => scoreOf(game, house)), 0);
  const most = table[0]?.score.total ?? 1;
  const me = table.find((entry) => entry.house.id === 0);
  const winner = table[0]?.house;
  const mine = game.hexes.filter((hex) => hex.owner === 0);
  const made = [["forest", "forests"], ["city", "cities"], ["building", "buildings"]].map(([kind = "", many = ""]) => { const n = mine.filter((hex) => hex.piece?.kind === kind).length; return n ? count(n, kind, many) : ""; }).filter(Boolean);
  const title = h("h2", {}, "The planet lives. Counting the points");
  const list = h("div", { class: "finishes" });
  const rows = table.map(({ house, score }) => {
    const fill = h("i", { style: "width:0" });
    const total = h("strong", {}, "");
    const bonus = h("small", { class: "last" }, "");
    const legacy = legaciesOf(game).find(({ id }) => id === house.legacy);
    const how = h("small", { class: "how" }, "");
    return { house, score, fill, total, bonus, how, legacy, base: score.total - score.awards - score.legacy, row: h("div", { class: `finish${house.id === 0 ? " me" : ""}`, style: `--house:${traitOf(house.traitId).color};visibility:hidden` }, portrait(house.traitId, house.id === winner?.id ? "glad" : "calm", 32), h("span", {}, house.id === 0 ? "You" : house.name.replace("House ", "")), h("div", { class: "bar", style: "--fill:var(--house)" }, fill), total, bonus, how) };
  });
  const rest = h("div", { class: "rest", style: "display:none" });
  const box = h("section", { class: "sheet finale", label: "Final result" }, title, list, rest);
  const finish = (): void => {
    const runner = table[1];
    const joined = justOpened(readRecords().played);
    title.textContent = place === 1 && runner?.score.total === me?.score.total ? `You share the win with ${runner?.house.name}` : place === 1 ? (runner && (me?.score.total ?? 0) - runner.score.total <= 3 ? "You win by a whisker" : "You win. The planet is yours") : `${winner?.name} wins. You ${table.filter((entry) => entry.score.total === me?.score.total).length > 1 ? "share" : "came"} ${ordinal(place)}`;
    if (place <= 3) title.prepend(h("span", { class: "medal", style: `--medal:${MEDALS[place - 1]}` }, String(place)));
    rest.setAttribute("style", "");
    rest.replaceChildren(...[
      h("p", {}, `${made.length ? `You leave behind ${made.join(", ").replace(/, ([^,]*)$/, " and $1")}. ` : ""}${record.record ? (record.before === undefined ? `${me?.score.total} points is your first score with this House.` : `${me?.score.total} points beats your best of ${record.before}.`) : record.before === undefined ? "" : `Your best with this House is ${record.before}.`}`),
      losses.length > 0 && h("p", { class: "bad" }, `On the last night: ${losses.slice(0, 2).join(" ")}`),
      game.fair.winner !== undefined && h("p", {}, `${game.fair.winner === 0 ? "You" : game.houses[game.fair.winner]?.name} won the World fair with a bid of ${count(game.fair.bids[game.fair.winner] ?? 0, "coin")}: ${RULES.fairPoints} points.`),
      place === 1 && !game.kind.ruthless && runner !== undefined && (me?.score.total ?? 0) - runner.score.total >= 10 && h("p", { class: "tip" }, `You won by ${(me?.score.total ?? 0) - runner.score.total}. Ruthless rivals will give you a closer fight.`),
      lessonOf(game, winner?.id ?? 0) !== undefined && h("p", { class: "tip" }, lessonOf(game, winner?.id ?? 0)),
      joined !== undefined && h("div", { class: "who" }, portrait(joined, "glad"), h("p", {}, h("strong", {}, `${traitOf(joined).house} is open to you now. `), traitOf(joined).text)),
      h("div", { class: "pair" }, h("button", { class: "main", onclick: again }, "Play again"), h("button", { onclick: look }, "Look around")),
      unfold("Where the points came from", scoreTable(game))].filter((node) => node instanceof Node));
    if (place <= 3) box.append(confetti(place === 1 ? 70 : 24));
    onReveal(true, place === 1);
  };
  // Three counts, so the order can still change at the last one: what was built, then the awards, then the legacies.
  const show = (scoreNow: (entry: (typeof rows)[number]) => number): void => {
    const sorted = [...rows].sort((a, b) => scoreNow(b) - scoreNow(a) || rows.indexOf(a) - rows.indexOf(b));
    list.replaceChildren(...sorted.map((entry) => entry.row));
    for (const entry of rows) { entry.fill.style.width = `${(100 * scoreNow(entry)) / most}%`; entry.total.textContent = String(scoreNow(entry)); }
  };
  const byBase = [...rows].sort((a, b) => b.base - a.base);
  list.replaceChildren(...byBase.map((entry) => entry.row));
  [...byBase].reverse().forEach((entry, i) => setTimeout(() => {
    entry.row.style.visibility = "visible";
    entry.fill.style.width = `${(100 * entry.base) / most}%`;
    entry.total.textContent = String(entry.base);
    onReveal(false, false);
  }, 700 + i * REVEAL_MS));
  const counted = 700 + rows.length * REVEAL_MS + 900;
  setTimeout(() => {
    title.textContent = "Now the awards";
    for (const entry of rows) entry.bonus.textContent = entry.score.awards ? `+${entry.score.awards}` : "";
    show(({ base, score }) => base + score.awards);
    onReveal(false, false);
  }, counted);
  setTimeout(() => {
    title.textContent = "And what each House leaves behind";
    for (const { house, score, legacy, bonus, how } of rows) {
      bonus.textContent = score.legacy ? `+${score.legacy}` : "";
      how.textContent = legacy ? `${legacy.name}${score.legacy < legacyFull(game, house, legacy) ? ", but a rival's was greater: half" : ""}` : "";
    }
    show(({ score }) => score.total);
    onReveal(false, false);
  }, counted + STAGE_MS);
  setTimeout(finish, counted + STAGE_MS * 2);
  return box;
};
