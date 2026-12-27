import { pieces } from "../rules/tally.js";
import { RULES } from "../rules/content.js";
import { check, reachOf, roomAt } from "../rules/engine.js";
import { scoreOf } from "../rules/score.js";
import { pledgeDay } from "../rules/visions.js";
import { atRisk } from "../rules/risk.js";
import type { Game, Score } from "../rules/types.js";
import { count } from "./dom.js";

const OWNED: Readonly<Record<string, string>> = { forest: "forest", building: "building" };
const freeLand = (game: Game): number => [...reachOf(game, 0)].filter((i) => { const hex = game.hexes[i]; return hex?.owner === -1 && hex.terrain === "land" && hex.basin < 0; }).length;

/** One piece of advice a morning, and only when it fits what the player is facing. */
export const coachFor = (game: Game): string | undefined => {
  const me = game.houses[0];
  if (!me) return undefined;
  const mine = game.hexes.filter((hex) => hex.owner === 0);
  const own = (kind: string): number => mine.filter((hex) => hex.piece?.kind === kind).length;
  const cities = own("city");
  const free = freeLand(game);
  if (game.lastDay) return undefined;
  const [risk] = atRisk({ ...game, phase: "day" });
  if (risk) return `${risk.rival.name} has half surrounded your ${OWNED[game.hexes[risk.hex]?.piece?.kind ?? ""] ?? "ground"} and can take it over tonight. It is marked on the map: upgrade it, or have a watch guard your land.`;
  if (game.day === pledgeDay(game) && !me.pledged) return `Tip: from today you can pledge a legacy, worth up to ${RULES.legacyMost[game.kind.short ? "short" : "full"]} points at the end. Tap Legacy at the top to see yours.`;
  if (game.day === 2) return "Tip: every step of warmth, water or oxygen you order is a point now and a coin every day after, so the early ones pay best. Tap Planet.";
  if (game.day === 3) return "Tip: a forest touching a city scores twice. Leave room around your cities and plant there.";
  const growable = [...game.hexes.keys()].some((hex) => check({ ...game, phase: "day" }, 0, { type: "grow", hex }).ok);
  if (growable && !mine.some((hex) => hex.piece?.grown)) return `Tip: some of your forests or cities can grow now. Tap one marked ▲: a wild forest scores ${RULES.growForest.points} more, an arcology ${RULES.growCity.points} more.`;
  if (free <= 2 && game.day > 3 && [...reachOf(game, 0)].some((hex) => roomAt(game, 0, hex, "reef")) && !game.hexes.some((hex) => hex.reef === 0)) return "Tip: land is running out, but the sea is open. Tap a sea hex in reach to grow a reef. Beside your city it scores 2.";
  if (free === 0 && game.day > 3) {
    const buys = [...reachOf(game, 0)].filter((hex) => check({ ...game, phase: "day" }, 0, { type: "buyout", hex }).ok).length;
    if (buys > 0) return `Tip: no free land left in reach, but you can buy out ${count(buys, "empty rival claim")}. Tap a flag with no building on it.`;
  }
  if (free <= 2 && game.day >= RULES.colony.from && [...game.hexes.keys()].some((hex) => !reachOf(game, 0).has(hex) && roomAt(game, 0, hex, "city"))) return `Tip: land in reach is running out, but your lander can send a colony anywhere. Tap Points until it says Cities to see where one fits. It costs ${RULES.colony.coins} coins more than a city nearby.`;
  if (free > 0 && free <= 5 && game.day >= 4 && game.day <= 6) return `Tip: only ${count(free, "free hex", "free hexes")} of dry land left in your reach. Claim what you want, then fill it.`;
  const ahead = [...game.houses.slice(1)].sort((a, b) => scoreOf(game, b).total - scoreOf(game, a).total)[0];
  if (ahead && game.day >= 4 && game.day <= 6 && ahead.rating - me.rating >= 5) return `Tip: ${ahead.name} has ordered ${count(ahead.rating - RULES.startRating, "planet step")}, you ${me.rating - RULES.startRating}. Each is a point and a coin a day, and there is only so much planet to change.`;
  if (cities === 0 && game.day >= 3 && game.day <= 6) return `Tip: you have no city. Each one reaches 2 hexes further, pays ${RULES.cityPays} coins a day and makes forests beside it score twice.`;
  const usual = game.houses.slice(1).reduce((sum, house) => sum + pieces(game, house, "city").length, 0) / (game.houses.length - 1);
  if (game.day >= 4 && game.day <= 7 && usual - cities >= 1) return `Tip: rivals have ${usual.toFixed(0)} cities on average, and you have ${cities}. Cities ringed with forests win most contests, so look for room for one more.`;
  if (own("building") === 0 && game.day <= 6) return "Tip: buildings pay every day, so they are worth most early. They come from Projects.";
  return undefined;
};

const ADVICE: readonly { readonly key: keyof Score; readonly text: (mine: number, theirs: number) => string }[] = [
  { key: "cities", text: (mine, theirs) => `Your cities scored ${mine}, the winner's ${theirs}. Next time, ring more cities with forests.` },
  { key: "projects", text: (mine, theirs) => `Your projects scored ${mine}, the winner's ${theirs}. Next time, save coins for scoring projects near the end.` },
  { key: "rating", text: (mine, theirs) => `You ordered ${mine - RULES.startRating} planet steps, the winner ${theirs - RULES.startRating}. Next time, order more warmth, water and forests early.` },
  { key: "forests", text: (mine, theirs) => `Your forests scored ${mine}, the winner's ${theirs}. Next time, plant more and let them grow wild.` },
  { key: "breakthroughs", text: (mine, theirs) => `Your breakthroughs scored ${mine}, the winner's ${theirs}. Next time, build to suit the ones you choose.` },
  { key: "legacy", text: (mine, theirs) => `Your legacy scored ${mine}, the winner's ${theirs}. Next time, watch the Legacy line at the top and build what it counts.` },
  { key: "milestones", text: () => "The winner took more milestones. Next time, race for one from day 3." },
];

/** Where the contest was lost, as something to try next time. */
export const lessonOf = (game: Game, winner: number): string | undefined => {
  const [me, them] = [game.houses[0], game.houses[winner]];
  if (!me || !them || winner === 0) return undefined;
  const [mine, theirs] = [scoreOf(game, me), scoreOf(game, them)];
  const [worst] = [...ADVICE].sort((a, b) => theirs[b.key] - mine[b.key] - (theirs[a.key] - mine[a.key]));
  return worst && theirs[worst.key] > mine[worst.key] ? worst.text(mine[worst.key], theirs[worst.key]) : undefined;
};
