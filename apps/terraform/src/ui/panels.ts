import { lockOf, type Lock } from "../rules/locks.js";
import { worthOf } from "./worth.js";
import { markFor } from "../rules/plots.js";
import { standLoss, takeoverLoss } from "../rules/risk.js";
import { tonight } from "../rules/foresee.js";
import { softSpots } from "../rules/raids.js";
import { raidWords } from "./raids.js";
import { PLACES, placeGain, placesOf } from "../rules/places.js";
import { endText } from "./endClock.js";
import { nextFlood } from "../rules/ground.js";
import { projectOf, RULES, SABOTAGE, traitOf, type Project, lengthOf } from "../rules/content.js";
import { legaciesOf, legacyFull, breakthroughOf, breakthroughPoints, pledgeDay } from "../rules/visions.js";
import { stepsOrdered, stillToCome } from "../rules/threat.js";
import { houseAt } from "../rules/reach.js";
import { raceBars } from "./race.js";
import { legacyRows } from "./visionPanels.js";
import { basinRoom, check, costIn, costOf, incomeOf, reachOf, roomAt, share, stepsPerNight, tradeOf } from "../rules/engine.js";
import { firstPrize, milestonesOf, MILESTONES, dawnPlace, pointsNow, standings } from "../rules/score.js";
import { breakthroughGain } from "../rules/aiVisions.js";
import { wondersFor, wondersLeft } from "../rules/wonders.js";
import { standTarget } from "../rules/stands.js";
import { greatTonight, hasBounty, isChasing, onWatch, strikeLoss } from "../rules/rivalry.js";
import type { Action, Game, Guards, Meter } from "../rules/types.js";
import { costChips, count, h, icon, lowerFirst, sheet, twice, type IconName, unfold, unfolded, picture } from "./dom.js";
import { leaderOf, portrait } from "./faces.js";
import { type Panel } from "./hud.js";
import { gainOf, ordinal, plotTexts, sourcesTonight } from "./report.js";

export type PanelDeps = {
  /** The picture on a project's card. */
  readonly art: (id: string) => string;
  readonly game: Game;
  readonly order: (action: Action) => void;
  readonly close: () => void;
  readonly open: (panel: Panel) => void;
  readonly pickHexFor: (project: string) => void;
  readonly pickBasinFor: (project: string) => void;
  /** Shows these hexes on the map, with the panel out of the way. */
  readonly pointAt: (hexes: readonly number[], label: string) => void;
  /** Back to the first screen. The contest is saved and can be picked up again. */
  readonly leave: () => void;
};

const METERS: Record<Meter, string> = { temperature: "warmth", oxygen: "oxygen", oceans: "oceans" };
const COSTS = ["coins", "plants", "heat"] as const;
const LOCK_COLORS: Readonly<Record<Meter, string>> = { temperature: "var(--fire)", oxygen: "var(--leaf)", oceans: "var(--ice)" };
/** How far the planet still has to go before a project can be played: something to work towards, not a refusal. */
const lockBar = (game: Game, { meter, at, steps }: Lock): HTMLElement =>
  h("div", { class: "lock" }, `Opens at ${Math.round(at * 100)}% ${METERS[meter]}: ${count(steps, "more step")}`, h("div", { class: "bar", style: `--fill:${LOCK_COLORS[meter]}` }, h("i", { style: `width:${Math.min(100, (100 * share(game, meter)) / at)}%` })));

const needText = (project: Project): string => [
  ...Object.entries(project.before ?? {}).map(([meter, value]) => `Only until ${METERS[meter as Meter]} reaches ${Math.round(value * 100)}%.`)
].join(" ");

const emblemOf = (project: Project): IconName => (project.strike ? "scheme" : project.guard ? "shield" : project.kind === "module" ? "gear" : project.kind === "building" ? "works" : project.pours ? "drop" : project.warm ? "heat" : project.kind === "life" || project.green || project.gain?.plants ? "plants" : project.gain?.coins ? "coins" : "star");

const shortName = (name: string): string => name.replace("House ", "");

/** Where a day's coins come from, so it is plain what makes them grow. */
export const coinSources = (game: Game): readonly (readonly [string, number])[] => {
  const house = game.houses[0];
  if (!house) return [];
  const towns = game.hexes.filter((hex) => hex.owner === 0 && hex.piece?.kind === "city");
  const fromTowns = towns.length * RULES.cityPays + towns.filter((hex) => hex.piece?.grown).length * RULES.arcologyPays;
  const known = house.rating + tradeOf(game) + fromTowns + house.production.coins;
  return ([[`${count(house.rating, "planet point")}, 1 each`, house.rating], ["Trade, growing with the planet", tradeOf(game)], [`${count(towns.length, "city", "cities")}, ${RULES.cityPays} each, ${RULES.cityPays + RULES.arcologyPays} with towers`, fromTowns], ["Your House, buildings and upgrades", house.production.coins], ["Rent from empty claims", incomeOf(game, house).coins - known]] as const).filter(([, coins]) => coins !== 0);
};

export const coinsPanel = ({ game, order, close }: PanelDeps): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  return sheet("Your coins", `You have ${house.resources.coins}, and earn ${incomeOf(game, house).coins} every morning.`, close,
    h("div", { class: "list" }, ...coinSources(game).map(([from, coins]) => h("div", { class: "row", style: "display:flex;justify-content:space-between;gap:1rem" }, h("span", {}, from), h("strong", {}, `+${coins}`)))),
    !game.lastDay && h("small", {}, `You can keep up to ${RULES.carry} coins overnight. Anything above that is lost, for rivals too. Lost bids are paid back on top.`),
    h("div", { class: "list" }, ...(["plants", "heat"] as const).filter((pay) => house.resources[pay] >= RULES.sellSpare.amount).map((pay) => {
      const sell: Action = { type: "shift", pay };
      return h("button", { class: "act", disabled: !check(game, 0, sell).ok, onclick: () => order(sell) }, h("h3", {}, `Sell spare ${pay}`), h("small", {}, `Swap them for ${RULES.sellSpare.coins} coins.`.replace("them", pay === "heat" ? "it" : "them")), costChips(costOf(house, sell)));
    }), check(game, 0, { type: "send" }).ok && h("button", { class: "act", onclick: () => order({ type: "send" }) }, h("h3", {}, "Send seeds to the next world"), h("small", {}, "1 point. As often as you like."), costChips(costOf(house, { type: "send" })))));
};

const POSTS = { land: { title: "Guard your land", text: "Burning, blackouts and takeovers fail." }, lander: { title: "Guard your lander", text: "Sabotage hits whoever sent it, not your coins." } } as const;
/** One watch, one post: it stands over the land or over the lander. It is always for sale, so being hit is never just bad luck. */
const watchRow = (game: Game, order: (action: Action) => void): readonly (HTMLElement | undefined)[] => {
  const house = game.houses[0];
  if (!house || game.kind.gentle) return [];
  if (onWatch(game, house)) return [h("p", { class: "tip" }, house.guards ? `Your watch guards your ${house.guards} tonight.` : "Your watch guards everything you have tonight.")];
  return (["land", "lander"] as const).map((what) => {
    const verdict = check(game, 0, { type: "guard", what });
    return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order({ type: "guard", what }) }, h("h3", {}, POSTS[what].title), h("small", {}, verdict.ok ? POSTS[what].text : verdict.reason), costChips(costOf(house, { type: "guard" })));
  });
};

export const watchPanel = (game: Game, order: (action: Action) => void, close: () => void): HTMLElement => {
  const plots = plotTexts(game);
  return sheet("Post a night watch?", `It stands in one place, for tonight only, and costs ${RULES.guard.rise} coins more each time.${plots.length || game.kind.gentle ? "" : " Nobody has announced a strike tonight, but ground can still be taken over."}`, close,
    ...plots.map(({ text, cost }) => h("p", {}, h("strong", {}, text), ` ${cost}`)), takeoverLoss(game) > 0 && h("p", {}, h("strong", {}, "A rival could take over something of yours."), ` That would cost ${count(takeoverLoss(game), "point")}. A watch on your land stops it.`), standLoss(game) > 0 && h("p", {}, h("strong", {}, "You lead, so a rival far behind may make a last stand against you."), ` That would take ${count(standLoss(game), "point")}. Either watch stops it.`), h("div", { class: "list" }, ...watchRow(game, order), ...plots.flatMap(({ house }) => {
      const mark = markFor(game, house);
      const offer = (action: Action, title: string, text: string, coins: number): HTMLElement => { const verdict = check(game, 0, action); return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order(action) }, h("h3", {}, title), h("small", {}, verdict.ok ? text : verdict.reason), costChips({ coins })); };
      return [offer({ type: "truce", target: house }, `Pay off ${game.houses[house]?.name}`, "They keep the coins, and stay home tonight.", RULES.truceCoins), ...(mark ? [offer({ type: "truce", target: house, onto: mark.id }, `Send them after ${mark.name}`, "They leave you alone and strike there tonight. A watch could still stop them.", RULES.hireCoins)] : [])];
    })));
};

/** The last day's gamble, offered only to a player who has fallen well behind. */
const standRow = (game: Game, order: (action: Action) => void): HTMLElement | undefined => {
  const leader = standTarget(game, 0);
  if (!leader || (game.stand !== undefined && game.stand !== 0)) return undefined;
  if (game.stand === 0) return h("p", { class: "tip" }, `Your last stand against ${leader.name} is settled tonight.`);
  const verdict = check(game, 0, { type: "stand" });
  return twice(h("button", { class: "act", disabled: !verdict.ok }, h("h3", {}, "Make a last stand"), h("small", {}, `A gamble. Take ${RULES.stand.points} points from ${leader.name}, or lose ${RULES.stand.risk} if a night watch stops you. You can't know yet.`), costChips({ coins: RULES.stand.coins })), () => order({ type: "stand" }));
};

/** Three wonders, one choice. What each could score on the best free site is worked out, so the choice is about where. */
export const wonderPanel = ({ game, close, pickHexFor, art }: PanelDeps): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const reach = reachOf(game, 0);
  const sites = [...game.hexes.keys()].filter((hex) => roomAt(game, 0, hex) && (game.hexes[hex]?.owner === 0 || reach.has(hex)));
  const best = (project: string): number => Math.max(0, ...sites.map((hex) => breakthroughGain(game, house, hex, { owner: 0, piece: { kind: "building", project, grown: true } }) + placeGain(game, house, hex, { owner: 0, piece: { kind: "building", project, grown: true } })));
  return sheet("Raise a wonder", `One for you, on a hex you choose. What touches it is what it scores, even if built later. The planet has room for ${RULES.wondersEach} of each, so rivals can beat you to one.`, close, h("div", { class: "list" }, ...wondersFor(game, house).map((id) => {
    const project = projectOf(id);
    const cost = costOf(house, { type: "play", project: id });
    return h("button", { class: "act vision", disabled: (cost.coins ?? 0) > house.resources.coins || sites.length === 0, onclick: () => pickHexFor(id) }, h("span", { class: "art" }, picture(art(id)) ?? icon("star")), h("span", {}, h("h3", {}, project.name), h("small", {}, `${project.text} ${wondersLeft(game, id) === 1 ? "Only one more fits on this planet." : ""}`), h("strong", {}, ` Best free site now: ${count(best(id), "point")}.`), costChips(cost)));
  })));
};

export const projectsPanel = ({ game, order, close, open, pickHexFor, pickBasinFor, art }: PanelDeps): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const card = (id: string, held: boolean): HTMLElement => {
    const project = projectOf(id);
    const action: Action = { type: "play", project: id };
    const wasted = (project.warm && share(game, "temperature") >= 1 && "warmth") || (project.green && share(game, "oxygen") >= 1 && "oxygen");
    const needs = [needText(project), wasted ? `${wasted === "warmth" ? "Warmth" : "Oxygen"} is already full, so that part does nothing.` : ""].filter(Boolean).join(" ");
    const verdict = check(game, 0, project.pours ? { ...action, basin: game.basins.findIndex((_, i) => basinRoom(game, i) > 0) } : action);
    // A building's only open question is where it goes, so it is always worth trying the map.
    const room = project.kind !== "building" || game.hexes.some((_, hex) => roomAt(game, 0, hex));
    const poor = COSTS.find((resource) => (costOf(house, action)[resource] ?? 0) > house.resources[resource]);
    const blocked = poor ? `Needs ${costOf(house, action)[poor]} ${poor}` : !room ? "No free hex in reach" : project.pours && !game.basins.some((_, i) => basinRoom(game, i) > 0) ? (share(game, "oceans") >= 1 ? "The oceans are full" : "No basin takes more tonight") : !verdict.ok && !(project.kind === "building" && /hex/i.test(verdict.reason)) ? verdict.reason : undefined;
    const keep = check(game, 0, { type: "keep", project: id });
    const play = (): void => { if (project.kind === "building") pickHexFor(id); else if (project.pours) pickBasinFor(id); else order(targets instanceof HTMLSelectElement ? { ...action, target: Number(targets.selectedOptions[0]?.id.replace("aim-", "") ?? 1) } : action); };
    const targets = project.strike ? h("select", { label: "Aim it at" }, ...[...game.houses].filter((other) => other.id > 0 && other.alertUntil <= game.day).sort((a, b) => Number(onWatch(game, a)) - Number(onWatch(game, b)) || (game.dawn[b.id]?.total ?? 0) - (game.dawn[a.id]?.total ?? 0)).map((other) => h("option", { id: `aim-${other.id}` }, `${onWatch(game, other) ? "On watch: " : ""}${shortName(other.name)}${game.lastDay ? "" : `, loses ${strikeLoss(game, other, project)}`}`))) : undefined;
    // The button names its target: the list moves on by itself once a House has been struck.
    const aimed = (): string => (targets instanceof HTMLSelectElement ? `Strike ${/^(?:On watch: )?(\w+)/.exec(targets.selectedOptions[0]?.textContent ?? "")?.[1] ?? ""}` : "Play");
    const alert = project.strike ? game.houses.filter((other) => other.id > 0 && other.alertUntil > game.day).map(({ name }) => name) : [];
    const now = pointsNow(game, house, project);
    const worth = worthOf(game, house, project);
    const lock = lockOf(game, project);
    const suits = !blocked && ((project.per !== undefined && now >= project.per.most * 0.6) || (house.charge === "projects" && house.today.projects < 2));
    const go = h("button", { class: blocked ? "" : "main", disabled: blocked !== undefined, onclick: play }, lock ? "Not yet" : blocked ?? (project.kind === "building" ? "Place it" : project.pours ? "Pick a basin" : project.kind === "module" ? "Fit it" : aimed()));
    if (!blocked) targets?.addEventListener("change", () => { go.textContent = aimed(); });
    return h("div", { class: "card project" },
      h("div", { class: `art ${project.kind}` }, picture(art(id)) ?? icon(emblemOf(project)), now > 0 && h("b", { label: `${now} points` }, `+${now}`)),
      h("div", {}, h("h3", {}, project.name, suits && h("span", { class: "suits" }, project.per && now >= project.per.most * 0.6 ? "Suits you" : "Goal")), h("p", {}, project.kind === "life" && h("strong", {}, "Life. "), project.text, needs ? ` ${needs}` : undefined), lock && lockBar(game, lock), worth && h("p", { class: `value ${worth.tone}` }, worth.text), costChips(costOf(house, action))),
      targets,
      alert.length > 0 && h("small", {}, `${alert.join(" and ")} ${alert.length > 1 ? "were" : "was"} hit lately and can't be aimed at yet.`),
      h("div", { class: "pair" },
        go,
        !held && !game.lastDay && h("button", { disabled: !keep.ok, onclick: () => order({ type: "keep", project: id }) }, ...(costOf(house, { type: "keep", project: id }).coins ? ["Keep: ", icon("coins"), String(RULES.keepCoins)] : ["Keep"]))));
  };
  const great = greatTonight(game);
  const auction = (): HTMLElement => {
    const held = game.fair.bids[0] ?? 0;
    const most = house.resources.coins + held;
    const richest = Math.max(...game.houses.slice(1).map((other) => other.resources.coins));
    const guess = (great ? RULES.greatGuess : RULES.fairGuess).map((part) => Math.max(1, Math.round(richest * part))) as [number, number];
    let bid = held || Math.max(1, great ? Math.min(most, guess[1]) : most);
    const shown = h("output", {}, count(bid, "coin"));
    const change = (by: number): void => { bid = Math.max(1, Math.min(most, bid + by)); shown.textContent = count(bid, "coin"); };
    const purse = `The richest rival holds ${richest} coins. `;
    const odds = `${purse}${guess[0]} wins about half the time, ${guess[1]} nearly always.${held ? ` You have bid ${held}.` : ""}`;
    return h("div", { class: "card great" }, h("h3", {}, great ? `Tonight's great work: ${projectOf(great).name}` : `World fair: ${RULES.fairPoints} points, ${RULES.fairSecond} for second`), h("p", {}, great ? `${projectOf(great).text} Biggest secret bid wins it tonight, and second place scores ${RULES.greatSecond}. Losers get their coins back.` : `Biggest secret bid wins tonight.`), h("small", {}, odds),
      h("div", { class: "bid" }, h("span", {}, "Your bid"), h("button", { label: "Bid 5 less", onclick: () => change(-5) }, "−"), shown, h("button", { label: "Bid 5 more", onclick: () => change(5) }, "+")),
      h("button", { class: "main", disabled: most < 1, onclick: () => order({ type: "fair", bid }) }, held ? "Change your bid" : "Seal your bid"));
  };
  return sheet("Projects", `Play a card now, or keep it until the planet is ready for it. You can keep ${RULES.freeHand} for free.`, close,
    wondersFor(game, house).length > 0 && h("button", { class: "act", onclick: () => open("wonder") }, h("h3", {}, "Raise your wonder"), h("small", {}, "One each. Where it stands decides its score.")),
    (game.lastDay || great !== undefined) && auction(),
    standRow(game, order),
    house.hand.length > 0 && h("h3", {}, `Your cards: ${house.hand.length}${house.hand.length < RULES.freeHand ? ` of ${RULES.freeHand} kept free` : `. Keeping another costs ${RULES.keepCoins} coins`}`),
    h("div", { class: "hand" }, ...house.hand.map((id) => card(id, true))),
    (house.hand.length > 0 || house.offer.length === 0) && h("h3", {}, house.offer.length > 0 ? "Offered today" : "Nothing more on offer today"),
    h("div", { class: "hand" }, ...house.offer.map((id) => card(id, false))),
    house.offer.length > 0 && h("button", { class: "act", disabled: !check(game, 0, { type: "redraw" }).ok, onclick: () => order({ type: "redraw" }) }, h("h3", {}, "Swap these for new projects"), h("small", {}, house.today.redraws > 0 ? "Done for today." : "Once a day. Keep any you want first."), costChips(costOf(house, { type: "redraw" }))),
    h("button", { onclick: () => open("coins") }, "Where your coins come from"));
};

const meterRow = (game: Game, meter: Meter, name: string, color: string, ordered: number): HTMLElement => h("div", {},
  h("div", { class: "row", style: "display:flex;justify-content:space-between" }, h("span", {}, name), h("small", {}, `${game.meters[meter]} of ${game.goals[meter]}${ordered && game.meters[meter] < game.goals[meter] ? `, ${Math.min(ordered, stepsPerNight(game)[meter])} more tonight` : ""}`)),
  h("div", { class: "bar", style: `--fill:${color}` }, h("i", { class: "next", style: `width:${Math.min(100, (100 * (game.meters[meter] + ordered)) / game.goals[meter])}%` }), h("i", { style: `width:${share(game, meter) * 100}%` })));

/** Whose land the next pour puts under water. */
const floodNote = (game: Game, index: number): string => {
  const basin = game.basins[index];
  if (!basin) return "";
  if (basin.filled >= basin.hexes.length) return "Full";
  if (share(game, "oceans") >= 1) return "The oceans are full, so it stays as it is";
  const next = nextFlood(game, index).filter((hex) => !game.hexes[hex]?.walled);
  if (next.length === 0) return "Fills up tonight";
  const mine = next.filter((hex) => game.hexes[hex]?.owner === 0).length;
  const theirs = new Map<string, number>();
  for (const hex of next) { const owner = game.hexes[hex]?.owner ?? -1; if (owner > 0) { const name = game.houses[owner]?.name ?? ""; theirs.set(name, (theirs.get(name) ?? 0) + 1); } }
  const parts = [...(mine ? [`${mine} of yours`] : []), ...[...theirs].map(([name, n]) => `${n} of ${name}'s`)];
  return parts.length ? `Next pour floods ${parts.join(" and ")}` : `Next pour floods ${count(next.length, "empty hex", "empty hexes")}`;
};

export const planetPanel = ({ game, order, close, open, pointAt }: PanelDeps, project: string | undefined): HTMLElement => {
  const house = game.houses[0];
  if (!house) return h("div", {});
  const mine = { warm: game.pending.warm.length, green: game.pending.green.length, pours: game.pending.pours.length };
  const warm = (pay: "heat" | "coins"): HTMLElement => {
    const action: Action = { type: "warm", pay };
    const verdict = check(game, 0, action);
    return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order(action) }, h("h3", {}, share(game, "temperature") >= 1 ? `Keep the air mild with ${pay}` : `Raise warmth with ${pay}`), h("small", {}, verdict.ok ? "1 point, and 1 coin a day." : verdict.reason), costChips(costOf(house, action)));
  };
  const drowns = (hexes: readonly number[]): number => hexes.filter((hex) => game.hexes[hex]?.owner === 0 && game.hexes[hex]?.piece && !game.hexes[hex]?.walled).length;
  /** Water that would drown something of the player's own asks first, and says so on the button. */
  const pourButton = (lost: number, text: string, ok: boolean, action: Action): HTMLElement => {
    const button = h("button", { class: ok && !lost ? "main act" : "act", disabled: !ok, onclick: () => order(action) }, h("h3", {}, lost ? `Pour, and flood ${count(lost, "hex", "hexes")} you built on` : text), costChips(costOf(house, action)));
    return lost ? twice(button, () => order(action)) : button;
  };
  const basins = game.basins.flatMap((basin, i) => {
    if (basin.filled >= basin.hexes.length) return [];
    const action: Action = project ? { type: "play", project, basin: i } : { type: "pour", basin: i };
    const verdict = check(game, 0, action);
    const next = nextFlood(game, i);
    return [h("div", { class: "card" },
      h("div", { class: "row" }, h("div", {}, h("h3", {}, basin.name), h("small", {}, `${floodNote(game, i)}. ${basin.filled} of ${basin.hexes.length} hexes under water.`)), h("button", { onclick: () => (next.length > 0 ? pointAt(next, "Floods next") : pointAt(basin.hexes.slice(-1), basin.name)) }, "Show")),
      basinRoom(game, i) > 0 && pourButton(verdict.ok ? drowns(next) : 0, verdict.ok ? "Pour here" : verdict.reason, verdict.ok, action),
      basinRoom(game, i) <= 0 && h("small", {}, "No more water can be ordered here tonight."))];
  });
  if (project) return sheet("Choose a basin", `${projectOf(project).name}: ${projectOf(project).text}`, close, h("div", { class: "list" }, ...basins));
  return sheet("The planet", "Every step you order is 1 point, and 1 more coin every day. It all happens tonight.", close,
    h("p", {}, endText(game)),
    share(game, "temperature") < 1 && meterRow(game, "temperature", "Warmth", "var(--fire)", mine.warm), share(game, "oxygen") < 1 && meterRow(game, "oxygen", "Oxygen", "var(--leaf)", mine.green), share(game, "oceans") < 1 && meterRow(game, "oceans", "Oceans", "var(--ice)", mine.pours),
    h("small", {}, `The planet takes at most ${stepsPerNight(game).temperature} steps of warmth, ${stepsPerNight(game).oxygen} of oxygen and ${stepsPerNight(game).oceans} of water a night. ${share(game, "temperature") < 1 || share(game, "oxygen") < 1 ? "Warmth and oxygen past that still score, until the planet is warm enough. Water waits for another night." : "The planet is warm enough, so coins buy no more warmth. Your heat still scores."}`),
    (["temperature", "oxygen", "oceans"] as const).some((meter) => share(game, meter) >= 1) && h("p", { class: "tip" }, `Done: ${([["temperature", "warmth"], ["oxygen", "oxygen"], ["oceans", "water"]] as const).filter(([meter]) => share(game, meter) >= 1).map(([, name]) => name).join(", ")}.`),
    h("div", { class: "list" }, warm("heat"), check(game, 0, { type: "warm", pay: "coins" }).ok || share(game, "temperature") < 1 ? warm("coins") : undefined),
    h("button", { class: "act", onclick: () => open("places") }, h("h3", {}, `Places to make: ${placesOf(game, house).length} of ${PLACES.length}`), h("small", {}, `${RULES.placePoints} points each, and ${RULES.greatPlace} more once nothing around it is left open.`)),
    h("h3", {}, "Pour water into a basin"), h("small", {}, share(game, "oceans") >= 1 ? "The oceans are full." : `Room for ${count(Math.max(0, stepsPerNight(game).oceans - mine.pours), "more pour")} tonight, shared by every House. Each basin takes up to ${RULES.poursPerNight} a night.`), h("div", { class: "list" }, ...basins));
};

const watching = (game: Game, target: number, what: Guards): boolean => { const house = game.houses[target]; return house !== undefined && onWatch(game, house, what); };
const dearer = (game: Game, target: number): string => (game.houses[0] && hasBounty(game, game.houses[0], target) ? ` You score ${RULES.bounty}: the first strike of the day at the leader pays a bounty.` : "") + ((game.houses[target]?.alertUntil ?? 0) > game.day ? ` ${RULES.alertCoins} coins dearer, as they were just struck.` : "") + (game.houses[0] && isChasing(game, game.houses[0], target) ? ` ${RULES.chase.coins} coins off, as they are far ahead of you.` : "");
const sabotageRow = (game: Game, target: number, order: (action: Action) => void): HTMLElement => {
  const me = game.houses[0];
  const verdict = check(game, 0, { type: "sabotage", target });
  return twice(h("button", { class: "act", disabled: !verdict.ok }, h("h3", {}, "Sabotage them"), h("small", {}, verdict.ok ? `${watching(game, target, "lander") ? "A watch guards their lander, so it would backfire. " : ""}They lose ${game.lastDay ? `${RULES.sabotage.points} points at once` : `${strikeLoss(game, houseAt(game, target), SABOTAGE)} coins tomorrow`}.${dearer(game, target)} Each time costs you ${RULES.sabotage.rise} more.` : verdict.reason), me && costChips(costIn(game, me, { type: "sabotage", target }))), () => order({ type: "sabotage", target }));
};

/** Strikes at the two things a rival would miss most. Raids are the one attack that works on the last day. */
const raidRows = (game: Game, target: number, order: (action: Action) => void): readonly HTMLElement[] => softSpots(game, target).slice(0, 2).flatMap(({ hex, points }) => {
  const me = game.houses[0];
  if (!me) return [];
  const verdict = check(game, 0, { type: "raid", hex });
  return [twice(h("button", { class: "act", disabled: !verdict.ok }, h("h3", {}, `${raidWords(game.hexes[hex]?.piece).order}: −${points}`), h("small", {}, verdict.ok ? watching(game, target, "land") ? "A watch guards their land, so this would fail." : `They lose ${count(points, "point")} at once.${dearer(game, target)}` : verdict.reason), costChips(costIn(game, me, { type: "raid", hex }))), () => order({ type: "raid", hex }))];
});

/** Everything about one House's score and income, open to all. */
const houseCard = (game: Game, id: number, order?: (action: Action) => void): HTMLElement => {
  const house = game.houses[id];
  if (!house) return h("div", {});
  const income = incomeOf(game, house);
  const [best] = legaciesOf(game).filter(({ id: legacy }) => !house.pledged || legacy === house.legacy).map((legacy) => ({ legacy, points: legacyFull(game, house, legacy) })).sort((a, b) => b.points - a.points);
  const cards = house.played.filter(({ points }) => points > 0).map(({ id: card, points }) => `${projectOf(card).name} (+${points})`);
  const goals = house.projectPoints - house.played.reduce((sum, { points }) => sum + points, 0);
  const prizes = [...MILESTONES.filter((m) => game.milestones[m.id]?.includes(id)).map((m) => `${m.text} (+${firstPrize(game.milestones[m.id] ?? [])})`), ...MILESTONES.filter((m) => game.followers[m.id]?.includes(id)).map((m) => `${m.text}, later (+${RULES.followerPoints})`)];
  return h("div", { class: "card" },
    h("div", { class: "who" }, portrait(house.traitId), h("div", {}, h("h3", {}, id === 0 ? "You" : `${leaderOf(house.traitId)}, ${house.name}`), h("small", {}, traitOf(house.traitId).text))),
    h("p", {}, `Earns ${count(income.coins, "coin")}, ${count(income.plants, "plant")} and ${income.heat} heat a day. Holds ${house.resources.coins} coins (up to ${RULES.carry} kept from yesterday, its income, and any lost bids paid back) and ${house.hand.length ? count(house.hand.length, "saved project") : "no saved projects"}.`),
    h("p", {}, `Cards: ${[...cards, ...(goals > 0 ? [`daily goals and bounties (+${goals})`] : [])].join(", ") || "none yet"}.`),
    house.breakthroughs.length > 0 && h("p", {}, `Breakthroughs: ${house.breakthroughs.map((name) => `${breakthroughOf(name)?.name} (+${breakthroughPoints(game, house, [name])})`).join(", ")}.`),
    h("p", {}, `Prizes: ${prizes.join(", ") || "none yet"}.`),
    id > 0 && game.day >= 4 && h("p", {}, house.pledged ? `Pledged ${lowerFirst(best?.legacy.name ?? "")}: ${best?.points} so far.` : best && best.points > 0 ? `Likely legacy at the end: ${lowerFirst(best.legacy.name)}, ${best.points} so far.` : "No legacy to speak of yet."),
    id > 0 && !game.lastDay && h("p", {}, h("strong", {}, `Likely to make ${Math.max(0, (tonight(game)[id] ?? 0) - RULES.foreseeWithin)} to ${Math.max(0, tonight(game)[id] ?? 0) + RULES.foreseeWithin} points tonight.`), `${sourcesTonight(game, id) ? ` Mostly from ${sourcesTonight(game, id)}.` : ""} Now and then a contested hex brings more.`),
    id > 0 && game.lastDay && h("p", {}, h("strong", {}, `Could still gain about ${stillToCome(game, house).low} to ${stillToCome(game, house).high} today`), ", with its coins and legacy."),
    id > 0 && onWatch(game, house) && h("p", { class: "tip" }, house.guards === "land" ? "On watch over its land: burning and blackouts fail, but sabotage works." : house.guards === "lander" ? "On watch over its lander: sabotage backfires, but its land lies open." : "On watch over everything it has: strikes fail."),
    house.modules.length > 0 && h("p", {}, `Upgrades: ${house.modules.map((name) => projectOf(name).name).join(", ")}.`),
    ...(id > 0 && order ? [...raidRows(game, id, order), sabotageRow(game, id, order)] : []));
};

export const scoreTable = (game: Game, order?: (action: Action) => void): HTMLElement => {
  const detail = h("div", {});
  return h("div", { class: "list" }, table(game, (id) => { detail.replaceChildren(houseCard(game, id, order)); detail.scrollIntoView({ block: "nearest" }); }), detail);
};
const table = (game: Game, open: (id: number) => void): HTMLElement => h("div", { class: "scroll" }, h("table", {},
  h("thead", {}, h("tr", {}, ...["House", "Points", "Planet", "Forest", "City", "Cards", "Bonus", "Prizes"].map((name) => h("th", {}, name)))),
  h("tbody", {}, ...standings(game).map(({ house, score }) => h("tr", { class: house.id === 0 ? "me" : "" },
    h("td", {}, h("button", { class: "open", onclick: () => open(house.id) }, h("span", { class: "chip", style: `--house:${traitOf(house.traitId).color}` }), house.id === 0 ? "You" : house.name.replace("House ", ""))),
    ...[score.total, score.rating, score.forests, score.cities, score.projects, score.breakthroughs + score.places, score.milestones + score.legacy].map((n) => h("td", {}, String(n))))))));

export const scoresPanel = ({ game, close, order, leave, open }: PanelDeps): HTMLElement => {
  const me = game.houses[0];
  if (!me) return h("div", {});
  const nameOf = (id: number): string => (id === 0 ? "you" : game.houses[id]?.name ?? "");
  const won = milestonesOf(game).filter(({ id }) => game.milestones[id]?.includes(0) || game.followers[id]?.includes(0)).length;
  const left = milestonesOf(game).filter(({ id }) => !game.milestones[id]).length;
  const usual = game.day < 3 ? 0 : Math.round(game.houses.slice(1).reduce((sum, { id }) => sum + gainOf(game, id).total, 0) / Math.max(1, game.houses.length - 1));
  const detail = h("div", {});
  return sheet("Standings", `You were ${ordinal(dawnPlace(game, 0))} this morning. Rivals move tonight${usual > 0 && !game.lastDay ? `: they gained about ${usual} points each yesterday` : ""}.`, close,
    game.lastDay && h("small", {}, "Beside each rival is about what it could still gain today. Level on points, whoever holds more land wins."),
    raceBars(game, { extra: stepsOrdered(game), threats: game.lastDay, open: (id) => { detail.replaceChildren(houseCard(game, id, order)); detail.scrollIntoView({ block: "nearest" }); } }), detail,
    unfolded(game.day <= 5, `Milestones: ${won} of yours, ${left} still open`, h("small", {}, `A race to get there first, counted at the end of each night from night ${RULES.milestonesFrom}. ${RULES.milestonePoints} points for the first House, ${RULES.milestoneTie} each if several arrive on the same night, ${RULES.followerPoints} for anyone later.`), h("div", { class: "list" }, ...milestonesOf(game).map((milestone) => {
      const taken = game.milestones[milestone.id];
      const mine = Math.min(milestone.target, milestone.progress(game, me) + (milestone.id === "shaper" ? stepsOrdered(game) : 0));
      const rival = [...game.houses].filter((other) => other.id > 0).sort((a, b) => milestone.progress(game, b) - milestone.progress(game, a))[0];
      return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, milestone.text), h("small", {}, taken ? `Won by ${taken.map(nameOf).join(" and ")}.${taken.includes(0) || game.followers[milestone.id]?.includes(0) ? "" : ` You ${mine} of ${milestone.target}, still worth ${RULES.followerPoints}.`}` : `You ${mine} of ${milestone.target}. ${rival?.name.replace("House ", "")} ${rival ? milestone.progress(game, rival) : 0}.`)), !taken && h("div", { class: "bar" }, h("i", { style: `width:${(100 * mine) / milestone.target}%` })));
    }))),
    unfold(me.legacy ? `Legacies: yours is ${lowerFirst(legaciesOf(game).find(({ id }) => id === me.legacy)?.name ?? "")}` : pledgeDay(game) === Infinity ? "Legacies: choose one on the last day" : "Legacies: choose one on the last day, or pledge early", h("small", {}, `What your House will be remembered for. Up to ${RULES.legacyMost[lengthOf(game)]} points, or two thirds if a rival with more picks the same.`), h("div", { class: "list" }, ...legacyRows(game))),
    h("small", {}, `${stepsOrdered(game) > 0 ? `Your points include ${stepsOrdered(game)} for tonight's planet steps. ` : ""}${game.day >= 3 && !game.lastDay ? "The faint bars are where rivals are likely to be by morning. " : ""}Tap a House to see what it has, or to strike at it.`),
    game.day >= pledgeDay(game) && !game.lastDay && !me.pledged && h("button", { class: "act", onclick: () => open("legacy") }, h("h3", {}, "Pledge your legacy"), h("small", {}, `Pays at the end. Pledge before the last day for up to ${RULES.pledgeBonus} more. A rival with more can only take that extra away.`)),
    ...watchRow(game, order),
    h("details", {}, h("summary", {}, "Where every House's points come from"), scoreTable(game, order), h("small", {}, "Planet is 20 to start with, plus 1 for every step of warmth, oxygen or water a House ordered. City counts points, not cities. Cards are projects and daily goals. Bonus is from breakthroughs and places. Prizes are milestones and, at the end, the legacy.")),
    h("button", { onclick: leave }, "Leave for now. This contest is saved"));
};

