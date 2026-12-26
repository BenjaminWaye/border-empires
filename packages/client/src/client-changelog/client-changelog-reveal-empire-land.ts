import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const REVEAL_EMPIRE_LAND_ENTRY: ClientChangelogEntry = {
  createdAt: 1798230708179,
  introducedIn: "2026.12.25",
  title: "Reveal Empire now shows the empire's land",
  why: "Reveal Empire played its effect and marked the empire as revealed, but never showed any of its land.",
  changes: [
    "Reveal Empire now shows every tile that empire owns, live, until you cancel it. Land it gains appears and land it loses goes back to fog",
    "It shows their land up to the border, not what they can see beyond it",
    "Reveal another empire to switch to it. You no longer have to cancel the first one",
    "Your revealed empire is kept when you reload the game",
    "You can always cancel, even during a truce or alliance. Insurgents cannot be revealed"
  ]
};
