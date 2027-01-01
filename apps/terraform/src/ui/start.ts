import { PLACES } from "../rules/places.js";
import { bookPages, foundPlaces } from "./book.js";
import { renownBar } from "./renownBar.js";
import { RULES, TRAITS, type Length } from "../rules/content.js";
import type { Setup } from "../rules/worldgen.js";
import { todaysSeed, type Records } from "../records.js";
import { count, h, unfold } from "./dom.js";
import { gallery, justKept } from "./keepsake.js";
import { portrait } from "./faces.js";
import { ordinal } from "./report.js";

const ORDER = ["verdant", "drovers", "tidal", "engineers", "forge", "rangers", "builders", "coastal"];
const OPEN_AT_FIRST = 3;
/** Every finished contest, won or lost, opens one more House. */
export const openHouses = (played: number): readonly string[] => ORDER.slice(0, OPEN_AT_FIRST + played);
export const justOpened = (played: number): string | undefined => (played > 0 ? ORDER[OPEN_AT_FIRST + played - 1] : undefined);

const RIVALS = {
  gentle: `Gentle rivals earn ${-RULES.gentle.daily} fewer coins a day and never act against you. There is also less to learn.`,
  fair: `Fair rivals earn ${-RULES.fair.daily} fewer coins a day. They bid, scheme now and then, and go after anyone who runs away with it.`,
  ruthless: "Ruthless rivals earn as much as you do, go after the leader every night and pay back every strike."
} as const;

const LENGTHS: readonly (readonly [Length, string, string])[] = [["quick", "Quick", "5 or 6 days"], ["short", "Short", "About 8 days"], ["full", "Full", "About 9 days"]];

/** Who each kind is for, so the choice is made before the first contest and not after it. */
const FOR = { gentle: "A calm start", fair: "A real contest", ruthless: "They hit back" } as const;

/** The book is painted only once it is opened. */
const bookFold = (art: (id: string) => string): HTMLElement => {
  const inside = h("div", {});
  const fold = unfold(`Places you have made (${foundPlaces().size} of ${PLACES.length})`, inside);
  fold.addEventListener("toggle", () => { if (!inside.firstChild) inside.append(bookPages(undefined, art)); });
  return fold;
};

export const startScreen = (records: Records, resume: { day: number; go: () => void } | undefined, begin: (trait: string, daily: boolean, setup: Setup) => void, free: () => void, art: (id: string) => string): HTMLElement => {
  let chosen = "verdant";
  let length: Length = records.lastQuick ? "quick" : records.lastShort ? "short" : "full";
  let rivals: "fair" | "gentle" | "ruthless" = records.lastRivals;
  const houses = h("div", { class: "houses" });
  const options = h("div", { class: "options" });
  const fill = (): void => {
    const open = openHouses(records.played);
    const shown = open.flatMap((id) => TRAITS.filter((trait) => trait.id === id));
    houses.replaceChildren(...shown.map((trait) => {
      const best = records.best[trait.id];
      const note = best ? (best.wins ? `${count(best.wins, "win")}. ` : `Best place ${ordinal(best.place)}. `) + (best.points ? `Best score ${best.points}. ` : "") : trait.id === "verdant" && records.played === 0 ? "Good first pick. " : "";
      return h("button", { pressed: trait.id === chosen, style: `--house:${trait.color}`, onclick: () => { chosen = trait.id; fill(); } },
        portrait(trait.id, trait.id === chosen ? "glad" : "calm"),
        h("span", {}, h("h3", {}, trait.house, best?.wins ? h("span", { class: `won${best.hard ? " hard" : ""}`, label: best.hard ? "Won on the hardest setting" : "Won" }, "★") : undefined), h("small", {}, note, trait.id === chosen ? trait.text : trait.brief)));
    }), ...(open.length < TRAITS.length ? [h("p", { class: "locked" }, `Finish a contest, win or lose, to open the next of ${TRAITS.length - open.length} more Houses.`)] : []));
    options.replaceChildren(
      h("div", { class: "trio" }, ...(["gentle", "fair", "ruthless"] as const).map((kind) => h("button", { pressed: rivals === kind, onclick: () => { rivals = kind; fill(); } }, h("strong", {}, `${kind.charAt(0).toUpperCase()}${kind.slice(1)} rivals`), h("small", {}, FOR[kind])))),
      h("p", { class: "locked" }, RIVALS[rivals], records.played === 0 && rivals === "fair" && " Your first contest leaves out great works and pledges."),
      h("div", { class: "trio" }, ...LENGTHS.map(([id, name, days]) => h("button", { pressed: length === id, onclick: () => { length = id; fill(); } }, h("strong", {}, name), h("small", {}, days)))));
  };
  fill();
  const wins = TRAITS.filter((trait) => records.best[trait.id]?.wins).length;
  const { daily } = records;
  const today = daily?.seed === todaysSeed() ? `Today's planet: ${ordinal(daily.place)}, ${daily.points} points` : `Today's planet${daily && daily.streak > 1 ? `, ${daily.streak} days running` : ", same for everyone"}`;
  // A saved contest is only given up on purpose: the first press asks, the second starts afresh.
  let sure = resume === undefined;
  const starts = h("div", { class: "list starts" });
  const offerStart = (asked = false): void => {
    const fresh = (go: () => void) => (): void => { if (sure) go(); else { sure = true; offerStart(true); } };
    starts.replaceChildren(
      ...(resume ? [h("button", { class: "main", onclick: resume.go }, `Continue your contest, day ${resume.day}`)] : []),
      ...(asked && resume ? [h("p", { class: "tip" }, `Starting again gives up your contest on day ${resume.day}. Press once more if you mean it.`)] : []),
      h("div", { class: "pair" }, h("button", { class: resume ? "" : "main", onclick: fresh(() => begin(chosen, false, { short: length !== "full", quick: length === "quick", ruthless: rivals === "ruthless", gentle: rivals === "gentle", first: records.played === 0 })) }, "Play a new planet"), h("button", { onclick: fresh(() => begin(chosen, true, {})) }, today)),
      h("button", { onclick: free }, "Build freely: no rivals, no points"));
  };
  offerStart();
  const planets = gallery();
  return h("main", { class: "start" },
    h("h1", {}, "Terraform a dead world"),
    h("p", {}, records.played ? `You have won with ${wins} of 8 Houses in ${count(records.played, "contest")}.` : "Warm it, flood it, turn it green. You and seven rival Houses share one planet. When it can support life there is one last day, and the most points wins."),
    justKept() && planets[0] !== undefined && Object.assign(h("img", { class: "planet" }), { src: planets[0], alt: "The planet you just finished" }),
    records.played > 0 && renownBar(records.renown),
    options, houses,
    starts,
    records.played > 0 && bookFold(art),
    planets.length > 0 && unfold(`Your planets (${planets.length})`, h("div", { class: "list" }, ...planets.map((source) => Object.assign(h("img", { class: "planet" }), { src: source, alt: "One of your finished planets" })))));

};
