import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SPACE_STANDINGS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Space: see who leads the race for the throne",
  why: "The Space View's top bar showed your rank and the leader's Domain, but not who the leader was or where anyone else stood.",
  changes: [
    "Press the Domain bar at the top of the Space View to open the standings: every Duke by Domain, from #1 down",
    "Your own row is highlighted, and computer-run Dukes are marked AI",
    "While the list is open, your cards and the systems strip step aside so nothing covers it; press Close or the bar again to bring them back"
  ]
};
