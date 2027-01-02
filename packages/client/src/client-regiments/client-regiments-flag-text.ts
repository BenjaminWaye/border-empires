// How your own flag reads in the tile panel with regiments on (owner 2026-12-25: "talk about regiments instead of
// manpower"; the status repeated the tile's coordinates as "Holding 100 manpower at (368, 163)" and ended in "Fills
// only from regiments."). The flag counts regiments; their strength is drawn (client-regiments-roster.ts).
import { REGIMENT_SIZE, type FlagRegiment, type MusterState } from "@border-empires/shared";

/** Manpower the pool must hold before a worn regiment heals: the server's refill step (sim regiment-refill.ts). */
const HEAL_STEP = 10;

/** "1 regiment", "3 regiments", "No regiments". */
export const regimentCountText = (regiments: readonly FlagRegiment[] | undefined): string => {
  const count = regiments?.length ?? 0;
  return count === 0 ? "No regiments" : `${count} regiment${count === 1 ? "" : "s"}`;
};

/**
 * "2 regiments healing: 48 MP from your pool." for your flag inside your reach (`inReach`: the server's, undefined until it came),
 * "Out of supply…" outside it, "" when none is hurt or it is fighting. Six-player playtest 2026-12-30: Mark's pool fell from 50 to 7 and Jay's by 75 with nothing on
 * screen to say their hurt regiments were drawing on it.
 */
export const healingNote = (muster: Pick<MusterState, "regiments" | "inFlight">, inReach: boolean | undefined, manpower: number | undefined): string => {
  const worn = (muster.regiments ?? []).filter((regiment) => regiment.size < REGIMENT_SIZE);
  const hurt = worn.length;
  if (hurt === 0 || muster.inFlight) return "";
  const who = hurt === 1 ? "1 regiment" : `${hurt} regiments`;
  if (inReach === undefined) return "";
  if (!inReach) return `Out of supply: ${who} can't heal here. Send ${hurt === 1 ? "it" : "them"} home to heal.`;
  return manpower !== undefined && manpower < HEAL_STEP ? `${who} waiting for manpower to heal.` : `${who} healing: ${Math.ceil(worn.reduce((sum, regiment) => sum + REGIMENT_SIZE - regiment.size, 0))} MP from your pool.`;
};

/**
 * The flag's status with regiments on: the plain "Holding N manpower at (x, y)." goes (the panel's title already
 * names the tile), and any other "N manpower" says how many regiments it is.
 */
export const regimentFlagStatus = (status: string, regiments: readonly FlagRegiment[] | undefined, note: string): string => {
  const count = regimentCountText(regiments).toLowerCase();
  const said = status
    .replace(/^Holding \d+ (?:manpower|regiments?) at \(-?\d+, -?\d+\)\.\s*/, "")
    .replace(/\b\d+ manpower\b/g, count === "no regiments" ? "no regiments" : count);
  return [said, note].filter(Boolean).join(" ");
};
