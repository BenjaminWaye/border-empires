// The worldgen's polar bands (POLAR_BAND rows at the top and bottom of the
// map, meeting across the y wrap) are solid MOUNTAIN. Drawn tile by tile as
// peaks, 22 rows of them read as a flat carpet of identical cones (owner,
// 2026-12-13, on the marketing clips). Both renderers instead draw the deep
// rows as an ice cap -- snow ground, no peaks -- and keep a ridge of peaks
// along the band's edge facing the playable world. Visual only: the tiles
// stay MOUNTAIN for every rule.
import { POLAR_BAND, WORLD_HEIGHT } from "@border-empires/shared";

/** Rows of peaks kept along each polar band's inner edge, the ice cap's rim. */
export const POLAR_RIDGE_ROWS = 2;

/** Whether row y (any integer, wrapped) lies in the ice cap: a polar band row beyond its ridge. */
export const isPolarIceRow = (y: number, worldHeight: number = WORLD_HEIGHT, band: number = POLAR_BAND): boolean => {
  const row = ((y % worldHeight) + worldHeight) % worldHeight;
  const depth = band - POLAR_RIDGE_ROWS;
  return row < depth || row >= worldHeight - depth;
};

/** A MOUNTAIN tile drawn as ice cap instead of peaks. */
export const isPolarIceTile = (terrain: string, y: number): boolean => terrain === "MOUNTAIN" && isPolarIceRow(y);
