// Pure Planetary Defense camp rules (docs/planetary-defense-camps-plan.md).
// A camp is a SETTLED Planetary Defense tile whose campId is its own tile key;
// every other Planetary Defense tile is FRONTIER carrying the campId of the
// camp it belongs to. Camps stay where world gen put them: whatever a camp
// takes, town and dock included, becomes its frontier (owner decision
// 2026-12-04), so no camp ever appears on a new tile.
import type { DomainTileState } from "@border-empires/game-domain";

export const PLANETARY_DEFENSE_PLAYER_ID = "barbarian-1";

export const isPlanetaryDefenseOwner = (ownerId: string | undefined): boolean => ownerId?.startsWith("barbarian-") === true;

/** The tile fields camp membership reads; satisfied by both runtime tiles and planner tile views. */
export type CampTileFields = Pick<DomainTileState, "ownerId" | "ownershipState" | "campId">;

/** True when `tile` is a live camp: Planetary Defense, SETTLED, and its own camp. */
export const isPlanetaryDefenseCampTile = (tileKey: string, tile: CampTileFields | undefined): boolean =>
  Boolean(tile && isPlanetaryDefenseOwner(tile.ownerId) && tile.ownershipState === "SETTLED" && tile.campId === tileKey);

/** At boot conversion of pre-camp land only (camp-migration.ts), a town or dock becomes a camp. */
export const foundsCamp = (tile: Pick<DomainTileState, "town" | "dockId"> | undefined): boolean =>
  Boolean(tile?.town || tile?.dockId);

/**
 * Ownership state and camp of a tile Planetary Defense has just taken: always
 * FRONTIER of the camp the action came from (`sourceCampId`), town or dock
 * alike. Captures never found a camp.
 */
export const planetaryDefenseCaptureFields = (input: { readonly sourceCampId: string | undefined }): { ownershipState: "FRONTIER"; campId?: string } => ({
  ownershipState: "FRONTIER",
  ...(input.sourceCampId ? { campId: input.sourceCampId } : {})
});

/** A Planetary Defense tile stripped back to neutral land (keeps the world features it sits on). */
export const releasedPlanetaryDefenseTile = (tile: DomainTileState): DomainTileState => ({
  x: tile.x,
  y: tile.y,
  terrain: tile.terrain,
  ...(tile.landBiome ? { landBiome: tile.landBiome } : {}),
  ...(tile.resource ? { resource: tile.resource } : {}),
  ...(tile.prospectSignature ? { prospectSignature: tile.prospectSignature } : {}),
  ...(tile.dockId ? { dockId: tile.dockId } : {}),
  ...(tile.town ? { town: tile.town } : {}),
  ...(tile.naturalWonder ? { naturalWonder: tile.naturalWonder } : {}),
  ...(tile.watchtower ? { watchtower: tile.watchtower } : {}),
  ...(tile.waystation ? { waystation: tile.waystation } : {}),
  ...(tile.economicStructure ? { economicStructure: tile.economicStructure } : {})
});

/**
 * A fight's reported changes, with every Planetary Defense capture reported as
 * FRONTIER. A lock saved before 2026-12-04 may still carry a SETTLED change
 * for a town or dock it expected to found a camp on.
 */
export const withPlanetaryDefenseChangeStates = <C extends { ownerId?: string; ownershipState?: string }>(changes: readonly C[]): C[] =>
  changes.map((change) => (isPlanetaryDefenseOwner(change.ownerId) ? ({ ...change, ownershipState: "FRONTIER" } as C) : change));
