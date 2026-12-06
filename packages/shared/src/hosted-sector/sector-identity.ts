// How a Sector is named to players (docs/sector-map-plan.md §3.2). Every
// Sector Contest carries a Sector number from the day it starts, and a won
// Sector keeps that number: "Sector #043" on the Sector Map, on Discord and
// in Space View are one place. The main gateway hands the numbers out
// (apps/realtime-gateway/src/sector-numbering/).
//
// The always-running sector is the Imperial Sector, opened by the Empire
// for every House. A hosted sector is a Chartered Sector: in the fiction a
// noble's charter founds it (docs/lore/galactic-lore.md).

export const IMPERIAL_SECTOR_NAME = "Imperial Sector";
export const CHARTERED_SECTOR_NAME = "Chartered Sector";

/** A positive whole number: anything else is not a Sector number. */
export const isSectorNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

/** "Sector #043": at least three digits, like the won Sectors in Space View. */
export const sectorNumberLabel = (sectorNumber: number): string => `Sector #${String(sectorNumber).padStart(3, "0")}`;

/** "Sector #043 · Imperial Sector", or the name alone while the number is not known. */
export const sectorTitle = (name: string, sectorNumber: number | undefined): string =>
  sectorNumber === undefined ? name : `${sectorNumberLabel(sectorNumber)} · ${name}`;
