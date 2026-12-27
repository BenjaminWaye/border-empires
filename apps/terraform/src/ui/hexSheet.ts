import { bidAfter } from "../rules/ground.js";
import { projectOf, RULES } from "../rules/content.js";
import { basinRoom, check, coastBonus, costIn, fairBid, incomeOf, meltShare, nightsLeft, poursUntilFlood, reachOf, roomAt, contenders, share } from "../rules/engine.js";
import { neighbours } from "../rules/hex.js";
import { onRivalHome, perk } from "../rules/reach.js";
import { placesIf } from "../rules/places.js";
import { breakthroughGain } from "../rules/aiVisions.js";
import { firmOf, gainIf, growthPoints, pointsIf, reefPoints, scoreOf } from "../rules/score.js";
import type { Action, Game, Hex } from "../rules/types.js";
import { siteScore } from "../rules/worldgen.js";
import { costChips, count, h, lowerFirst, sheet } from "./dom.js";
import { portrait } from "./faces.js";

const BONUS_NAMES = { plants: "plants", heat: "heat", coins: "coins", project: "project card" } as const;

const titleOf = (game: Game, hex: Hex): string => {
  if (hex.terrain === "ocean") return `${hex.reef === undefined ? "Ocean" : hex.reef === 0 ? "Your reef" : `${game.houses[hex.reef]?.name}'s reef`}, ${game.basins[hex.basin]?.name ?? ""}`;
  if (hex.terrain === "ice") return "Polar ice";
  const whose = hex.owner < 0 ? "Open" : hex.owner === 0 ? "Your" : `${game.houses[hex.owner]?.name}'s`;
  if (!hex.piece) return `${whose} ${hex.basin >= 0 ? "basin floor" : hex.owner < 0 ? "ground" : "claim"}`;
  const { kind, grown, project } = hex.piece;
  return `${whose} ${kind === "afc" ? "lander" : kind === "building" ? projectOf(project ?? "").name.toLowerCase() : grown ? (kind === "forest" ? "wild forest" : "arcology") : kind}`;
};

const forestsBeside = (game: Game, index: number): number => neighbours(game.grid, index).filter((n) => game.hexes[n]?.piece?.kind === "forest").length;

const factsOf = (game: Game, index: number): string[] => {
  const hex = game.hexes[index];
  if (!hex) return [];
  const facts: string[] = [];
  const pours = poursUntilFlood(game, index);
  if (hex.walled) facts.push("A levee keeps the sea out.");
  if (pours > 0) facts.push(game.kind.gentle && hex.owner === 0 ? `Low ground in ${game.basins[hex.basin]?.name}. Gentle rivals won't flood it, but your own water can.` : `${game.basins[hex.basin]?.name} floods this hex in ${count(pours, "more pour")}. ${pours <= RULES.poursPerNight ? "It could flood tonight." : `It is safe tonight: at most ${RULES.poursPerNight} fall in one night.`}`);
  if (hex.owner >= 0 && !hex.piece) { const nights = nightsLeft(game, index); facts.push(nights <= 1 ? `${hex.owner === 0 ? "Your claim" : "This claim"} ends tonight unless something is built here.` : `The claim ends in ${nights} nights unless something is built here.`); }
  if (hex.terrain === "ice") facts.push(`Melts into new land once warmth reaches ${Math.round(meltShare(game, index) * 100)}%.`);
  if (hex.bonus && hex.terrain === "land") facts.push(`Gift for the first to take it: ${hex.bonus.kind === "project" ? "a" : hex.bonus.amount} ${BONUS_NAMES[hex.bonus.kind]}.`);
  if (hex.piece?.kind === "city") facts.push(`Scores ${RULES.cityPoints + forestsBeside(game, index) + (hex.piece.grown ? RULES.growCity.points : 0)}: 1, plus ${count(forestsBeside(game, index), "forest")} beside it${hex.piece.grown ? `, plus ${RULES.growCity.points} for its towers` : ""}.`);
  if (hex.piece?.kind === "forest") facts.push(hex.piece.grown ? `Scores ${1 + RULES.growForest.points} with its wildlife, and 1 more for each city beside it.` : "Scores 1, and 1 more for each city beside it.");
  if (hex.piece?.kind === "building") facts.push(`${projectOf(hex.piece.project ?? "").text}${hex.piece.grown ? ` Its second storey doubles what it pays each day and adds ${RULES.growBuilding.points} points.` : ""}`);
  return facts;
};

const landerSheet = (game: Game, owner: number, close: () => void): HTMLElement => {
  const house = game.houses[owner];
  if (!house) return h("div", {});
  const income = incomeOf(game, house);
  const score = scoreOf(game, house);
  return sheet(owner === 0 ? "Your lander" : `${house.name}'s lander`, "The Automated Fabrication Complex (AFC) that fell from orbit. Its drones build everything.", close,
    h("p", {}, `${owner === 0 ? "You earn" : "They earn"} ${income.coins} coins, ${income.plants} plants and ${income.heat} heat a day, and ${owner === 0 ? "have" : "hold"} ${firmOf(score)} points${score.awards ? `, plus ${score.awards} in awards if the contest ended now` : ""}.`),
    h("p", {}, house.modules.length ? `Fitted upgrades: ${house.modules.map((id) => `${projectOf(id).name} (${projectOf(id).text.toLowerCase().replace(/\.$/, "")})`).join("; ")}.` : `No upgrades fitted yet. ${owner === 0 ? "Find them in Projects." : ""}`));
};

export const landingSheet = (game: Game, index: number, landable: boolean, land: () => void, close: () => void): HTMLElement => {
  const dry = neighbours(game.grid, index).filter((n) => game.hexes[n]?.terrain === "land" && (game.hexes[n]?.basin ?? 0) < 0).length;
  const score = siteScore(game, index);
  const word = score > 14 ? "Excellent" : score > 11.5 ? "Good" : score > 9 ? "Fair" : "Poor";
  const why = game.hexes[index]?.terrain === "ice" ? "The ice won't hold a lander." : "Dark basins will flood. Pick dry ground.";
  return sheet(landable ? `${word} landing site` : "Can't land here", landable ? `${dry} of 6 neighbouring hexes stay dry.` : why, close,
    landable && h("button", { class: "main", onclick: land }, "Land here"));
};

export type HexSheetDeps = { readonly game: Game; readonly hex: number; readonly bid: number; readonly setBid: (bid: number) => void; readonly order: (action: Action) => void; readonly withdraw: (hex: number) => void; readonly close: () => void; readonly only: string | undefined };

export const hexSheet = ({ game, hex: index, bid, setBid, order, withdraw, close, only }: HexSheetDeps): HTMLElement => {
  const hex = game.hexes[index];
  const house = game.houses[0];
  if (!hex || !house) return h("div", {});
  if (hex.piece?.kind === "afc") return landerSheet(game, hex.owner, close);
  const facts = factsOf(game, index);
  const waiting = game.pending.sealed.find((entry) => entry.house === 0 && entry.hex === index);
  if (waiting) return sheet(titleOf(game, hex), `Your ${waiting.placement === "buyout" ? "buyout" : waiting.placement} is sealed with a bid of ${count(waiting.bid, "coin")}. It is settled tonight.`, close, h("button", { onclick: () => withdraw(index) }, "Take it back and change it"));

  const coast = coastBonus(game, house, index);
  const coastNote = coast > 0 ? ` Coast pays ${coast} coins.` : "";
  const row = (name: string, effect: string, action: Action, hide = false): HTMLElement | undefined => {
    const verdict = check(game, 0, action);
    if (hide && !verdict.ok) return undefined;
    // When this order leaves too little for the bid chosen above, say what will really be bid.
    const cut = "bid" in action && verdict.ok && (action.bid ?? 0) < bid ? `You can only afford to bid ${action.bid ?? 0} on top of this, not ${bid}. ` : "";
    return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order(action) }, h("h3", {}, name), h("small", {}, verdict.ok ? `${cut}${effect}` : (action.type === "forest" || action.type === "reef") && verdict.reason.endsWith("coins") ? `${verdict.reason}. Each plant you save up makes it cheaper` : action.type === "grow" ? `${verdict.reason}. ${effect}` : verdict.reason), costChips(costIn(game, house, action), "bid" in action ? action.bid ?? 0 : 0));
  };
  const wall = hex.owner === 0 && poursUntilFlood(game, index) > 0 ? row("Build a levee", "A wall against the sea. This hex never floods.", { type: "wall", hex: index }) : undefined;
  const bidding = (text: string, more: string): HTMLElement => h("div", { class: "card" }, h("p", {}, h("strong", {}, text)),
    h("div", { class: "bid" }, h("span", {}, "Your sealed bid"), h("button", { label: "Bid less", disabled: bid <= 0, onclick: () => setBid(Math.max(0, bid - 1)) }, "−"), h("output", {}, count(bid, "coin")), h("button", { label: "Bid more", disabled: bid >= house.resources.coins, onclick: () => setBid(bid + 1) }, "+"), h("button", { class: "five", label: "Bid 5 more", disabled: bid + 5 > house.resources.coins, onclick: () => setBid(bid + 5) }, "+5")),
    h("details", {}, h("summary", {}, "How bidding works"), h("p", {}, more)));

  const queued = game.pending.pours.filter((pour) => pour.basin === hex.basin).length;
  const pourHere = hex.basin >= 0 && basinRoom(game, hex.basin) > 0 ? row(hex.owner > 0 && poursUntilFlood(game, index) === queued + 1 ? "Flood this hex" : `Pour water into ${game.basins[hex.basin]?.name}`, "1 point, and 1 coin a day. The next low hexes flood tonight.", { type: "pour", basin: hex.basin }) : undefined;
  if (hex.terrain === "land" && hex.owner > 0) {
    const rival = game.houses[hex.owner];
    const buy = { type: "buyout", hex: index, bid } as const;
    return sheet(titleOf(game, hex), facts.join(" ") || undefined, close,
      !hex.piece && h("div", { class: "list" }, bidding(`Buy this claim for ${RULES.buyout.coins} coins, plus a bid if you expect competition.`, `${rival?.name} gets the ${RULES.buyout.coins} coins and you take the hex tonight, unless they build on it first or another House bids more.`), row("Buy it out", "Yours tomorrow morning.", buy)),
      hex.piece && !hex.piece.grown && hex.piece.kind !== "city" && h("div", { class: "list" }, check(game, 0, { type: "buyout", hex: index }).ok ? bidding(`Take it over for ${RULES.takeover.coins} coins, plus a bid in case others want it.`, `The ${hex.piece.kind} stays and is yours tomorrow. ${rival?.name} gets half the price. They can stop it by letting a forest grow wild today.`) : undefined, row("Take it over", `${hex.piece.kind === "forest" ? `${count(pointsIf(game, 0, index, "forest"), "point")} for you, and gone from them. ` : "What it pays each day comes to you. "}Settled tonight.`, buy)),
      hex.piece?.grown && hex.piece.kind !== "building" && h("div", { class: "list" }, row(hex.piece.kind === "city" ? "Black out the towers" : "Start a wildfire", `${rival?.name} loses ${hex.piece.kind === "city" ? RULES.growCity.points : RULES.growForest.points} points now, and must pay to grow it again.`, { type: "raid", hex: index })),
      pourHere && h("div", { class: "list" }, pourHere),
      rival && h("div", { class: "who" }, portrait(rival.traitId), h("small", {}, `${rival.name} has ${firmOf(scoreOf(game, rival))} points.`)));
  }
  if (hex.terrain === "ocean") {
    if (hex.reef !== undefined) return sheet(titleOf(game, hex), `Scores ${reefPoints(game, hex.reef, index)}: 1, plus 1 beside a city of the same House and 1 beside another of its reefs.`, close, h("div", { class: "list" }, pourHere));
    const paid = house.resources.plants >= (costIn(game, house, { type: "reef", hex: index, pay: "plants" }).plants ?? 0) ? "plants" : "coins";
    return sheet(titleOf(game, hex), check(game, 0, { type: "reef", hex: index, pay: paid }).ok ? "Open sea. A reef can grow here." : "Open sea.", close, h("div", { class: "list" }, row("Grow a reef", `${count(pointsIf(game, 0, index, "reef"), "point")}${placesIf(game, house, index, { reef: 0 }).length ? ", with 2 for making a Coral lagoon" : ""}. Reefs score 1, plus 1 beside your city and 1 beside another of your reefs. Each one makes the next dearer.`, { type: "reef", hex: index, pay: paid }), pourHere));
  }
  if (hex.terrain !== "land" || hex.owner > 0) return sheet(titleOf(game, hex), undefined, close, facts.length > 0 && h("p", {}, facts.join(" ")));
  if (hex.piece) {
    const upgrade = hex.piece.grown ? undefined : hex.piece.kind === "building" ? row("Add a second storey", `${RULES.growBuilding.points} points${game.lastDay ? "" : ", and it pays twice as much every day"}. It can no longer be taken over. Each one makes the next dearer.`, { type: "grow", hex: index }) : hex.piece.kind === "forest" ? row("Let it grow wild", `A giant tree, flowers and birds move in. ${growthPoints(game, index)} more points.`, { type: "grow", hex: index }) : row("Raise an arcology", `Towers over the domes. ${growthPoints(game, index)} more points.`, { type: "grow", hex: index });
    return sheet(titleOf(game, hex), facts.join(" ") || undefined, close, h("div", { class: "list" }, upgrade, wall, hex.piece.kind === "building" && row("Clear the site", "Takes this building down, and what it pays each day, so you can build here again.", { type: "clear", hex: index })));
  }

  const far = hex.owner < 0 && !reachOf(game, 0).has(index);
  if (far && !(game.day >= RULES.colony.from && roomAt(game, 0, index, "city"))) return sheet(titleOf(game, hex), onRivalHome(game, 0, index) ? "You can't build here: it touches a rival's city or lander." : `Out of reach. Your lander reaches ${RULES.reach + perk(house, "reach")} hexes and each of your cities ${RULES.reach}.${game.day < RULES.colony.from ? ` From day ${RULES.colony.from} it can send a colony further out.` : ""}`, close, facts.length > 0 && h("p", {}, facts.join(" ")));
  const rivals = contenders(game, 0, index);
  const room = neighbours(game.grid, index).filter((n) => { const at = game.hexes[n]; return at?.terrain === "land" && !at.piece && at.basin < 0; }).length;
  const cities = neighbours(game.grid, index).filter((n) => game.hexes[n]?.piece?.kind === "city");
  const mine = cities.filter((n) => game.hexes[n]?.owner === 0).length;
  /** A bid never takes coins the order itself needs. */
  const sealedFor = (action: Action): Action => (rivals.length > 0 ? { ...action, bid: bidAfter(house, costIn(game, house, action), bid) } as Action : action);
  const pay = house.resources.plants >= (costIn(game, house, { type: "forest", hex: index, pay: "plants" }).plants ?? 0) ? "plants" : "coins";
  const short = Math.max(0, (costIn(game, house, { type: "forest", hex: index, pay: "plants" }).plants ?? 0) - house.resources.plants);
  const air = share(game, "oxygen") < 1 ? " 1 more point tonight, for oxygen." : "";
  const worth = (kind: "forest" | "city"): string => {
    const { total, awards, breakthroughs } = gainIf(game, 0, index, kind);
    const made = placesIf(game, house, index, { owner: 0, piece: { kind } });
    const extra = [made.length > 0 && `${made.length * RULES.placePoints} for making a ${made.map(({ name, text }) => `${name} (${lowerFirst(text)})`).join(" and a ")}`, breakthroughs > 0 && `${breakthroughs} from your breakthroughs`, awards > 0 && `${awards} for an award if you still hold it at the end`].filter(Boolean).join(", ");
    return `${count(total, "point")}${extra ? `, ${extra}` : ""}.`;
  };
  const rows = far ? [row("Send a colony", `Your lander flies a city out here, beyond your reach, for ${RULES.colony.coins} coins more. ${worth("city")} You can then build up to 2 hexes from it.${coastNote}`, sealedFor({ type: "city", hex: index }))] : [
    row("Plant a forest", `${short > 0 ? `You are ${count(short, "plant")} short, so coins cover the rest. ` : ""}${worth("forest")}${mine ? ` ${mine} from your ${mine === 1 ? "city" : "cities"}.` : ""}${game.lastDay ? " Too late for it to grow wild: that takes a night." : ` From tomorrow it can grow wild for ${RULES.growForest.points} more.`}${air}${cities.length > mine ? " A rival city gains too." : ""}${coastNote}`, sealedFor({ type: "forest", hex: index, pay })),
    row("Found a city", `${worth("city")} Room for ${count(room, "more forest")} beside it, worth 1 point each whoever plants them. Pays ${RULES.cityPays} coins every day. Reaches 2 hexes further.${rivals.length > 0 ? " If a rival founds one beside it tonight with a bigger bid, yours can't go ahead and your coins come back." : ""}${coastNote}`, sealedFor({ type: "city", hex: index })),
    hex.owner === 0 ? row("Hold it longer", `Keeps your claim for another ${RULES.claimNights} nights.`, { type: "claim", hex: index }, true) : row("Claim it", `Holds the hex for ${RULES.claimNights} nights. Build on it by then, or it is open ground again.`, sealedFor({ type: "claim", hex: index })),
    wall,
    pourHere
  ];
  const bonusFor = (project: string): string => { const extra = breakthroughGain(game, house, index, { owner: 0, piece: { kind: "building", project } }); return extra > 0 ? ` ${count(extra, "more point")} here from your breakthroughs.` : ""; };
  const placeFor = (project: string): string => placesIf(game, house, index, { owner: 0, piece: { kind: "building", project } }).map(({ name }) => ` ${RULES.placePoints} points for making a ${name}.`).join("");
  const buildings = [...house.hand, ...house.offer].map(projectOf).filter((project) => project.kind === "building" && (only === undefined || project.id === only)).map((project) => row(`Build ${project.name.toLowerCase()}`, `${project.text}${placeFor(project.id)}${bonusFor(project.id)}${coastNote}`, sealedFor({ type: "play", project: project.id, hex: index }), only === undefined));
  return sheet(titleOf(game, hex), facts.join(" ") || undefined, close,
    rivals.length > 0 && bidding(`${rivals.map((id) => game.houses[id]?.name).join(" and ")} could want this hex too, so you bid for it. The biggest bid tonight gets it${bid === 0 ? ", and 0 rarely wins" : bid === fairBid(game) ? `. ${bid} is a good guess` : ""}.${game.wonBids.length ? ` Recent winners bid ${game.wonBids.slice(0, 4).join(", ")}.` : ""} ${rivals.map((id) => `${game.houses[id]?.name.replace("House ", "")} has ${count(game.houses[id]?.resources.coins ?? 0, "coin")}`).join(", ")}.`, `Whatever you order here waits until tonight, so any gift or bonus arrives tomorrow. If nobody else orders here, you get it. Losers get their coins back, and ties go to the House with fewer planet steps.`),
    h("div", { class: "list" }, ...(only !== undefined ? buildings : far ? rows : [...rows, ...buildings])));
};
