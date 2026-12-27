import { guardCost } from "../rules/rivalry.js";
import { RULES } from "../rules/content.js";
import { check, incomeOf, optionsLeft, share } from "../rules/engine.js";
import { CHARGES, firmOf, dawnPlace, scoreOf, milestonesOf } from "../rules/score.js";
import type { Action, Game, Meter } from "../rules/types.js";
import { h, icon } from "./dom.js";
import { forecast } from "../rules/threat.js";
import { legacyChip } from "./visionPanels.js";
import { ordinal } from "./report.js";
import { breakthroughsFor, pledgeDay } from "../rules/visions.js";

export type Panel = "projects" | "planet" | "scores" | "coins" | "ideas" | "breakthrough" | "legacy";

const METERS: readonly { readonly meter: Meter; readonly name: string; readonly color: string }[] = [
  { meter: "temperature", name: "Warmth", color: "var(--fire)" },
  { meter: "oxygen", name: "Oxygen", color: "var(--leaf)" },
  { meter: "oceans", name: "Oceans", color: "var(--ice)" }
];

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Your planet steps ordered today. They score tonight whatever rivals do, so they are counted already. */
export const stepsOrdered = (game: Game): number =>
  [...game.pending.warm, ...game.pending.pours.map((pour) => pour.house), ...(game.meters.oxygen < game.goals.oxygen ? game.pending.green : [])].filter((id) => id === 0).length;

export const topBar = (game: Game, open: (panel: Panel) => void, muted: boolean, toggleSound: () => void, goHome: () => void): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const income = incomeOf(game, house);
  const charge = CHARGES.find((entry) => entry.id === house.charge);
  const done = charge ? Math.min(charge.target, house.today[charge.id] + (charge.id === "claims" || charge.id === "forests" || charge.id === "cities" ? game.pending.sealed.filter((order) => order.house === 0 && (charge.id === "claims" || `${order.placement}s`.replace("citys", "cities") === charge.id)).length : 0)) : 0;
  const race = milestonesOf(game).filter(({ id }) => !game.milestones[id]).map((goal) => ({ goal, have: Math.min(goal.target, goal.progress(game, house) + (goal.id === "shaper" ? stepsOrdered(game) : 0)), best: Math.max(...game.houses.slice(1).map((other) => goal.progress(game, other))) })).sort((a, b) => b.have / b.goal.target - a.have / a.goal.target)[0];
  const likely = forecast(game, stepsOrdered(game));
  const sure = charge !== undefined && house.today[charge.id] >= charge.target;
  return h("div", { class: "top" },
    h("div", { class: "row" },
      h("strong", { class: `day${game.lastDay ? " last" : ""}` }, game.lastDay ? "Last day" : `Day ${game.day}`),
      h("div", { class: "purse" }, ...(["coins", "plants", "heat"] as const).map((resource) => h(resource === "coins" ? "button" : "span", { class: "store", ...(resource === "coins" ? { label: `${house.resources.coins} coins, ${income.coins} more every morning. See where they come from`, onclick: () => open("coins") } : {}) }, icon(resource, resource), String(house.resources[resource]), !game.lastDay && h("small", {}, `+${income[resource]}`))),
        h("button", { class: "mute", label: "Go to your lander", onclick: goHome }, icon("home")),
        h("button", { class: "mute", label: muted ? "Turn sound on" : "Turn sound off", onclick: toggleSound }, icon(muted ? "silent" : "sound")))),
    h("button", { class: "meters", label: "Open the planet panel", onclick: () => open("planet") }, ...METERS.map(({ meter, name, color }) => h("span", {}, `${name} ${Math.floor(share(game, meter) * 100)}%`, h("div", { class: "bar", style: `--fill:${color}` }, h("i", { style: `width:${share(game, meter) * 100}%` }))))),
    h("div", { class: "aims" }, charge && h("p", { class: `charge${done >= charge.target ? " good" : ""}` }, done >= charge.target ? sure ? `Goal done. 1 point${game.lastDay ? "" : " and 6 coins"} tonight.` : "Goal done if your sealed bids win tonight." : `Goal: ${charge.text.toLowerCase()} (${done} of ${charge.target}). +1 point`),
      race && game.day > 2 && (game.day < 4 || race.have >= race.goal.target || race.goal.target - race.have <= 1) && h("button", { class: `charge race${race.have >= race.goal.target ? " good" : ""}`, onclick: () => open("scores") }, race.have >= race.goal.target ? `Race won: ${RULES.milestonePoints} points tonight, or ${RULES.milestoneTie} if shared` : `Race: ${lowerFirst(race.goal.text)}, ${race.have} of ${race.goal.target}. ${race.goal.target - race.best <= 1 ? "A rival is close" : "Pays 5"}`),
      game.lastDay ? likely && h("button", { class: `charge race${likely.mine > likely.theirs ? " good" : ""}`, onclick: () => open("scores") }, `Heading for: you ${likely.mine}, ${likely.rival.name.replace("House ", "")} about ${likely.theirs}`) : legacyChip(game, () => open(game.day >= pledgeDay(game) ? "legacy" : "scores"))));
};

/** Takes back the last order. It sits with the other tools, where it covers none of the map. */
export const undoButton = (steps: number, take: () => void): HTMLElement | undefined => (steps > 0 ? h("button", { class: "undo", label: `Undo your last order. ${steps} can be undone`, onclick: take }, icon("undo"), "Undo") : undefined);

/** The two big choices of a contest, on the main screen for as long as they are open. */
export const choiceOffer = (game: Game, open: (panel: Panel) => void): HTMLElement | undefined => {
  const house = game.houses[0];
  if (!house) return undefined;
  if (game.lastDay && !house.legacy) return h("button", { class: "main", onclick: () => open("legacy") }, "Choose your legacy");
  if (game.lastDay && !game.fair.bids[0] && house.resources.coins > 0) return h("button", { onclick: () => open("projects") }, "World fair");
  if (game.lastDay) return house.pledged ? undefined : h("button", { onclick: () => open("legacy") }, "Change legacy");
  return breakthroughsFor(game, house).length > 0 ? h("button", { class: "main", onclick: () => open("breakthrough") }, "Breakthrough") : undefined;
};

export const navBar = (game: Game, open: (panel: Panel) => void, endDay: () => void): HTMLElement => {
  const house = game.houses[0];
  const playable = house ? [...house.hand, ...house.offer].filter((project) => check(game, 0, { type: "play", project }).ok).length : 0;
  const ordered = stepsOrdered(game);
  const score = house && scoreOf(game, house);
  const points = score ? firmOf(score) + ordered : 0;
  const held = score?.awards ?? 0;
  return h("nav", {},
    h("button", { onclick: () => open("projects") }, "Projects", playable > 0 && h("b", { label: `${playable} you can afford` }, String(playable))),
    h("button", { onclick: () => open("planet") }, "Planet"),
    h("button", { label: `Standings. You have ${points} points${held ? `, ${held} more if you hold your awards to the end,` : ""} and were ${ordinal(dawnPlace(game, 0))} this morning`, onclick: () => open("scores") }, h("span", { class: "tally" }, h("strong", {}, `${points} pts`), h("small", {}, game.day <= 3 ? "so far" : `${ordinal(dawnPlace(game, 0))} at dawn`))),
    h("button", { class: optionsLeft(game, 0) ? "" : "main", onclick: endDay }, game.lastDay ? "Finish" : "End day"));
};

/** A night watch is offered on the main screen when rivals are most likely to strike: while you lead, and on the last day. */
export const watchOffer = (game: Game, order: (action: Action) => void): HTMLElement | undefined => {
  const house = game.houses[0];
  if (!house || !(dawnPlace(game, 0) === 1 || game.lastDay) || !check(game, 0, { type: "guard" }).ok) return undefined;
  return h("button", { label: `Post a night watch for ${guardCost(house).coins} coins. The next strike against you fails`, onclick: () => order({ type: "guard" }) }, `Night watch, ${guardCost(house).coins} coins`);
};

/** One line that says what to do next, for as long as it is useful. */
export const hintFor = (game: Game): string | undefined => {
  const house = game.houses[0];
  if (!house) return undefined;
  if (!optionsLeft(game, 0)) return game.lastDay ? house.legacy ? "Nothing left you can afford. Finish the contest." : "Choose your legacy, then finish the contest." : `Nothing left you can afford. End the day.`;
  // Coins past the limit are lost overnight, so say so while they can still be spent.
  if (!game.lastDay && house.resources.coins > RULES.carry) return `You can keep ${RULES.carry} coins overnight. Spend ${house.resources.coins - RULES.carry} more or lose them.`;
  if (game.lastDay) return `${house.legacy ? "Your legacy is sealed." : "Choose your legacy."} Spend what still scores, then bid the rest at the World fair in Projects.`;
  const mine = game.hexes.filter((hex) => hex.owner === 0).length + game.pending.sealed.filter((order) => order.house === 0).length;
  if (game.day === 1 && mine <= 1) return "Found a city on open ground, then plant forests around it: each one beside a city scores twice. Icons are free gifts.";
  if (game.day === 1 && house.offer.length === 4) return "Now open Projects and play one.";
  if (game.day === 2) return "Blue hexes flood next. Pour water from Planet. To keep a hex of yours dry, tap it and build a levee, a sea wall.";
  if (game.day === 3) return "Show points puts on each hex what a forest or city there would score. Hexes beside your cities are worth more.";
  if (game.day === RULES.auctionsFrom) return "From today, ground a rival can also reach goes to the biggest sealed bid.";
  if (game.day === 5) return "Rivals' empty flags inside your outline can be bought out.";
  return undefined;
};
