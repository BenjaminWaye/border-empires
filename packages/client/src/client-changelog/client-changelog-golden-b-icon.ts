import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const GOLDEN_B_ICON_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "New game icon",
  why: "The browser tab and app splash still showed the old gold fort after the apps moved to the golden B.",
  changes: ["The golden B on a bordered planet is now the icon in the browser tab, on the iPhone home screen and on the app splash"]
};
