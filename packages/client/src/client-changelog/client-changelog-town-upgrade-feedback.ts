import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TOWN_UPGRADE_FEEDBACK_ENTRY: ClientChangelogEntry = {
  createdAt: 1797715045639,
  introducedIn: "2026.12.19",
  title: "Town upgrades ask first and say when they land",
  why: "Upgrading a town took the coin with one tap, gave no sign it worked, and the price ignored the Census Hall discount.",
  changes: [
    "Upgrade asks first: the coin, the FOOD slot, and Unruly if the new tier lacks sedative biota (Town to City too)",
    "The price shown includes the Census Hall discount",
    "The town screen and map say when the upgrade lands, the Chronicle logs it, and your coin updates at once",
    "Upgrade buttons say Monumental City, not Metropolis",
    "On phones, a blocked upgrade still shows its cost"
  ]
};
