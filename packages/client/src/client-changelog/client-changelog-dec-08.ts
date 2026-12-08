import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { GALAXY_BUTTON_ENTRY } from "./client-changelog-galaxy-button.js";
import { HOSTING_SUBSCRIPTION_ENTRY } from "./client-changelog-hosting-subscription.js";
import { DRONE_DOCKED_REFUND_ENTRY } from "./client-changelog-drone-docked-refund.js";

// Entries from 8 December on; client-changelog-dec-04.ts is at its line limit, so new days append here.
export const DEC_08_ONWARD_CHANGELOG: ClientChangelogEntry[] = [
  { ...GALAXY_BUTTON_ENTRY, createdAt: 1796721579922 },
  { ...HOSTING_SUBSCRIPTION_ENTRY, createdAt: 1796722533013 },
  { ...DRONE_DOCKED_REFUND_ENTRY, createdAt: 1796769307167 }
];
