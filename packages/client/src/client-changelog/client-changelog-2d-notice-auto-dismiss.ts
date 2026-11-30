import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const TWO_D_NOTICE_AUTO_DISMISS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.11.30",
  title: "2D map notice steps aside",
  why: "On phones the \"You're playing on the 2D map\" notice sat on the guide's first step until you closed it.",
  changes: [
    "The notice closes on its own after a few seconds; it waits while you hover over, tap or tab into it, or while the game is in the background",
    "If the 3D map failed to start, that notice still stays until you close it, so you can read or report the reason"
  ]
};
