import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const PLOT_PICK_CLARITY_ENTRY: Omit<ClientChangelogEntry, "createdAt"> = {
  introducedIn: "2026.12.11",
  title: "See where a town building will go",
  why: "On phones, picking a plot for a town building lagged before the map showed, and in 3D the chosen plot was a faint tint you could barely tell apart, under the town's nameplate.",
  changes: [
    "The plot picker opens straight away after you press a building",
    "In 3D the chosen plot has a bright pulsing frame, and every open plot has its own edge",
    "Town nameplates step aside while you pick a plot",
    "The bar at the foot is shorter: it shows just the price and upkeep, and points you at the framed plot",
    "The refinery picker's chosen ring tile gets the same frame in 3D"
  ]
};
