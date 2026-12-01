import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const REACH_WARNING_EXPAND_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.01",
  title: "Expand To warns before you leave your reach",
  why: "The \"Beyond Your Reach\" warning only came after the order was sent, when the manpower was already spent on land you can't garrison.",
  changes: [
    "Expand To asks first when it ends outside your reach: \"Ends outside your reach\", with Expand anyway or Cancel",
    "Cancel sends nothing",
    "On the 2D map, your reach border now shows past your own land while you plan an Expand To, as it already did in 3D"
  ]
};
