import type { ClientChangelogEntry } from "./client-changelog-data.js";
import { NOV_29_CHANGELOG } from "./client-changelog-nov-29.js";

// Entries from 29 November on; client-changelog-data.ts is at its line limit, so new days append here.
export const NOV_29_ONWARD_CHANGELOG: ClientChangelogEntry[] = [
  ...NOV_29_CHANGELOG,
  {
    introducedIn: "2026.12.04",
    createdAt: 1796368832463,
    title: "Switch account before you land",
    why: "The Sector Contest landing card covers the whole screen, so Settings > Log Out was out of reach until you landed.",
    changes: [
      "The landing card and the waiting view show who is signed in, with a Switch account button",
      "Switch account logs out the same way as Settings; a guest sees Log out, with the usual warning for an unsaved empire",
      "Signing in with Google on the web now always lets you choose which Google account"
    ]
  }
];
