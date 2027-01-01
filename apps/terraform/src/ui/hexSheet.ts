import { bidFor, intentToday } from "../rules/intents.js";
import { atRisk } from "../rules/risk.js";
import { growCoins } from "../rules/works.js";
import { canBeRaided, raidLoss } from "../rules/raids.js";
import { raidWords } from "./raids.js";
import { playable } from "../rules/wonders.js";
import { bidAfter, strongBid } from "../rules/ground.js";
import { isWonder, projectOf, RULES } from "../rules/content.js";
import { basinRoom, check, coastBonus, costIn, fairBid, incomeOf, meltShare, nightsLeft, poursUntilFlood, reachOf, roomAt, contenders, share } from "../rules/engine.js";
import { hasBounty } from "../rules/rivalry.js";
import { neighbours } from "../rules/hex.js";
import { onRivalHome, perk } from "../rules/reach.js";
import { greatIf, placeGain, placesIf } from "../rules/places.js";
import { breakthroughGain } from "../rules/aiVisions.js";
import { gainIf, growthPoints, pointsIf, pointsNow, reefPoints, scoreOf } from "../rules/score.js";
import type { Action, Game, Hex, Piece } from "../rules/types.js";
import { siteScore } from "../rules/worldgen.js";
import { costChips, count, h, lowerFirst, sheet, twice, withArticle } from "./dom.js";
import { portrait } from "./faces.js";

const BONUS_NAMES = { plants: "plants", heat: "heat", coins: "coins", project: "project card" } as const;

/** What waits on open ground for whoever takes it first. */
export const giftOf = ({ bonus }: Hex): string => (bonus ? `${bonus.kind === "project" ? "a" : bonus.amount} ${BONUS_NAMES[bonus.kind]}` : "");

const titleOf = (game: Game, hex: Hex): string => {
  if (hex.terrain === "ocean") return `${hex.reef === undefined ? "Ocean" : hex.reef === 0 ? "Your reef" : `${game.houses[hex.reef]?.name}'s reef`}, ${game.basins[hex.basin]?.name ?? ""}`;
  if (hex.terrain === "ice") return "Polar ice";
  const whose = hex.owner < 0 ? "Open" : hex.owner === 0 ? "Your" : `${game.houses[hex.owner]?.name}'s`;
  if (!hex.piece) return `${whose} ${hex.basin >= 0 ? "basin floor" : hex.owner < 0 ? "ground" : "claim"}`;
  const { kind, grown, project } = hex.piece;
  return `${whose} ${kind === "afc" ? "lander" : kind === "building" ? projectOf(project ?? "").name.toLowerCase() : grown ? (kind === "forest" ? "wild forest" : "arcology") : kind}`;
};

const forestsBeside = (game: Game, index: number): number => neighbours(game.grid, index).filter((n) => game.hexes[n]?.piece?.kind === "forest").length;

/** What a name with a question mark over this hex means, said first: a word on the map should explain itself when it is tapped. */
export const promiseOf = (game: Game, index: number): readonly string[] => {
  const me = game.houses[0];
  if (!me || game.phase !== "day" || game.hexes[index]?.piece) return [];
  const told = new Set<string>();
  return (["forest", "city"] as const).filter((kind) => roomAt(game, 0, index, kind)).flatMap((kind) => placesIf(game, me, index, { owner: 0, piece: { kind } }).filter(({ id, hint }) => hint === undefined && !told.has(id)).map(({ id, name, text }) => { told.add(id); return `${name}: ${lowerFirst(text)}. A ${kind} here would make one, for ${RULES.placePoints} points.`; }));
};

const factsOf = (game: Game, index: number): string[] => {
  const hex = game.hexes[index];
  if (!hex) return [];
  const facts: string[] = [];
  const pours = poursUntilFlood(game, index);
  const risk = hex.owner === 0 ? atRisk(game).find((one) => one.hex === index) : undefined;
  if (risk) facts.push(`At risk: ${risk.rival.name} has half surrounded this and could take it over tonight for ${RULES.takeover.coins} coins. They hold ${risk.rival.resources.coins}. Upgrading it, or a watch on your land, stops them.`);
  if (hex.walled) facts.push("A levee keeps the sea out.");
  facts.push(...promiseOf(game, index));
  if (pours > 0) facts.push(game.kind.gentle && hex.owner === 0 ? `Low ground in ${game.basins[hex.basin]?.name}. Gentle rivals won't flood it, but your own water can.` : `${game.basins[hex.basin]?.name} floods this hex in ${count(pours, "more pour")}. ${pours <= RULES.poursPerNight ? "It could flood tonight. The sea leaves a reef where a forest stood, and takes anything else for half its price back. A levee keeps it dry." : `It is safe tonight: at most ${RULES.poursPerNight} fall in one night.`}`);
  if (hex.owner >= 0 && !hex.piece) { const nights = nightsLeft(game, index); facts.push(nights <= 1 ? `${hex.owner === 0 ? "Your claim" : "This claim"} ends tonight unless something is built here.` : `The claim ends in ${nights} nights unless something is built here.`); }
  if (hex.terrain === "ice") facts.push(`Melts into new land once warmth reaches ${Math.round(meltShare(game, index) * 100)}%.`);
  if (hex.bonus && hex.terrain === "land") facts.push(`Gift for the first to take it: ${giftOf(hex)}.`);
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
    h("p", {}, `${owner === 0 ? "You earn" : "They earn"} ${income.coins} coins, ${income.plants} plants and ${income.heat} heat a day, and ${owner === 0 ? "have" : "hold"} ${score.total} points.`),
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

/** The most the player can bid here: what the cheapest order on this hex leaves over. */
export const bidRoom = (game: Game, hex: number): number => {
  const me = game.houses[0];
  if (!me) return 0;
  const orders: readonly Action[] = [{ type: "claim", hex }, { type: "forest", hex, pay: "plants" }, { type: "forest", hex, pay: "coins" }, { type: "city", hex }, { type: "buyout", hex }];
  const prices = orders.filter((action) => check(game, 0, action).ok).map((action) => costIn(game, me, action).coins ?? 0);
  return Math.max(0, me.resources.coins - (prices.length ? Math.min(...prices) : 0));
};

export const hexSheet = ({ game, hex: index, bid, setBid, order, withdraw, close, only }: HexSheetDeps): HTMLElement => {
  const hex = game.hexes[index];
  const house = game.houses[0];
  if (!hex || !house) return h("div", {});
  if (hex.piece?.kind === "afc") return landerSheet(game, hex.owner, close);
  const facts = factsOf(game, index);
  const waiting = game.pending.sealed.find((entry) => entry.house === 0 && entry.hex === index);
  if (waiting) return sheet(titleOf(game, hex), `Your ${waiting.placement === "buyout" ? "buyout" : waiting.placement} waits on a secret bid of ${count(waiting.bid, "coin")}. It is settled tonight.`, close, h("button", { onclick: () => withdraw(index) }, "Take it back and change it"));

  const coast = coastBonus(game, house, index);
  const coastNote = coast > 0 ? ` Coast pays ${coast} coins.` : "";
  /** The whole story of every order on this panel, kept behind one tap so the choices themselves stay short. */
  const notes: HTMLElement[] = [];
  const row = (name: string, brief: string, action: Action, { hide = false, points = 0, more = "" }: { readonly hide?: boolean; readonly points?: number; readonly more?: string } = {}): HTMLElement | undefined => {
    const verdict = check(game, 0, action);
    if (hide && !verdict.ok) return undefined;
    if (more) notes.push(h("p", {}, h("strong", {}, `${name}. `), more));
    // When this order leaves too little for the bid chosen above, say what will really be bid.
    const cut = "bid" in action && verdict.ok && (action.bid ?? 0) < bid ? `Paying for this leaves ${count(action.bid ?? 0, "coin")}, so that is all you can bid. ` : "";
    return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order(action) }, h("h3", {}, name, "bid" in action && verdict.ok && " (secret bid)", points > 0 && verdict.ok && h("b", { class: "worth", label: count(points, "point") }, `+${points}`)), h("small", {}, verdict.ok ? `${cut}${brief}` : verdict.reason), costChips(costIn(game, house, action), "bid" in action ? action.bid ?? 0 : 0));
  };
  const story = (): HTMLElement | false => notes.length > 0 && h("details", {}, h("summary", {}, "What these do"), ...notes);
  const wall = hex.owner === 0 && poursUntilFlood(game, index) > 0 ? row("Build a levee", "This hex never floods.", { type: "wall", hex: index }) : undefined;
  // The order is paid first, so only what is left after the cheapest one here can be bid.
  const most = bidRoom(game, index);
  const fairly = bidFor(game, index);
  const steps = ([["Low", 0.5], ["Fair", 1], ["Sure", 1.8]] as const).map(([name, part]) => ({ name, coins: Math.min(most, Math.max(1, Math.round(fairly * part))) })).filter(({ coins }, i, all) => coins > 0 && all.findIndex((other) => other.coins === coins) === i);
  const bidding = (text: string, more: string): HTMLElement => h("div", { class: "card" }, h("p", {}, text),
    h("div", { class: "bids" }, ...steps.map(({ name, coins }) => h("button", { pressed: bid === coins, onclick: () => setBid(coins) }, h("strong", {}, name), h("small", {}, `Bid ${coins}`)))),
    h("details", {}, h("summary", {}, "Set the exact number, and how bidding works"),h("div", { class: "bid" }, h("button", { label: "Bid less", disabled: bid <= 0, onclick: () => setBid(Math.max(0, bid - 1)) }, "−"), h("output", {}, `Bid ${bid}`), h("button", { label: "Bid more", disabled: bid >= most, onclick: () => setBid(bid + 1) }, "+"), h("button", { class: "five", label: "Bid 5 more", disabled: bid + 5 > most, onclick: () => setBid(bid + 5) }, "+5")), h("p", {}, more)));

  const queued = game.pending.pours.filter((pour) => pour.basin === hex.basin).length;
  const pourHere = hex.basin >= 0 && basinRoom(game, hex.basin) > 0 ? row(hex.owner > 0 && poursUntilFlood(game, index) === queued + 1 ? "Flood this hex" : `Pour water into ${game.basins[hex.basin]?.name}`, "1 coin a day. The low hexes flood tonight.", { type: "pour", basin: hex.basin }, { points: 1 }) : undefined;
  if (hex.terrain === "land" && hex.owner > 0) {
    const rival = game.houses[hex.owner];
    const buy = { type: "buyout", hex: index, bid } as const;
    const strike = row(raidWords(hex.piece).order, `${rival?.name} loses ${count(raidLoss(game, index), "point")} now.${hasBounty(game, house, hex.owner) ? ` ${RULES.bounty} points for you: they lead.` : ""}`, { type: "raid", hex: index });
    return sheet(titleOf(game, hex), facts.join(" ") || undefined, close,
      !hex.piece && h("div", { class: "list" }, bidding(`${RULES.buyout.coins} coins, plus a bid if you expect competition.`, `${rival?.name} gets the ${RULES.buyout.coins} coins and you take the hex tonight, unless they build on it first or another House bids more.`), row("Buy it out", "Yours tomorrow morning.", buy)),
      hex.piece && !hex.piece.grown && hex.piece.kind !== "city" && h("div", { class: "list" }, check(game, 0, { type: "buyout", hex: index }).ok ? bidding(`${RULES.takeover.coins} coins, plus a bid in case others want it.`, `The ${hex.piece.kind} stays and is yours tomorrow. ${rival?.name} gets half the price. They can stop it by letting a forest grow wild today.`) : undefined, row("Take it over", hex.piece.kind === "forest" ? `Gone from them. Yours tomorrow, when it can grow wild for ${RULES.growForest.points} more.` : "Its pay and its points come to you tomorrow.", buy, { points: hex.piece.kind === "forest" ? pointsIf(game, 0, index, "forest") : rival?.played.find(({ id }) => id === hex.piece?.project)?.points ?? 0 })),
      canBeRaided(hex) && raidLoss(game, index) > 0 && h("div", { class: "list" }, strike instanceof HTMLButtonElement && twice(strike, () => order({ type: "raid", hex: index }))),
      pourHere && h("div", { class: "list" }, pourHere),
      rival && h("div", { class: "who" }, portrait(rival.traitId), h("small", {}, `${rival.name} has ${scoreOf(game, rival).total} points.`)));
  }
  if (hex.terrain === "ocean") {
    if (hex.reef !== undefined) return sheet(titleOf(game, hex), `Scores ${reefPoints(game, hex.reef, index)}: 1, plus 1 beside a city of the same House and 1 beside another of its reefs.`, close, h("div", { class: "list" }, pourHere));
    const paid = house.resources.plants >= (costIn(game, house, { type: "reef", hex: index, pay: "plants" }).plants ?? 0) ? "plants" : "coins";
    return sheet(titleOf(game, hex), check(game, 0, { type: "reef", hex: index, pay: paid }).ok ? "Open sea. A reef can grow here." : "Open sea.", close, h("div", { class: "list" }, row("Grow a reef", placesIf(game, house, index, { reef: 0 }).length ? "Makes a Coral lagoon." : "Best beside your cities and reefs.", { type: "reef", hex: index, pay: paid }, { points: pointsIf(game, 0, index, "reef"), more: "Reefs score 1, plus 1 beside your city and 1 beside another of your reefs. Each one makes the next dearer." }), pourHere), story());
  }
  if (hex.terrain !== "land" || hex.owner > 0) return sheet(titleOf(game, hex), undefined, close, facts.length > 0 && h("p", {}, facts.join(" ")));
  if (hex.piece) {
    const clear = row("Clear the site", "Takes this building down, with all it pays.", { type: "clear", hex: index });
    const nextCost = (kind: "forest" | "city"): number => growCoins(game, house, kind, 1);
    const upgrade = hex.piece.grown ? undefined : hex.piece.kind === "building" ? row("Add a second storey", game.lastDay ? "One floor higher." : "Pays twice as much every day.", { type: "grow", hex: index }, { points: growthPoints(game, index), more: "It can no longer be taken over. Each one makes the next dearer." }) : hex.piece.kind === "forest" ? row("Let it grow wild", `A giant tree, flowers and birds. It can no longer burn down, only be burned back to a young forest. The next one costs ${nextCost("forest")}.`, { type: "grow", hex: index }, { points: growthPoints(game, index) }) : row("Raise an arcology", `${game.lastDay ? "Towers over the domes." : `Towers, and ${RULES.arcologyPays} more coins a day.`} The next one costs ${nextCost("city")}.`, { type: "grow", hex: index }, { points: growthPoints(game, index) });
    return sheet(titleOf(game, hex), facts.join(" ") || undefined, close, h("div", { class: "list" }, upgrade, wall, hex.piece.kind === "building" && clear instanceof HTMLButtonElement && twice(clear, () => order({ type: "clear", hex: index }))));
  }

  const far = hex.owner < 0 && !reachOf(game, 0).has(index);
  if (far && !(game.day >= RULES.colony.from && roomAt(game, 0, index, "city"))) return sheet(titleOf(game, hex), onRivalHome(game, 0, index) ? "You can't build here: it touches a rival's city or lander." : `Out of reach. Your lander reaches ${RULES.reach + perk(house, "reach")} hexes and each of your cities ${RULES.reach}.${game.day < RULES.colony.from ? ` From day ${RULES.colony.from} it can send a colony further out.` : ""}`, close, facts.length > 0 && h("p", {}, facts.join(" ")));
  const rivals = contenders(game, 0, index);
  const wanted = intentToday(game)?.hex === index ? intentToday(game) : undefined;
  const room = neighbours(game.grid, index).filter((n) => { const at = game.hexes[n]; return at?.terrain === "land" && !at.piece && at.basin < 0; }).length;
  const cities = neighbours(game.grid, index).filter((n) => game.hexes[n]?.piece?.kind === "city");
  const mine = cities.filter((n) => game.hexes[n]?.owner === 0).length;
  /** A bid never takes coins the order itself needs. */
  const sealedFor = (action: Action): Action => (rivals.length > 0 ? { ...action, bid: bidAfter(house, costIn(game, house, action), bid) } as Action : action);
  const pay = house.resources.plants >= (costIn(game, house, { type: "forest", hex: index, pay: "plants" }).plants ?? 0) ? "plants" : "coins";
  const short = Math.max(0, (costIn(game, house, { type: "forest", hex: index, pay: "plants" }).plants ?? 0) - house.resources.plants);
  // Land grabs are one decision, not a tap for every hex.
  const nearby = hex.owner < 0 && only === undefined && rivals.length === 0 ? neighbours(game.grid, index).filter((n) => check(game, 0, { type: "claim", hex: n }).ok && game.hexes[n]?.owner === -1 && contenders(game, 0, n).length === 0).sort((a, b) => Number(game.hexes[b]?.bonus !== undefined) - Number(game.hexes[a]?.bonus !== undefined) || gainIf(game, 0, b, "forest").total - gainIf(game, 0, a, "forest").total).slice(0, 2) : [];
  const claims: readonly Action[] = [index, ...nearby].map((n) => ({ type: "claim", hex: n }));
  const together = claims.reduce((sum, action) => sum + (costIn(game, house, action).coins ?? 0), 0);
  const claimMore = nearby.length > 0 && together <= house.resources.coins && check(game, 0, { type: "claim", hex: index }).ok && h("button", { class: "act", onclick: () => claims.forEach((action) => order(action)) }, h("h3", {}, `Claim it and ${nearby.length} beside it`), h("small", {}, nearby.some((n) => game.hexes[n]?.bonus !== undefined) ? "Takes the ones with something on them first." : "The best ground touching this hex."), costChips({ coins: together }));
  const each = Math.round((costIn(game, house, { type: "forest", hex: index, pay: "coins" }).coins ?? 0) / Math.max(1, short));
  const made = (piece: Piece): string => [...placesIf(game, house, index, { owner: 0, piece }).map(({ name }) => `Makes ${withArticle(name)}.`), ...greatIf(game, house, index, { owner: 0, piece }).map(({ name }) => `Closes the ring: a great ${name.toLowerCase()}, +${RULES.greatPlace}.`)].join(" ");
  const worth = (kind: "forest" | "city"): string => {
    const { breakthroughs } = gainIf(game, 0, index, kind);
    const places = placesIf(game, house, index, { owner: 0, piece: { kind } }).map(({ name, text }) => `${RULES.placePoints} of its points are for making ${withArticle(name)}: ${lowerFirst(text)}.`);
    return [...places, breakthroughs > 0 ? `${count(breakthroughs, "point")} from your breakthroughs.` : ""].filter(Boolean).join(" ");
  };
  const [grove, town] = [gainIf(game, 0, index, "forest").total, gainIf(game, 0, index, "city").total];
  const air = share(game, "oxygen") < 1 ? 1 : 0;
  const rows = far ? [row("Send a colony", made({ kind: "city" }) || "A new city, far from home.", sealedFor({ type: "city", hex: index }), { points: town, more: `Your lander flies a city out here, beyond your reach, for ${RULES.colony.coins} coins more. You can then build up to 2 hexes from it. ${worth("city")}${coastNote}` })] : [
    row("Plant a forest", made({ kind: "forest" }) || (short > 0 && pay === "coins" ? house.resources.plants > 0 ? `You have ${house.resources.plants} of the ${house.resources.plants + short} plants. Coins buy the other ${short}, at about ${each} each.` : `You have no plants, so coins buy all ${short}, at about ${each} each.` : "") || (cities.length > mine ? `Rival cities score ${cities.length - mine} from it too.` : game.lastDay ? "Too late for it to grow wild." : "Grows wild later, for more."), sealedFor({ type: "forest", hex: index, pay }), { points: grove + air, more: `${air ? "1 of its points is for oxygen, tonight. " : ""}1 for each city it touches, for whoever owns the city. ${worth("forest")}${game.lastDay ? "" : ` From tomorrow it can grow wild for ${RULES.growForest.points} more.`}${coastNote}` }),
    row("Found a city", made({ kind: "city" }) || `${RULES.cityPays} coins a day. Room for ${count(room, "forest")} around it.`, sealedFor({ type: "city", hex: index }), { points: town, more: `Every forest beside it scores 1 more, whoever plants it. You can build up to 2 hexes from it. ${worth("city")}${rivals.length > 0 ? " If a rival founds one beside it tonight with a bigger bid, yours can't go ahead and your coins come back." : ""}${coastNote}` }),
    hex.owner === 0 ? row("Hold it longer", `${RULES.claimNights} more nights.`, { type: "claim", hex: index }, { hide: true }) : row("Claim it", `Yours for ${RULES.claimNights} nights. Build on it by then.`, sealedFor({ type: "claim", hex: index })),
    claimMore,
    wall,
    pourHere
  ];
  const buildings = playable(game, house).map(projectOf).filter((project) => project.kind === "building" && (only === undefined || project.id === only)).map((project) => {
    const piece: Piece = { kind: "building", project: project.id, ...(isWonder(project.id) ? { grown: true } : {}) };
    const extra = breakthroughGain(game, house, index, { owner: 0, piece });
    return row(`Build ${project.name.toLowerCase()}`, [project.text, made(piece)].filter(Boolean).join(" "), sealedFor({ type: "play", project: project.id, hex: index }), { hide: only === undefined, points: pointsNow(game, house, project) + (project.warm ?? 0) + (project.green ?? 0) + placeGain(game, house, index, { owner: 0, piece }) + extra, more: extra > 0 ? `${count(extra, "point")} from ${isWonder(project.id) ? "what it touches" : "your breakthroughs"}.` : "" });
  });
  const purses = rivals.map((id) => `${game.houses[id]?.name.replace("House ", "")} has ${count(game.houses[id]?.resources.coins ?? 0, "coin")}`).join(", ");
  const odds = wanted ? bid > wanted.bid ? "enough to beat them" : `they mean to bid about ${wanted.bid}` : bid === 0 ? "0 rarely wins" : game.day < RULES.auctionsFrom ? "the biggest bid wins" : bid >= strongBid(game) ? "likely to win" : bid >= fairBid(game) ? "about even if a rival wants it" : "a long shot";
  return sheet(titleOf(game, hex), facts.join(" ") || undefined, close,
    rivals.length > 0 && bidding(`${wanted ? `${game.houses[wanted.house]?.name} wants this tonight: ${odds}.` : `${rivals.length > 2 ? `${rivals.length} rivals` : rivals.map((id) => game.houses[id]?.name.replace("House ", "")).join(" and ")} could want this too: ${odds}.`}`, `Orders here wait until tonight, and the biggest bid gets the hex. ${wanted ? "" : `${fairBid(game)} wins about half of the time, ${strongBid(game)} mostly.`}${game.wonBids.length ? ` Recent winners bid ${game.wonBids.slice(0, 4).join(", ")}.` : ""} ${purses}. If nobody else orders here, you get it. Losers get their coins back, and ties go to the House with fewer planet steps.`),
    h("div", { class: "list" }, ...(only !== undefined ? buildings : far ? rows : [...rows, ...buildings])), story());
};
