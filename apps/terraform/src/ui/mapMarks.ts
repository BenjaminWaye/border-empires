// The words and icons that float over the map.
import { breakthroughGain } from "../rules/aiVisions.js";
import { isWonder, projectOf, traitOf } from "../rules/content.js";
import { distance } from "../rules/hex.js";
import { onRivalHome } from "../rules/reach.js";
import { check, contenders, nightsLeft, reachOf, roomAt, share } from "../rules/engine.js";
import { openPlots } from "../rules/plots.js";
import { atRisk } from "../rules/risk.js";
import { intentToday } from "../rules/intents.js";
import { greatIf, placeGain, placesIf } from "../rules/places.js";
import { gainIf, growthPoints, pointsNow } from "../rules/score.js";
import type { Game, Hex, House } from "../rules/types.js";
import type { Marker } from "../view/markers.js";

export type Marks = { /** Where each numbered idea goes. */ readonly ideas?: readonly { readonly hex: number; readonly label: string }[];
  readonly game: Game; /** The map as drawn, which can lag behind the game at night. */ readonly shown: readonly Hex[]; readonly day: boolean;
  readonly spot: { readonly hexes: readonly number[]; readonly label: string } | undefined;
  readonly scouting: "forest" | "city" | "reef" | undefined; readonly placing: string | undefined; readonly allowed: () => ReadonlySet<number>;
  readonly landsAt: ReadonlyMap<number, number>; /** Places whose names are shown. */ readonly names: readonly { readonly hex: number; readonly name: string }[];
};

/** One piece away from a place: said on the map, where it can be made, and never more than two at a time. */
const ghosts = (game: Game): Marker[] => {
  const me = game.houses[0];
  if (!me) return [];
  const found = new Map<string, Marker>();
  for (const hex of reachOf(game, 0)) for (const kind of ["forest", "city"] as const) {
    if (found.size >= 2) return [...found.values()];
    if (!roomAt(game, 0, hex, kind)) continue;
    for (const place of greatIf(game, me, hex, { owner: 0, piece: { kind } })) if (!found.has(place.id)) found.set(place.id, { hex, label: `Great ${place.name.toLowerCase()}?`, color: "#ffe07a", lift: 0.2 });
    for (const place of placesIf(game, me, hex, { owner: 0, piece: { kind } })) if (place.hint === undefined && !found.has(place.id)) found.set(place.id, { hex, label: `${place.name}?`, color: "#ffe9b8", lift: 0.2 });
  }
  return [...found.values()].slice(0, 2);
};

/** Where a city or reef would score most, when none fits near home and it would have to be looked for. */
export const bestSpot = (game: Game, kind: "forest" | "city" | "reef"): number | undefined =>
  [...reachOf(game, 0)].some((hex) => roomAt(game, 0, hex, kind)) ? undefined : [...game.hexes.keys()].filter((hex) => roomAt(game, 0, hex, kind)).map((hex) => ({ hex, points: gainIf(game, 0, hex, kind).total })).sort((a, b) => b.points - a.points)[0]?.hex;

/** What can be upgraded today, and what it pays. */
const growths = (game: Game, shown: readonly Hex[]): Marker[] => shown.flatMap((hex, i) => (hex.owner === 0 && check(game, 0, { type: "grow", hex: i }).ok ? [{ hex: i, label: `▲ ${growthPoints(game, i)}`, color: "#a8e05f", lift: 0.9 }] : []));

/** One label to a hex: two floating over the same ground hide each other, so they share a line. */
export const oneEach = (marks: readonly Marker[]): Marker[] => {
  const out: Marker[] = [];
  for (const mark of marks) {
    const at = "label" in mark ? out.findIndex((other) => other.hex === mark.hex && "label" in other) : -1;
    const held = out[at];
    if (!held || !("label" in held) || !("label" in mark)) out.push(mark);
    else out[at] = { ...held, label: `${held.label}, ${mark.label}`, lift: Math.max(held.lift, mark.lift) };
  }
  return out;
};

/** What a building would score on each hex it may stand on, best first. */
export const sitesFor = (game: Game, house: House, project: string, allowed: ReadonlySet<number>): readonly { readonly hex: number; readonly points: number }[] => [...allowed].map((hex) => {
  const change = { owner: house.id, piece: { kind: "building", project, ...(isWonder(project) ? { grown: true } : {}) } } as const;
  return { hex, points: breakthroughGain(game, house, hex, change) + placeGain(game, house, hex, change) + pointsNow(game, house, projectOf(project)) };
}).sort((a, b) => b.points - a.points);

export const marksFor = ({ game, shown, day, spot, ideas = [], scouting, placing, allowed, landsAt, names }: Marks): Marker[] => {
  // Names close together would cover each other and the town they belong to, so each keeps its distance.
  const apart = names.reduce<{ readonly hex: number; readonly name: string }[]>((kept, place) => (kept.length < 3 && kept.every(({ hex }) => distance(game.grid, hex, place.hex) >= 3) ? [...kept, place] : kept), []);
  const called: Marker[] = apart.map(({ hex, name }) => ({ hex, label: name, color: "#ffe9b8", lift: 2.1 }));
  if (day && spot) return [...spot.hexes.map((hex): Marker => ({ hex, label: spot.label, color: "#ffe07a", lift: 0.6 })), ...called];
  // With the ideas open, the map shows where each one goes and nothing else.
  if (ideas.length) return [...ideas.map(({ hex, label }): Marker => ({ hex, label, color: "#ffe07a", lift: 0.6 })), ...called];
  const list: Marker[] = [];
  if (day && scouting && !placing) {
    for (const hex of new Set([...reachOf(game, 0), ...game.hexes.keys()])) {
      if (!roomAt(game, 0, hex, scouting)) continue;
      // The step of oxygen a forest brings counts here as it does on the hex's own panel.
      const points = gainIf(game, 0, hex, scouting).total + (scouting === "forest" && share(game, "oxygen") < 1 ? 1 : 0);
      list.push({ hex, label: `+${points}`, color: points > 2 ? "#ffe07a" : points > 1 ? "#c9f59a" : "#cdbdb4", lift: 0.5 });
      const gift = shown[hex]?.bonus;
      if (gift && (shown[hex]?.owner ?? -1) < 0) list.push({ hex, icon: gift.kind, lift: 1.25 });
    }
    list.push(...growths(game, shown));
    shown.forEach((hex, i) => { if (hex.piece && hex.owner > 0 && check(game, 0, { type: "buyout", hex: i }).ok) list.push({ hex: i, label: "Take over", color: "#ffd65c", lift: 1.1 }); });
    return list;
  }
  const builder = game.houses[0];
  if (day && placing && builder) for (const { hex, points } of sitesFor(game, builder, placing, allowed())) if (points > 0) list.push({ hex, label: contenders(game, 0, hex).length ? `+${points}, bid` : `+${points}`, color: "#ffe07a", lift: 0.5 });
  if (day && !placing) list.push(...growths(game, shown));
  const plot = day ? openPlots(game).find(({ hex }) => hex !== undefined) : undefined;
  if (plot?.hex !== undefined && shown[plot.hex]?.owner === 0) list.push({ hex: plot.hex, label: "Their target", color: "#ff9a7a", lift: 1.7 });
  // One warning is enough to look closer; more of them would paper over the garden they are about.
  if (day && !placing) for (const { hex } of atRisk(game).filter((risk) => risk.hex !== plot?.hex).slice(0, 1)) list.push({ hex, label: "At risk", color: "#ff9a7a", lift: 1.5 });
  const plan = day ? intentToday(game) : undefined;
  if (plan && shown[plan.hex]?.owner === -1 && !game.pending.sealed.some(({ house, hex }) => house === 0 && hex === plan.hex)) list.push({ hex: plan.hex, label: `${game.houses[plan.house]?.name.replace("House ", "")} wants this`, color: traitOf(game.houses[plan.house]?.traitId ?? "verdant").color, lift: 1.4 });
  if (day && !placing) list.push(...ghosts(game));
  if (day && !placing) shown.forEach((hex, i) => { if (hex.owner === 0 && nightsLeft(game, i) === 1) list.push({ hex: i, label: "Ends", color: "#ffb3a0", lift: 0.9 }); });
  shown.forEach((hex, i) => { if (hex.bonus && hex.terrain === "land" && hex.owner < 0 && !(day && onRivalHome(game, 0, i))) list.push({ hex: i, icon: hex.bonus.kind }); });
  for (const basin of game.basins) { const at = basin.hexes[0]; if (at !== undefined) list.push({ hex: at, label: basin.name, color: "#bfeeff", lift: 1 }); }
  for (const house of game.houses) if (house.afc >= 0 && house.id > 0 && performance.now() >= (landsAt.get(house.id) ?? 0)) list.push({ hex: house.afc, label: house.name.replace("House ", ""), color: traitOf(house.traitId).color, lift: 2 });
  for (const order of game.pending.sealed) if (order.house === 0) list.push({ hex: order.hex, label: order.placement === "buyout" ? `Buying, ${order.bid}` : `Your bid, ${order.bid}`, color: "#ffffff", lift: 0.8 });
  return oneEach([...list, ...called]);
};
