import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const APP_BROWSER_SIGNIN_ENTRY: ClientChangelogEntry = {
  createdAt: 1797540192863,
  introducedIn: "2026.12.17",
  title: "Desktop app sign-in page",
  why: "The Border Empires desktop app, still in testing, could only sign in with email and password.",
  changes: [
    "A sign-in page lets the desktop app sign in with Google, Twitch or Discord through your browser. Nothing changes in the web game."
  ]
};
