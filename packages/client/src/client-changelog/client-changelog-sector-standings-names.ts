import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SECTOR_STANDINGS_NAMES_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Sector standings show your House's name",
  why: "The Standings in the daily Discord sector report and on the Sector Map card listed some player Houses as \"Empire\" followed by a code instead of the name they chose.",
  changes: ["Sector standings now show each House's chosen name, as the in-game leaderboard does"]
};
