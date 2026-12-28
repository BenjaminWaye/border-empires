// Town administration (owner rule 2026-12-28, after Civilization's city upkeep): the Mothership's AI runs a House's
// first few towns; past those the House contracts administration offworld, and every further town raises what ALL of
// them cost. Coin income therefore grows more slowly than the town count, without a hard cap.
// Lore: docs/lore/galactic-lore.md §11 "Coin and local production".

/** Towns a House runs without paying for their administration. */
export const TOWN_ADMINISTRATION_FREE_TOWNS = 5;
/** Coin a day each town costs, per town the House holds past the free ones. */
export const TOWN_ADMINISTRATION_COIN_PER_DAY_STEP = 0.2;
/** The most one town ever costs, so a plain town (10 Coin a day) still earns something in the largest empire. */
export const TOWN_ADMINISTRATION_MAX_COIN_PER_TOWN_PER_DAY = 8;
/** The Coin upkeep row's label, on every surface that itemises income. */
export const TOWN_ADMINISTRATION_LABEL = "Town administration";

/** Coin a day each of a House's `townCount` garrisoned towns costs. */
export const townAdministrationCoinPerTownPerDay = (townCount: number): number =>
  Math.min(
    TOWN_ADMINISTRATION_MAX_COIN_PER_TOWN_PER_DAY,
    TOWN_ADMINISTRATION_COIN_PER_DAY_STEP * Math.max(0, townCount - TOWN_ADMINISTRATION_FREE_TOWNS)
  );

/** Coin a minute a House pays for all of its `townCount` garrisoned towns. */
export const townAdministrationCoinPerMinute = (townCount: number): number =>
  (townCount * townAdministrationCoinPerTownPerDay(townCount)) / (24 * 60);
