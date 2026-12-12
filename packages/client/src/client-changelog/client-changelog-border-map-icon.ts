import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BORDER_MAP_ICON_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "New game icon",
  why: "A new icon: the golden B on a map of glowing empire borders.",
  changes: ["New icon on the app home screen, the app splash and the browser tab"]
};
