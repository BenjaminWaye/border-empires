import type { Tile } from "../client-types.js";
import { isPlanetaryDefenseCampTile } from "../client-planetary-defense-style.js";

/** What the banner calls the ground fought over; "" for a plain garrisoned tile. */
export const battlePlace = (tile: Tile): string =>
  isPlanetaryDefenseCampTile(tile) ? (tile.town?.name ?? "Insurgent camp") : tile.town?.populationTier === "SETTLEMENT" ? "The settlement" : tile.town ? tile.town.name || "The town" : tile.afc ? "The AFC" : tile.fort ? "The fort" : "";
