// Which tile the attack sheet about to open is for. The battle screen opens over that sheet; it used to learn the tile
// from the tile panel's Launch Attack button alone, so a second tap on the tile, Attack Connected Region, or a sheet
// asked for after a confirm left the bare sheet on the map with no reasons for its odds (owner 2027-01-01).

/** The sheet opens in the same moment; anything older was an attack that went out without one. */
const SHEET_TARGET_TTL_MS = 1_000;

let noted: { tileKey: string; at: number } | undefined;

export const noteAttackSheetTarget = (tileKey: string, nowMs = Date.now()): void => {
  noted = { tileKey, at: nowMs };
};

/** The tile of the attack sheet that just opened, once; undefined for any other sheet. */
export const takeAttackSheetTarget = (nowMs = Date.now()): string | undefined => {
  const target = noted;
  noted = undefined;
  return target && nowMs - target.at <= SHEET_TARGET_TTL_MS ? target.tileKey : undefined;
};
