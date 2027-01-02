import { CONVERTER_MODE_FLIP_COOLDOWN_MS, type DomainTileState } from "@border-empires/game-domain";
import { standingFortAfterLostUpgrade } from "../fort-upgrade-standing.js";
import { afcFoundedBy } from "@border-empires/shared";

type CapturableStructureFields = Pick<DomainTileState, "fort" | "observatory" | "siegeBattery" | "economicStructure" | "afc">;

// activatedAt is refreshed to the capture moment (not just carried over from
// the previous owner) — the dormancy tie-break rule
// is "newest built OR captured loses power first," so a
// freshly-captured structure needs to read as freshly-activated too.
export const capturedFort = (tile: DomainTileState | undefined, nextOwnerId: string, now: number): DomainTileState["fort"] => {
  if (!tile?.fort) return undefined;
  // An in-flight upgrade is lost, but the tier it was upgrading from was
  // still standing and is captured like any active fort.
  if (tile.fort.status === "under_construction") return standingFortAfterLostUpgrade(tile.fort, nextOwnerId, now);
  if (tile.fort.status === "removing") {
    const { completesAt: _ignoredCompletesAt, startedAt: _ignoredStartedAt, previousStatus: _ignoredPreviousStatus, ...fort } = tile.fort;
    return { ...fort, ownerId: nextOwnerId, status: "active", activatedAt: now };
  }
  return { ...tile.fort, ownerId: nextOwnerId, activatedAt: now };
};

const capturedObservatory = (tile: DomainTileState | undefined, nextOwnerId: string, now: number): DomainTileState["observatory"] => {
  if (!tile?.observatory || tile.observatory.status === "under_construction") return undefined;
  if (tile.observatory.status === "removing") {
    const { completesAt: _ignoredCompletesAt, startedAt: _ignoredStartedAt, previousStatus, ...observatory } = tile.observatory;
    return { ...observatory, ownerId: nextOwnerId, status: previousStatus ?? "active", activatedAt: now };
  }
  return { ...tile.observatory, ownerId: nextOwnerId, activatedAt: now };
};

// Capture resets modeLockedUntil rather than adding a separate
// captureShockUntil field — reusing the flip cooldown as the capture-shock
// timer. This both blocks the new owner from flipping mode immediately and
// (via player-update-economy.ts's modeLockedUntil check) suppresses
// EXCHANGE-mode gold payout until the same window expires, so a captured
// converter can't be harvested for gold the instant it changes hands.
//
// A captured refinery loses its field assignment (refineryField): the old
// owner's assignedAt would otherwise let it take the field from the new
// owner's own working refinery. It comes over unassigned and must be
// reassigned (ASSIGN_REFINERY_FIELD).
const capturedEconomicStructure = (tile: DomainTileState | undefined, nextOwnerId: string, now: number): DomainTileState["economicStructure"] => {
  const captured = capturedEconomicStructureWithField(tile, nextOwnerId, now);
  if (!captured?.refineryField) return captured;
  const { refineryField: _previousOwnersField, ...unassigned } = captured;
  return unassigned;
};

const capturedEconomicStructureWithField = (tile: DomainTileState | undefined, nextOwnerId: string, now: number): DomainTileState["economicStructure"] => {
  if (!tile?.economicStructure || tile.economicStructure.status === "under_construction") return undefined;
  // Relay beacons don't survive capture — like siege batteries, they're razed
  // rather than handed to the attacker, so a captured beacon can't
  // instantly extend the attacker's reach on the spot.
  if (tile.economicStructure.type === "RELAY_BEACON") return undefined;
  if (tile.economicStructure.status === "removing") {
    const { completesAt: _ignoredCompletesAt, startedAt: _ignoredStartedAt, previousStatus, ...economicStructure } = tile.economicStructure;
    return {
      ...economicStructure,
      ownerId: nextOwnerId,
      status: previousStatus ?? "inactive",
      activatedAt: now,
      modeLockedUntil: now + CONVERTER_MODE_FLIP_COOLDOWN_MS
    };
  }
  return {
    ...tile.economicStructure,
    ownerId: nextOwnerId,
    activatedAt: now,
    modeLockedUntil: now + CONVERTER_MODE_FLIP_COOLDOWN_MS
  };
};

// Automated Fabrication Complex (Phase 6, docs/manifest-tree-mapping-plan.md):
// survives capture and transfers to the new owner, same treatment as
// capturedFort above -- it's a durable structure carrying live economy
// value (flat Manpower/Coin baseline, reach anchor), not something that
// should sit dead until re-settled by hand. status is always "active" (no
// under_construction/removing lifecycle exists for an AFC yet).
const capturedAfc = (tile: DomainTileState | undefined, nextOwnerId: string, now: number): DomainTileState["afc"] => {
  if (!tile?.afc) return undefined;
  // A research-created House module becomes a captured copy when its AFC is
  // taken. It stays installed, but the winner cannot redeploy it away.
  // Modules still in transit (incomingModules) never land: they are lost.
  // landedAt marks the lander's guaranteed footprint (runtime-reach-anchors.ts) and never transfers.
  const { incomingModules: _inTransit, landedAt: _landedAt, newcomerProtection: _newcomer, ...afc } = tile.afc;
  // The founder survives every capture, so a Writ of Correction can still name whose AFC it was.
  const foundedBy = afcFoundedBy(tile.afc);
  // The loser's House copies become captured copies here: remember whose they were
  // so the module panel can say "Captured from House X". Earlier entries stay.
  const capturedModuleHouses = { ...afc.capturedModuleHouses };
  for (const techId of afc.houseModules ?? []) capturedModuleHouses[techId] = afc.ownerId;
  return {
    ...afc,
    ...(foundedBy ? { foundedBy } : {}),
    ownerId: nextOwnerId,
    activatedAt: now,
    capturedAt: now,
    ...(afc.houseModules ? { houseModules: [] } : {}),
    ...(Object.keys(capturedModuleHouses).length > 0 ? { capturedModuleHouses } : {})
  };
};

/**
 * What survives when a player *abandons* a tile (UNCAPTURE_TILE) rather than
 * losing it in combat. Same razing rules as a capture -- siege batteries and
 * relay beacons are razed, half-built structures don't survive -- but there
 * is no next owner, so each surviving structure keeps its record as-is and
 * simply stops doing anything: every active-structure index and reach-anchor
 * gather is keyed on the *tile's* owner (runtime-tile-index-maintenance.ts,
 * runtime-reach-anchors.ts), so a structure on an unowned tile grants no
 * vision, no casting, no reach and no income, and pays no resource slots.
 * Whoever claims the tile next picks the structures up through
 * capturedStructureFields above.
 */
export const abandonedStructureFields = (tile: DomainTileState): CapturableStructureFields => ({
  fort: tile.fort?.status === "under_construction" ? standingFortAfterLostUpgrade(tile.fort) : tile.fort,
  observatory: tile.observatory?.status === "under_construction" ? undefined : tile.observatory,
  siegeBattery: undefined,
  economicStructure:
    tile.economicStructure?.status === "under_construction" || tile.economicStructure?.type === "RELAY_BEACON"
      ? undefined
      : tile.economicStructure,
  afc: tile.afc
});

export const capturedStructureFields = (tile: DomainTileState | undefined, nextOwnerId: string, now: number): CapturableStructureFields => ({
  fort: capturedFort(tile, nextOwnerId, now),
  observatory: capturedObservatory(tile, nextOwnerId, now),
  siegeBattery: undefined,
  economicStructure: capturedEconomicStructure(tile, nextOwnerId, now),
  afc: capturedAfc(tile, nextOwnerId, now)
});
