import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const APP_BROWSER_SIGNIN_ENTRY: ClientChangelogEntry = {
  createdAt: 1797540192863,
  introducedIn: "2026.12.17",
  title: "App sign-in with Google, Twitch or Discord",
  why: "The new Border Empires app could only sign in with email and password.",
  changes: [
    "The app opens your browser to sign in with Google, Twitch or Discord, then takes you back into the game."
  ]
};
