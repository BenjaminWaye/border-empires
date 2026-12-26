import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const AI_ARMS_AND_ODDS_ENTRY: ClientChangelogEntry = {
  createdAt: 1798240856499,
  introducedIn: "2026.12.26",
  title: "AI Houses arm themselves and pick their fights",
  why: "AI Houses never built Weapons Factories and attacked whatever bordered them, so an armed House wore them down until they stopped being a threat.",
  changes: [
    "AI Houses build Weapons Factories once they have the module and the Titanium or Umbrite supply.",
    "They check the odds before attacking a garrison and leave the ones they would most likely lose to.",
    "Undefended frontier plots are still fair game, so garrison the land you want to keep."
  ]
};
