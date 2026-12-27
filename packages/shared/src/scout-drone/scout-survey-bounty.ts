// The Court's survey bounty (docs/lore/galactic-lore.md "Charting the land"): coin for what a scout drone
// charts first. Playtest Run 7b: a player with 12,000 manpower and no way to turn play into research, and an
// explorer whose finds paid nothing. Kept small beside an early House's ~20-30 coin a day.

/** Coin for a town on ground the House had not explored before this flight. */
export const SCOUT_SURVEY_TOWN_COIN = 2;
/** Coin for a rival House this House's drones had never charted, once per House per Sector Contest. */
export const SCOUT_SURVEY_HOUSE_COIN = 10;
/** Most Houses kept in a player's charted list; a contest has about 100. Past it a new House pays nothing. */
export const SCOUT_SURVEY_MAX_HOUSES = 500;

/** What a landed flight was paid: on the landing report, shown as "+12 Coin". */
export type ScoutSurveyBounty = { coin: number; towns: number; houses: number };
