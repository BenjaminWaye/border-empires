import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const REQUIREMENTS_BEFORE_PAY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.09",
  title: "See what an upgrade or Manifest needs before you pay",
  why: "A City upgraded to Great City turned Unruly for lack of luxury biota, and the Titanium Forge Module was picked with no hint that its Fort needs a Titanium slot.",
  changes: [
    "A town upgrade that would leave the town short of luxury biota says \"Will be Unruly\" and how many slots it would get, on the tile menu and the town screen",
    "A Manifest greys each building you lack the slots for and names the slot, e.g. \"Fort: Need a free TITANIUM slot\""
  ]
};
