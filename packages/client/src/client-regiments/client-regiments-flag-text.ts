// How your own flag reads in the tile panel with regiments on (owner 2026-12-25: "talk about regiments instead of
// manpower"; the status repeated the tile's coordinates as "Holding 100 manpower at (368, 163)" and ended in "Fills
// only from regiments."). The flag counts regiments, the status gives their strength.
import { REGIMENT_SIZE, type FlagRegiment } from "@border-empires/shared";

const strength = (regiment: FlagRegiment): string => {
  const size = Math.round(regiment.size);
  return size >= REGIMENT_SIZE ? `${REGIMENT_SIZE}` : `${size} (lost ${REGIMENT_SIZE - size})`;
};

/** "1 regiment", "3 regiments", "No regiments". */
export const regimentCountText = (regiments: readonly FlagRegiment[] | undefined): string => {
  const count = regiments?.length ?? 0;
  return count === 0 ? "No regiments" : `${count} regiment${count === 1 ? "" : "s"}`;
};

/** "Strength 100 · 64 (lost 36)"; "" with none. Names the first 8. */
export const regimentStrengthLine = (regiments: readonly FlagRegiment[] | undefined): string => {
  if (!regiments?.length) return "";
  const more = regiments.length > 8 ? ` · +${regiments.length - 8} more` : "";
  return `Strength ${regiments.slice(0, 8).map(strength).join(" · ")}${more}.`;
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
  return [regimentStrengthLine(regiments), said, note].filter(Boolean).join(" ");
};
