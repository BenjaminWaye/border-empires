// State shapes for the structure fields on a Tile (fort / siegeBattery /
// observatory / afc / economicStructure), extracted from types.ts. See
// docs/structure-slot-unification-plan.md for where these are heading.
//
// activatedAt: when the structure went active, set on build completion and
// refreshed on capture -- ranks which structure loses power first on a
// resource-slot shortfall (§5.4: newest built-or-captured goes dormant first).
//
// pausedAt: set while an under_construction structure is on hold because its
// tile is the target of an unresolved ATTACK. completesAt is left as-is (the
// frozen deadline); on release the deadline slides forward by the time spent
// paused and pausedAt is cleared. Readers compute remaining time against
// pausedAt instead of the wall clock while it is set.
import type { NewcomerProtection } from "./newcomer-protection/newcomer-protection.js";
import type { ConverterMode } from "./economic-structure.js";
import type { RefineryFieldAssignment } from "./refineries/refinery-types.js";
import type {
  AfcStatus,
  EconomicStructureType,
  FortStatus,
  FortVariant,
  ObservatoryStatus,
  PlayerId,
  SiegeBatteryStatus,
  SiegeBatteryVariant
} from "./types.js";

export type TileFortState = {
  attackCommitmentMult?: number;
  wardEnabled?: boolean;
  wardRechargesAt?: number;
  ownerId: PlayerId;
  status: FortStatus;
  variant?: FortVariant;
  // Set while a fort-family upgrade is under_construction: the tier that keeps
  // standing (and defending) until the new one completes.
  upgradingFrom?: FortVariant;
  completesAt?: number;
  startedAt?: number;
  pausedAt?: number;
  activatedAt?: number;
  disabledUntil?: number;
};

export type TileSiegeBatteryState = {
  ownerId: PlayerId;
  status: SiegeBatteryStatus;
  variant?: SiegeBatteryVariant;
  completesAt?: number;
  startedAt?: number;
  pausedAt?: number;
  activatedAt?: number;
};

export type TileObservatoryState = {
  ownerId: PlayerId;
  status: ObservatoryStatus;
  completesAt?: number;
  startedAt?: number;
  pausedAt?: number;
  activatedAt?: number;
  suppressedUntil?: number | undefined;
  // Earliest time the tower can fire again; absent while it has a shot (aether-tower-shots.ts).
  cooldownUntil?: number;
  // Fire times still inside the 24h refill window (aether-tower-shots.ts).
  shotsUsedAt?: number[];
  siphon?: { targetX: number; targetY: number; tileKeys: string[]; startedAt: number };
  hijack?: import("./afc-specializations/afc-tower-state.js").ObservatoryHijack;
};

export type TileAfcState = {
  /** Can't be taken until then (newcomer-protection.ts). */
  newcomerProtection?: NewcomerProtection | undefined;
  ownerId: PlayerId;
  status: AfcStatus;
  activatedAt?: number;
  // Set when the AFC changed hands by capture. A captured AFC was never
  // dropped from orbit, so the client skips its landing animation.
  capturedAt?: number;
  // The House that landed or built this AFC. Never changes on capture; read
  // through afcFoundedBy (afc-founder.ts), which covers AFCs saved before
  // the field existed.
  foundedBy?: PlayerId;
  // Tech ids of AFC_MODULE-category Manifests installed here. Modules without
  // a matching houseModules entry are captured copies (including legacy
  // saves created before provenance was added).
  modules?: string[];
  // The researched, House-owned copy of each module. A player may redeploy
  // this one between their AFCs; captured copies deliberately stay put.
  houseModules?: string[];
  // Captured copies only: module tech id -> the House whose copy it was when
  // this AFC was taken. Bounded by the installed module ids (at most
  // AFC_MODULE_SLOTS keys); two copies of one module share the latest entry.
  // Copies captured before this field existed have no entry.
  capturedModuleHouses?: Record<string, PlayerId>;
  // House modules called down to this AFC and still in transit; each moves
  // into modules/houseModules once arrivesAt passes (AFC_MODULE_CALL_DOWN_MS).
  incomingModules?: Array<{ techId: string; arrivesAt: number }>;
};

export type TileEconomicStructureState = {
  ownerId: PlayerId;
  type: EconomicStructureType;
  status: "under_construction" | "active" | "inactive" | "removing";
  completesAt?: number;
  startedAt?: number;
  pausedAt?: number;
  activatedAt?: number;
  disabledUntil?: number;
  inactiveReason?: "manual" | "upkeep";
  converterMode?: ConverterMode;
  modeLockedUntil?: number;
  /** Reclamation Works only: salvage loads already shipped to the Court from this deposit tile. */
  salvageLoadsShipped?: number;
  /** Refineries only: the anchor tile of the deposit field it processes (refineries/). */
  refineryField?: RefineryFieldAssignment;
};
