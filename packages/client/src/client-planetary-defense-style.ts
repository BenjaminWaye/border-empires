// Shared look for Planetary Defense (internal owner id "barbarian…") soldiers:
// the patrols standing on its tiles (client-map-3d-planetary-defense-overlay.ts,
// client-map-render-planetary-defense-overlay.ts) and its side of any battle
// (client-map-3d-capture-overlays.ts's syncBattleOverlayFx) all use this one
// armor tint -- and in 3D the one sentry model (PLANETARY_DEFENSE_SQUAD_GEAR) --
// so the squad that fights reads as the same soldiers that patrol.
import type { SquadGear } from "./client-map-3d-popup-marine/popup-marine-gear.js";
import type { PatrolArea } from "./client-map-3d-planetary-defense-patrol.js";

export const PLANETARY_DEFENSE_ARMOR_COLOR = "#5c636b";

export const isPlanetaryDefenseOwnerId = (ownerId: string | null | undefined): boolean =>
  typeof ownerId === "string" && ownerId.startsWith("barbarian");

// A Planetary Defense camp is its garrisoned (SETTLED) tile; the FRONTIER around
// it is the camp's land (docs/planetary-defense-camps-plan.md). Soldiers stand
// only on camps, in both renderers (the 3D map checks the same two fields
// inline in client-map-3d.ts), so a camp stands out from its land. A tile whose
// ownership state is unknown (a reveal-only update) gets no soldiers.
export const isPlanetaryDefenseCampTile = (tile: { ownerId?: string | null; ownershipState?: string | null } | undefined): boolean =>
  isPlanetaryDefenseOwnerId(tile?.ownerId) && tile?.ownershipState === "SETTLED";

// What a camp looks like on the map (owner decision 2026-12-07): a camp in a
// captured town or at a dock keeps that model and only flies the war banner,
// so it still reads as a town a House can win back; any other camp is an
// outpost (pillbox, barricade, checkpoint). Shared by
// client-map-3d-planetary-defense-camp/ and its 2D twin
// client-map-render/client-map-render-planetary-defense-camp.ts.
export type PlanetaryDefenseCampKind = "outpost" | "banner";
// "Has a town" is tileHasTownIdentity's rule (client-town-identity.ts): a town
// summary, or the bare townType a partial payload carries, either of which
// makes both renderers draw the town model.
export type PlanetaryDefenseCampTileFields = {
  readonly town?: unknown;
  readonly townType?: string | undefined;
  readonly dockId?: string | undefined;
};
export const planetaryDefenseCampKind = (tile: PlanetaryDefenseCampTileFields): PlanetaryDefenseCampKind =>
  Boolean(tile.town) || Boolean(tile.townType) || (typeof tile.dockId === "string" && tile.dockId.length > 0) ? "banner" : "outpost";

// Where a camp's soldiers patrol: an outpost's yard, between the pillbox's
// front wall and the barricade (footprints in public/models/
// planetary-defense-camp.glb: pillbox z <= 0.17, barricade z >= 0.32, gun post
// x >= 0.21); a banner camp keeps the default disc. Used by both renderers.
export const OUTPOST_PATROL_YARD: PatrolArea = Object.freeze({ minX: -0.22, maxX: 0.16, minZ: 0.21, maxZ: 0.28 });
export const patrolAreaForCamp = (kind: PlanetaryDefenseCampKind): PatrolArea | undefined =>
  kind === "outpost" ? OUTPOST_PATROL_YARD : undefined;

// Battle-squad tint for an owner: Planetary Defense always fights in its
// dark grey armor; everyone else in their own overlay color.
export const squadColorForOwner = (ownerId: string, playerColorFor: (ownerId: string) => string): string =>
  isPlanetaryDefenseOwnerId(ownerId) ? PLANETARY_DEFENSE_ARMOR_COLOR : playerColorFor(ownerId);

// The squad gear Planetary Defense soldiers render with: no weapons factory,
// no House cosmetic, always the sentry model (marineModelFor in
// popup-marine-gear.ts) -- the same model its camp patrols wear.
export const PLANETARY_DEFENSE_SQUAD_GEAR: Readonly<SquadGear> = Object.freeze({ planetaryDefense: true });

// Battle/march gear for an owner: Planetary Defense always fights in its own
// sentry kit whatever else is known; everyone else keeps `gear`.
export const squadGearForOwner = (ownerId: string | null | undefined, gear: SquadGear): SquadGear =>
  isPlanetaryDefenseOwnerId(ownerId) ? PLANETARY_DEFENSE_SQUAD_GEAR : gear;
