import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WIN_LOSS_MOMENTS_ENTRY: ClientChangelogEntry = {
  introducedIn: "2026.12.27",
  title: "The game marks your wins and losses",
  why: "Losing your base, landing again or taking a rival's base passed almost without a word.",
  changes: [
    "Redeploy moves the map to your new landing",
    "The lost AFC card says who captured it and where, with Show on map",
    "Capturing a rival's Automated Fabrication Complex is named as that, not as terrain",
    "Taking a House's last land says that the House has fallen",
    "When your rank improves, the Ranks button shows it, like #36 → #33",
    "AFC costs say coin instead of gold"
  ],
  createdAt: 1798380900394
};
