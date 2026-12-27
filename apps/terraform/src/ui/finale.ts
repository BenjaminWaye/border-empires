import { shareButton } from "./share.js";
import { countTo, glide, paceOf } from "./ranking.js";
import { stampAll } from "./book.js";
import { RULES, TRAITS, traitOf } from "../rules/content.js";
import { neighbourOf } from "../rules/reach.js";
import { landOf, placeIn, scoreOf, standings } from "../rules/score.js";
import type { Game } from "../rules/types.js";
import { lessonOf } from "./coach.js";
import { count, h, unfold } from "./dom.js";
import { renownBar } from "./renownBar.js";
import { leaderOf, neighbourSays, portrait } from "./faces.js";
import { scoreTable } from "./panels.js";
import { readRecords } from "../records.js";
import { legaciesOf, legacyFull } from "../rules/visions.js";
import { justOpened } from "./start.js";
import { ordinal, PARTS } from "./report.js";

const STAGE_MS = 4000;
const MEDALS = ["#ffd65c", "#dfe6ea", "#e0986a"];

const confetti = (pieces: number): HTMLElement => h("div", { class: "confetti" }, ...Array.from({ length: pieces }, (_, i) => h("i", { style: `left:${(i * 37) % 100}%;background:${TRAITS[i % TRAITS.length]?.color};animation-delay:${(i % 12) * 0.09}s;animation-duration:${2.2 + (i % 7) * 0.25}s;--spin:${(i % 2 ? 1 : -1) * (300 + i * 20)}deg` })));

/** How the player's own bid at the World fair turned out. */
const fairResult = (game: Game): string | undefined => {
  const { winner, bids } = game.fair;
  const mine = bids[0] ?? 0;
  if (winner === undefined || mine === 0) return undefined;
  const prize = fairPrize(game, 0);
  return `World fair: your ${count(mine, "coin")} ${winner === 0 ? "won it" : `lost to ${game.houses[winner]?.name} with ${bids[winner] ?? 0}${prize ? ", but came second" : ""}`}${prize ? `, for ${count(prize, "point")}` : ""}.`;
};
/** What the World fair paid this House, so its result can be told on its own. */
const fairPrize = (game: Game, id: number): number => {
  const { winner, bids } = game.fair;
  if (winner === undefined) return 0;
  if (id === winner) return RULES.fairPoints;
  const [second] = Object.entries(bids).filter(([house]) => Number(house) !== winner).sort((a, b) => b[1] - a[1] || (game.houses[Number(a[0])]?.rating ?? 0) - (game.houses[Number(b[0])]?.rating ?? 0) || Number(a[0]) - Number(b[0]));
  return second && Number(second[0]) === id ? RULES.fairSecond : 0;
};

/** Everything a House made and lost on the last night, biggest first, so the words add up to what its bar moved. The World fair and the legacies are counted after it. */
export const lastNight = (game: Game, id: number, fair: number): string => {
  const [house, before] = [game.houses[id], game.dawn[id]];
  if (!house || !before) return "";
  const now = scoreOf(game, house);
  return PARTS.filter(({ key }) => key !== "legacy").map(({ key, name }) => ({ name, by: now[key] - before[key] - (key === "projects" ? fair : 0) })).filter(({ by }) => by !== 0).sort((a, b) => b.by - a.by).map(({ name, by }) => `${name} ${by > 0 ? "+" : "−"}${Math.abs(by)}`).join(", ");
};

export type FinaleDeps = {
  /** The player's land on the first day and the last. */
  readonly picture: Promise<string>; readonly game: Game; /** What rivals took on the last night, in words. */ readonly losses: readonly string[]; readonly record: { readonly record: boolean; readonly before: number | undefined; readonly renown: number; readonly earned: number }; readonly again: () => void; readonly look: () => void; /** Goes on building for the joy of it. */ readonly buildOn: () => void; readonly onReveal: (last: boolean, won: boolean) => void };

/** Counts the Houses in from last to first, then hands over the result. */
export const finale = ({ game, picture, record, losses, again, look, buildOn, onReveal }: FinaleDeps): HTMLElement => {
  stampAll(game);
  const table = standings(game);
  const place = placeIn(game, 0);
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
    return { house, score, fill, total, bonus, how, legacy, fair: fairPrize(game, house.id), base: score.total - score.legacy - fairPrize(game, house.id), row: h("div", { class: `finish${house.id === 0 ? " me" : ""}`, style: `--house:${traitOf(house.traitId).color};visibility:hidden` }, portrait(house.traitId, house.id === winner?.id ? "glad" : "calm", 32), h("span", {}, house.id === 0 ? "You" : house.name.replace("House ", "")), h("div", { class: "bar", style: "--fill:var(--house)" }, fill), total, bonus, how) };
  });
  const near = neighbourOf(game);
  const margin = (me?.score.total ?? 0) - (near ? scoreOf(game, near).total : 0);
  const beat = margin > 0;
  const rest = h("div", { class: "rest", style: "display:none" });
  const land = h("figure", { class: "land" });
  const hang = (): void => void picture.then((image) => land.replaceChildren(Object.assign(h("img", {}), { src: image, alt: "Your land on the first day and on the last" }), Object.assign(h("a", {}, "Save this picture"), { href: image, download: "my-planet.jpg" }))).catch(() => land.remove());
  const box = h("section", { class: "sheet finale", label: "Final result" }, title, land, list, rest);
  const finish = (): void => {
    const runner = table[1];
    const level = runner?.score.total === table[0]?.score.total;
    const onLand = level && winner !== undefined && runner !== undefined && landOf(game, winner.id) > landOf(game, runner.house.id);
    const tied = level && !onLand && runner?.house.id !== 0;
    const joined = justOpened(readRecords().played);
    title.textContent = place === 1 && onLand && runner ? `Level with ${runner.house.name}, and you win on land: ${landOf(game, 0)} hexes to ${landOf(game, runner.house.id)}` : place === 1 && level ? `You share the win with ${runner?.house.name}` : place === 1 ? (runner && (me?.score.total ?? 0) - runner.score.total <= 3 ? "You win by a whisker" : "You win. The planet is yours") : `${winner?.name} ${tied ? "shares the win" : "wins"}. You ${table.filter((entry) => entry.score.total === me?.score.total).length > 1 ? "share" : "came"} ${ordinal(place)}`;
    if (place <= 3) title.prepend(h("span", { class: "medal", style: `--medal:${MEDALS[place - 1]}` }, String(place)));
    rest.setAttribute("style", "");
    hang();
    rest.replaceChildren(...[
      h("p", {}, `${made.length ? `You leave behind ${made.join(", ").replace(/, ([^,]*)$/, " and $1")}. ` : ""}${record.record ? (record.before === undefined ? `${me?.score.total} points is your first score with this House.` : `${me?.score.total} points beats your best of ${record.before}.`) : record.before === undefined ? "" : `Your best with this House is ${record.before}.`}`),
      losses.length > 0 && h("p", { class: "bad" }, `On the last night: ${losses.slice(0, 2).join(" ")}`),
      fairResult(game) !== undefined && h("p", {}, fairResult(game)),
      near !== undefined && h("div", { class: "who" }, portrait(near.traitId, beat ? "cross" : "glad"), h("p", {}, h("small", {}, `${leaderOf(near.traitId)}, your neighbour, ${beat ? `${count(margin, "point")} behind you` : margin === 0 ? "level with you" : `${count(-margin, "point")} ahead`}`), h("br", {}), `“${neighbourSays(near.traitId, beat ? "beaten" : "wins")}”`)),
      place === 1 && !game.kind.ruthless && runner !== undefined && (me?.score.total ?? 0) - runner.score.total >= 10 && h("p", { class: "tip" }, `You won by ${(me?.score.total ?? 0) - runner.score.total}. ${game.kind.gentle ? "Fair" : "Ruthless"} rivals will give you a closer fight.`),
      lessonOf(game, winner?.id ?? 0) !== undefined && h("p", { class: "tip" }, lessonOf(game, winner?.id ?? 0)),
      game.kind.first && !game.kind.gentle && h("p", { class: "tip" }, "New in your next contest: great works to bid for, and legacies you can pledge early for more."),
      renownBar(record.renown, record.earned),
      joined !== undefined && h("div", { class: "who" }, portrait(joined, "glad"), h("p", {}, h("strong", {}, `${traitOf(joined).house} is open to you now. `), traitOf(joined).text)),
      h("div", { class: "pair" }, h("button", { class: "main", onclick: again }, place === 1 && game.kind.gentle ? "Next: Fair rivals" : "Play again"), h("button", { onclick: look }, "Look around")),
      me && shareButton({ house: me.house.name, place, points: me.score.total, days: game.day, daily: game.kind.daily, seed: game.seed }, picture),
      h("button", { onclick: buildOn }, "Build on freely, no points"),
      unfold("Where the points came from", scoreTable(game))].filter((node) => node instanceof Node));
    if (place === 1) box.append(confetti(70));
    onReveal(true, place === 1);
  };
  // Counted in turn, so the order can still change at the last one: what was built, the World fair, the legacies.
  const show = (scoreNow: (entry: (typeof rows)[number]) => number): void => {
    const sorted = [...rows].sort((a, b) => scoreNow(b) - scoreNow(a) || rows.indexOf(a) - rows.indexOf(b));
    glide(list, sorted.map((entry) => entry.row));
    for (const entry of rows) { entry.fill.style.width = `${(100 * scoreNow(entry)) / most}%`; countTo(entry.total, scoreNow(entry)); }
  };
  // The last night is told House by House, from where each stood that morning, so a late winner is seen arriving.
  const told = new Set<number>();
  const standing = ({ house, base }: (typeof rows)[number]): number => (told.has(house.id) ? base : Math.min(base, game.dawn[house.id]?.total ?? base));
  for (const { row } of rows) row.style.visibility = "visible";
  title.textContent = "This is how the last day began";
  show(standing);
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (ms: number, run: () => void): void => { timers.push(setTimeout(run, ms)); };
  const turns = [...rows].sort((a, b) => a.base - b.base);
  const pace = paceOf(turns.map(({ house }) => house.id));
  turns.forEach((entry, i) => later(pace.starts[i] ?? 0, () => {
    const before = standing(entry);
    told.add(entry.house.id);
    title.textContent = `${entry.house.id === 0 ? "You" : entry.house.name}: ${entry.base < before ? "−" : "+"}${Math.abs(entry.base - before)} on the last night`;
    entry.how.textContent = lastNight(game, entry.house.id, entry.fair);
    for (const { row } of rows) row.classList.toggle("telling", row === entry.row);
    show(standing);
    onReveal(false, false);
  }));
  const counted = pace.end + 700;
  later(counted - 50, () => { for (const { row } of rows) row.classList.remove("telling"); });
  const stages = [
    ...(game.fair.winner === undefined ? [] : [() => {
      const [winner, bid] = [game.fair.winner ?? 0, game.fair.bids[game.fair.winner ?? 0] ?? 0];
      title.textContent = `World fair: ${winner === 0 ? "you win" : `${game.houses[winner]?.name} wins`} with ${count(bid, "coin")}`;
      for (const { fair, bonus } of rows) bonus.textContent = fair ? `+${fair}` : "";
      show(({ base, fair }) => base + fair);
      onReveal(winner === 0, winner === 0);
    }]),
    () => {
      title.textContent = "And what each House leaves behind";
      for (const { house, score, legacy, bonus, how, fair } of rows) {
        bonus.textContent = score.legacy + fair ? `+${score.legacy + fair}` : "";
        how.textContent = legacy ? `${legacy.name}${score.legacy < legacyFull(game, house, legacy) ? ", but a rival's was greater: two thirds" : house.pledged ? ", pledged early" : ""}: ${score.legacy}${fair ? `. World fair: ${fair}` : ""}` : fair ? `World fair: ${fair}` : "";
      }
      show(({ score }) => score.total);
      onReveal(false, false);
    }
  ];
  stages.forEach((stage, i) => later(counted + STAGE_MS * i, stage));
  const skip = h("button", { onclick: () => { timers.forEach((id) => clearTimeout(id)); for (const { house } of rows) told.add(house.id); stages.forEach((stage) => stage()); done(); } }, "Skip to the result");
  const done = (): void => { skip.remove(); for (const { row } of rows) row.classList.remove("telling"); finish(); };
  list.after(skip);
  later(counted + STAGE_MS * stages.length, done);
  return box;
};
