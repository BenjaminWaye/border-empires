// What a House's regiments cost in Coin (owner 2026-12-27: "regiments should upkeep gold, you need to get weaponry
// from off-planet"; "Yes, forts pay"). Every trained regiment costs REGIMENT_COIN_PER_DAY, at a town or AFC, on the
// march or on a flag, except those standing in a fort with room for them, so holding a border costs no Coin and an
// attacking army does. Out of Coin, with an income that doesn't cover the bill, its regiments stop attacking; they
// still defend, march and refill.
import type { RegimentState } from "./regiments.js";

export const REGIMENT_COIN_PER_DAY = 1;
const MINUTES_PER_DAY = 1440;

/** The row the Coin breakdown shows it under. */
export const REGIMENT_UPKEEP_LABEL = "Regiments";
export const REGIMENTS_UNPAID_TEXT = "Out of Coin: regiments defend but won't attack.";

/**
 * How many regiments the House pays for. `onFlags` counts those on its flags; `fortRoomAt` is how many a fort at a
 * home holds (0 without one). A regiment still training has no weapons yet and costs nothing.
 */
export const regimentsPaidFor = (regiments: readonly RegimentState[] | undefined, onFlags: number, fortRoomAt: (x: number, y: number) => number): number => {
  let paid = onFlags;
  const atHome = new Map<string, { x: number; y: number; count: number }>();
  for (const regiment of regiments ?? []) {
    if (regiment.status === "TRAINING") continue;
    if (regiment.status === "MARCHING") {
      paid += 1;
      continue;
    }
    const key = `${regiment.homeX},${regiment.homeY}`;
    const home = atHome.get(key) ?? { x: regiment.homeX, y: regiment.homeY, count: 0 };
    home.count += 1;
    atHome.set(key, home);
  }
  for (const { x, y, count } of atHome.values()) paid += Math.max(0, count - fortRoomAt(x, y));
  return paid;
};

export const regimentsCoinPerMinute = (paidFor: number): number => (paidFor * REGIMENT_COIN_PER_DAY) / MINUTES_PER_DAY;

/** True when the House can't pay: no whole Coin left, and all its Coin upkeep is above its income. */
export const regimentsUnpaid = (input: { coin: number; incomePerMinute: number; upkeepPerMinute: number; regimentCoinPerMinute: number }): boolean =>
  input.regimentCoinPerMinute > 0 && input.coin < 1 && input.upkeepPerMinute > input.incomePerMinute;
