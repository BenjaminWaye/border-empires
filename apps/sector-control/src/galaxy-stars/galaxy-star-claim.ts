// Each hosted sector's star in the galaxy (docs/sector-map-plan.md §8, owner
// direction 2026-12-04): a host who picks an unclaimed star on the Sector Map
// gets their sector on that star; one who orders without picking gets a free
// star picked for them. The galaxy grows as the free stars run low
// (galaxyStarCount), so there is always somewhere to open a new sector.
import { galaxyStarCount, pickFreeGalaxyStar } from "@border-empires/shared";

import type { HostingStore } from "../hosting-store/hosting-store.js";

export type GalaxyStarStore = Pick<HostingStore, "heldGalaxyStars" | "listSectorsWithoutStar" | "setSectorStar">;

export const STAR_TAKEN_MESSAGE = "That star was just claimed. Pick another one.";

/**
 * The star a new sector takes: the one asked for, when the galaxy has it and no sector holds it, or a free
 * one picked from the sector id. Undefined when the asked-for star is not free. Synchronous, and called
 * just before the sector is inserted, so two orders can never both take one star (the store's unique index
 * backs this up).
 */
export const claimGalaxyStar = (store: Pick<HostingStore, "heldGalaxyStars">, requested: number | undefined, sectorId: string): number | undefined => {
  const held = store.heldGalaxyStars();
  if (requested === undefined) return pickFreeGalaxyStar(held, sectorId);
  return held.includes(requested) || requested >= galaxyStarCount(held) ? undefined : requested;
};

/** Gives every holding sector from before stars a star of its own, oldest first. Returns how many were placed. */
export const backfillGalaxyStars = (store: GalaxyStarStore): number => {
  const missing = store.listSectorsWithoutStar();
  const held = store.heldGalaxyStars();
  for (const sector of missing) {
    const star = pickFreeGalaxyStar(held, sector.sectorId);
    store.setSectorStar(sector.sectorId, star);
    held.push(star);
  }
  return missing.length;
};

/** What the Sector Map needs to draw the galaxy: how many stars it has, and which are taken (any sector, open or private). */
export type GalaxyStarsView = { starCount: number; held: number[] };

export const galaxyStarsView = (store: Pick<HostingStore, "heldGalaxyStars">): GalaxyStarsView => {
  const held = store.heldGalaxyStars().sort((a, b) => a - b);
  return { starCount: galaxyStarCount(held), held };
};
