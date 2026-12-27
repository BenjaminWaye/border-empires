// The words and icons that float over the map.
import { breakthroughGain } from "../rules/aiVisions.js";
import { RULES, traitOf } from "../rules/content.js";
import { check, nightsLeft, reachOf, roomAt } from "../rules/engine.js";
import { placesIf } from "../rules/places.js";
import { gainIf, growthPoints } from "../rules/score.js";
import type { Game, Hex } from "../rules/types.js";
import type { Marker } from "../view/markers.js";

export type Marks = {
  readonly game: Game; /** The map as drawn, which can lag behind the game at night. */ readonly shown: readonly Hex[]; readonly day: boolean;
  readonly spot: { readonly hexes: readonly number[]; readonly label: string } | undefined;
  readonly scouting: "forest" | "city" | "reef" | undefined; readonly placing: string | undefined; readonly allowed: () => ReadonlySet<number>;
  readonly landsAt: ReadonlyMap<number, number>; /** Places whose names are shown. */ readonly names: readonly { readonly hex: number; readonly name: string }[];
};

export const marksFor = ({ game, shown, day, spot, scouting, placing, allowed, landsAt, names }: Marks): Marker[] => {
  const called: Marker[] = names.map(({ hex, name }) => ({ hex, label: name, color: "#ffe9b8", lift: 2.1 }));
  if (day && spot) return [...spot.hexes.map((hex): Marker => ({ hex, label: spot.label, color: "#ffe07a", lift: 0.6 })), ...called];
  const list: Marker[] = [];
  if (day && scouting) {
    for (const hex of new Set([...reachOf(game, 0), ...game.hexes.keys()])) {
      if (!roomAt(game, 0, hex, scouting)) continue;
      const { total: points, awards } = gainIf(game, 0, hex, scouting);
      list.push({ hex, label: `+${points - awards}${awards > 0 ? ` ★${awards}` : ""}`, color: points > 2 ? "#ffe07a" : points > 1 ? "#c9f59a" : "#cdbdb4", lift: 0.5 });
      const gift = shown[hex]?.bonus;
      if (gift && (shown[hex]?.owner ?? -1) < 0) list.push({ hex, icon: gift.kind, lift: 1.25 });
    }
    return list;
  }
  const builder = game.houses[0];
  if (day && placing && builder) for (const hex of allowed()) { const change = { owner: 0, piece: { kind: "building", project: placing } } as const; const extra = breakthroughGain(game, builder, hex, change) + placesIf(game, builder, hex, change).length * RULES.placePoints; if (extra > 0) list.push({ hex, label: `+${extra}`, color: "#ffe07a", lift: 0.5 }); }
  if (day && !placing) shown.forEach((hex, i) => { if (hex.owner === 0 && check(game, 0, { type: "grow", hex: i }).ok) list.push({ hex: i, label: `▲ ${growthPoints(game, i)}`, color: "#a8e05f", lift: 0.9 }); });
  if (day) shown.forEach((hex, i) => { if (hex.owner === 0 && nightsLeft(game, i) === 1) list.push({ hex: i, label: "Ends", color: "#ffb3a0", lift: 0.9 }); });
  shown.forEach((hex, i) => { if (hex.bonus && hex.terrain === "land" && hex.owner < 0) list.push({ hex: i, icon: hex.bonus.kind }); });
  for (const basin of game.basins) { const at = basin.hexes[0]; if (at !== undefined) list.push({ hex: at, label: basin.name, color: "#bfeeff", lift: 1 }); }
  for (const house of game.houses) if (house.afc >= 0 && house.id > 0 && performance.now() >= (landsAt.get(house.id) ?? 0)) list.push({ hex: house.afc, label: house.name.replace("House ", ""), color: traitOf(house.traitId).color, lift: 2 });
  for (const order of game.pending.sealed) if (order.house === 0) list.push({ hex: order.hex, label: order.placement === "buyout" ? `Buying, ${order.bid}` : `Sealed, ${order.bid}`, color: "#ffffff", lift: 0.8 });
  return [...list, ...called];
};
