import { projectOf, RULES } from "../rules/content.js";
import { check, coastBonus, costOf, rivalsReaching } from "../rules/engine.js";
import { neighbours } from "../rules/hex.js";
import type { Action, Game, Hex } from "../rules/types.js";
import { siteScore } from "../rules/worldgen.js";
import { costChips, count, h, sheet } from "./dom.js";

const BONUS_NAMES = { plants: "plants", heat: "heat", coins: "coins", project: "free project" } as const;

const titleOf = (game: Game, hex: Hex): string => {
  if (hex.terrain === "ocean") return `Ocean, ${game.basins[hex.basin]?.name ?? ""}`;
  if (hex.terrain === "ice") return "Polar ice";
  const whose = hex.owner < 0 ? "Open" : hex.owner === 0 ? "Your" : `${game.houses[hex.owner]?.name}'s`;
  if (!hex.piece) return `${whose} ${hex.basin >= 0 ? "basin floor" : "ground"}`;
  const what = hex.piece.kind === "afc" ? "AFC" : hex.piece.kind === "building" ? projectOf(hex.piece.project ?? "").name.toLowerCase() : hex.piece.kind;
  return `${whose} ${what}`;
};

/** Pours until this hex is under water, or 0 if it can't flood. */
export const poursUntilFlood = (game: Game, index: number): number => {
  const hex = game.hexes[index];
  const basin = game.basins[hex?.basin ?? -1];
  if (!basin || hex?.terrain !== "land") return 0;
  return Math.floor((basin.hexes.indexOf(index) - basin.filled) / RULES.hexesPerPour) + 1;
};

const factsOf = (game: Game, index: number): string[] => {
  const hex = game.hexes[index];
  if (!hex) return [];
  const facts: string[] = [];
  const pours = poursUntilFlood(game, index);
  if (pours > 0) facts.push(`${game.basins[hex.basin]?.name} floods this hex in ${count(pours, "pour")}.`);
  if (hex.terrain === "ice") facts.push(`Melts when temperature reaches ${Math.round((RULES.meltAt[0]) * 100)}% to ${Math.round(RULES.meltAt[1] * 100)}%.`);
  if (hex.bonus) facts.push(`First builder gains ${hex.bonus.kind === "project" ? "a" : hex.bonus.amount} ${BONUS_NAMES[hex.bonus.kind]}.`);
  if (hex.piece?.kind === "city") facts.push(`Scores ${neighbours(game.grid, index).filter((n) => game.hexes[n]?.piece?.kind === "forest").length} of 6 from the forests around it.`);
  if (hex.piece?.kind === "building") facts.push(projectOf(hex.piece.project ?? "").text);
  return facts;
};

export const landingSheet = (game: Game, index: number, landable: boolean, land: () => void, close: () => void): HTMLElement => {
  const dry = neighbours(game.grid, index).filter((n) => game.hexes[n]?.terrain === "land" && (game.hexes[n]?.basin ?? 0) < 0).length;
  const score = siteScore(game, index);
  const word = score > 14 ? "Excellent" : score > 11.5 ? "Good" : score > 9 ? "Fair" : "Poor";
  const hex = game.hexes[index];
  const why = hex?.terrain === "ice" ? "The ice won't hold an AFC." : "The AFC needs ground that never floods.";
  return sheet(landable ? `${word} landing site` : "Can't land here", landable ? `${dry} of 6 neighbouring hexes stay dry.` : why, close,
    landable && h("button", { class: "main", onclick: land }, "Land the AFC here"));
};

export type HexSheetDeps = { readonly game: Game; readonly hex: number; readonly bid: number; readonly setBid: (bid: number) => void; readonly order: (action: Action) => void; readonly close: () => void; readonly only: string | undefined };

export const hexSheet = ({ game, hex: index, bid, setBid, order, close, only }: HexSheetDeps): HTMLElement => {
  const hex = game.hexes[index];
  const house = game.houses[0];
  if (!hex || !house) return h("div", {});
  const facts = factsOf(game, index);
  const waiting = game.pending.sealed.find((entry) => entry.house === 0 && entry.hex === index);
  const free = hex.terrain === "land" && !hex.piece && (hex.owner < 0 || hex.owner === 0);
  if (!free || waiting) {
    if (waiting) facts.push(`Your order for this hex is sealed with a bid of ${count(waiting.bid, "coin")}. It is settled tonight.`);
    return sheet(titleOf(game, hex), undefined, close, facts.length > 0 && h("p", {}, facts.join(" ")));
  }
  const rivals = rivalsReaching(game, 0, index);
  const forests = neighbours(game.grid, index).filter((n) => game.hexes[n]?.piece?.kind === "forest").length;
  const room = neighbours(game.grid, index).filter((n) => { const at = game.hexes[n]; return at?.terrain === "land" && !at.piece && at.basin < 0; }).length;
  const myCities = neighbours(game.grid, index).filter((n) => game.hexes[n]?.piece?.kind === "city" && game.hexes[n]?.owner === 0).length;
  const theirCities = neighbours(game.grid, index).filter((n) => game.hexes[n]?.piece?.kind === "city" && game.hexes[n]?.owner !== 0).length;
  const coast = coastBonus(game, house, index);
  const coastNote = coast > 0 ? ` Coast pays ${coast} coins.` : "";
  const row = (name: string, effect: string, action: Action): HTMLElement => {
    const verdict = check(game, 0, action);
    return h("button", { class: "act", disabled: !verdict.ok, onclick: () => order(action) }, h("h3", {}, name), h("small", {}, verdict.ok ? effect : verdict.reason), costChips(costOf(house, action), "bid" in action ? action.bid ?? 0 : 0));
  };
  const sealed = rivals.length > 0 ? { bid } : {};
  const pay = house.resources.plants >= (costOf(house, { type: "forest", hex: index, pay: "plants" }).plants ?? 0) ? "plants" : "coins";
  const cityPoints = `+${myCities} for your ${myCities === 1 ? "city" : "cities"}`;
  const rows = [
    row("Plant a forest", `1 point${myCities ? `, ${cityPoints}` : ""}. Oxygen up 1.${theirCities ? " A rival city gains too." : ""}${coastNote}`, { type: "forest", hex: index, pay, ...sealed }),
    row("Found a city", `Reach 2 hexes. ${count(forests, "forest")} beside it, room for ${room} more.${coastNote}`, { type: "city", hex: index, ...sealed }),
    ...(hex.owner === 0 ? [] : [row("Claim it", "Holds the hex. Every 2 empty hexes pay 1 coin a day.", { type: "claim", hex: index, ...sealed })])
  ];
  const buildings = house.hand.map(projectOf).filter((project) => project.kind === "building" && (only === undefined || project.id === only)).map((project) => row(`Build ${project.name.toLowerCase()}`, `${project.text}${coastNote}`, { type: "play", project: project.id, hex: index, ...sealed }));
  const names = rivals.map((id) => game.houses[id]?.name).join(" and ");
  return sheet(titleOf(game, hex), facts.join(" ") || undefined, close,
    rivals.length > 0 && h("div", { class: "card" }, h("p", {}, `${names} can build here too. The highest bid wins tonight, and losers get their coins back.`),
      h("div", { class: "bid" }, h("span", {}, "Your bid"), h("button", { label: "Bid less", disabled: bid <= 0, onclick: () => setBid(Math.max(0, bid - 1)) }, "−"), h("output", {}, count(bid, "coin")), h("button", { label: "Bid more", disabled: bid >= house.resources.coins, onclick: () => setBid(bid + 1) }, "+"))),
    h("div", { class: "list" }, ...(only === undefined ? [...rows, ...buildings] : buildings)));
};
