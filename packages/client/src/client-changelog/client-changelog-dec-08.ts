import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { GALAXY_BUTTON_ENTRY } from "./client-changelog-galaxy-button.js";
import { HOSTING_SUBSCRIPTION_ENTRY } from "./client-changelog-hosting-subscription.js";
import { PLOT_REMOVE_ENTRY } from "./client-changelog-plot-remove.js";

// Entries from 8 December on; client-changelog-dec-04.ts is at its line limit, so new days append here.
export const DEC_08_ONWARD_CHANGELOG: ClientChangelogEntry[] = [
  { ...GALAXY_BUTTON_ENTRY, createdAt: 1796721579922 },
  { ...HOSTING_SUBSCRIPTION_ENTRY, createdAt: 1796722533013 },
  { ...PLOT_REMOVE_ENTRY, createdAt: 1796768904544 }
];
