import { neighbours, type Grid } from "../rules/hex.js";
import type { Hex } from "../rules/types.js";
import { centreOf, mapWidth, wrapDelta } from "./layout.js";
import type { Standing } from "./pieces.js";

const STONES = 6;
const isBuilt = (hex: Hex | undefined): boolean => hex?.piece !== undefined && hex.piece.kind !== "forest";
/** A wood this thick around a forest opens a clearing in the middle. */
export const THICK = 5;
export const inThickWood = (hexes: readonly Hex[], grid: Grid, hex: number): boolean => hexes[hex]?.piece?.kind === "forest" && neighbours(grid, hex).filter((n) => hexes[n]?.piece?.kind === "forest").length >= THICK;

/** What neighbours add to each other: lamplit paths between a House's buildings, a harbour where its city meets the sea, a pond deep in a wood. */
export const joinsOf = (hexes: readonly Hex[], grid: Grid, colors: readonly string[], bornAt: ReadonlyMap<number, number>): Standing[] => hexes.flatMap((hex, i): Standing[] => {
  if (hex.owner < 0 || !hex.piece) return [];
  const color = colors[hex.owner] ?? "#ffffff";
  const from = centreOf(grid, i);
  const born = (other = i): number => Math.max(bornAt.get(i) ?? -1e6, bornAt.get(other) ?? -1e6);
  const towards = (n: number): readonly [number, number] => { const to = centreOf(grid, n); return [wrapDelta(to.x - from.x, mapWidth(grid)), to.z - from.z]; };
  if (hex.piece.kind === "forest") return inThickWood(hexes, grid, i) ? [{ hex: i, what: "glade", color, bornAt: born(), turn: i }] : [];
  const around = neighbours(grid, i);
  const paths = around.filter((n) => n > i && hexes[n]?.owner === hex.owner && isBuilt(hexes[n])).flatMap((n) => {
    const [dx, dz] = towards(n);
    // The path runs from edge to edge of the two footprints, not through them.
    return Array.from({ length: STONES }, (_, step): Standing => { const t = 0.37 + (0.26 * step) / (STONES - 1); return { hex: t < 0.5 ? i : n, what: "path", color, bornAt: born(n), turn: Math.atan2(-dz, dx) + (step % 2 ? Math.PI : 0), shift: t < 0.5 ? [dx * t, dz * t] : [dx * (t - 1), dz * (t - 1)] }; });
  });
  const sea = hex.piece.kind === "city" ? around.find((n) => hexes[n]?.terrain === "ocean") : undefined;
  if (sea === undefined) return paths;
  const [dx, dz] = towards(sea);
  return [...paths, { hex: i, what: "pier", color, bornAt: born(sea), turn: Math.atan2(-dz, dx) }];
});
