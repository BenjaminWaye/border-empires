import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const BORDER_MAP_ICON_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.12",
  title: "Icon redrawn",
  why: "The bordered-planet icon is replaced by the golden B on a map of empire borders.",
  changes: [
    "New icon in the browser tab, on the iPhone home-screen bookmark and on the app splash",
    "The installed app's home-screen icon changes with the next app store update"
  ]
};
