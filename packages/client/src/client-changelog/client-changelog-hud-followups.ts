import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const HUD_FOLLOWUPS_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.03",
  title: "Victory banner and manpower orb fit",
  why: "The victory-hold banner slid under the top-left buttons on desktop, and a large capacity ran past the phone orb's edge.",
  changes: [
    "On wide desktop screens (1160px and up), the victory-hold banner appears below the top-left buttons, like action results",
    "Over capacity on a phone, the orb reads \"Cap 10,000\" so the figure stays inside it"
  ]
};
