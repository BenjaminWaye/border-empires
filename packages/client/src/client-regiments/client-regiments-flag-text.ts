// How your own flag reads in the tile panel with regiments on (owner 2026-12-25: "talk about regiments instead of
// manpower"; the status repeated the tile's coordinates as "Holding 100 manpower at (368, 163)" and ended in "Fills
// only from regiments."). The flag counts regiments; their strength is drawn (client-regiments-roster.ts).
import type { FlagRegiment } from "@border-empires/shared";

/** "1 regiment", "3 regiments", "No regiments". */
export const regimentCountText = (regiments: readonly FlagRegiment[] | undefined): string => {
  const count = regiments?.length ?? 0;
  return count === 0 ? "No regiments" : `${count} regiment${count === 1 ? "" : "s"}`;
};

/**
 * The flag's status with regiments on: the plain "Holding N manpower at (x, y)." goes (the panel's title already
 * names the tile), and any other "N manpower" says how many regiments it is.
 */
export const regimentFlagStatus = (status: string, regiments: readonly FlagRegiment[] | undefined, note: string): string => {
  const count = regimentCountText(regiments).toLowerCase();
  const said = status
    .replace(/^Holding \d+ manpower at \(-?\d+, -?\d+\)\.\s*/, "")
    .replace(/\b\d+ manpower\b/g, count === "no regiments" ? "no regiments" : count);
  return [said, note].filter(Boolean).join(" ");
};
