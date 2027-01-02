import type { CrystalTargetingAbility } from "../client-types.js";
import type { WorldbreakerTarget } from "../client-worldbreaker-targets/client-worldbreaker-targets.js";
import { createGarrisonManyState, type GarrisonManyState } from "../client-garrison-many/client-garrison-many-model.js";

type TileCoord = { x: number; y: number };
type ArrowGesture = { origin: TileCoord; target: TileCoord };
export type InitialTargetingState = {
  buildingPlacement: { active: boolean; structureType: "AFC" | "AFC_CALL_DOWN" | "RELAY_BEACON" | ""; x: number; y: number };
  // ranked/rankIndex: the Worldbreaker Shot's best targets, stepped through on the card; focusPending
  // asks the card to frame the picked target (client-hud-targeting-overlay.ts); tapPickedKey is the tile the
  // player's own last tap picked, which a second tap fires on.
  crystalTargeting: { active: boolean; ability: CrystalTargetingAbility; validTargets: Set<string>; originByTarget: Map<string, string>; ranked: WorldbreakerTarget[]; rankIndex: number; focusPending: boolean; tapPickedKey?: string | undefined };
  aetherWallTargeting: { active: boolean; validOrigins: Set<string>; direction: "N" | "E" | "S" | "W"; length: 1 | 2 | 3 };
  skyDockTargeting: { active: boolean; originKey: string; validTargets: Set<string> };
  musterMarchTargeting: { active: boolean; originX: number; originY: number };
  // March To on an unexplored tile: the target is fixed, the next tile tap picks the origin.
  marchOriginPicking: { active: boolean; targetX: number; targetY: number };
  winChancePaint: { targetX: number; targetY: number; expiresAt: number; entries: { x: number; y: number; winChance: number; color: string }[] } | undefined;
  arrowGesture: ArrowGesture | undefined;
  // newFlag: the origin tile had no flag when the sheet opened -- "Go" raises
  // one there (March Attack from New Flag), so a missing flag isn't stale.
  pendingArrowGestureConfirm: (ArrowGesture & { newFlag?: boolean; army?: readonly string[] }) | undefined;
  garrisonMany: GarrisonManyState;
};

export const createInitialTargetingState = (): InitialTargetingState => ({
  buildingPlacement: { active: false, structureType: "", x: 0, y: 0 },
  crystalTargeting: { active: false, ability: "aether_bridge", validTargets: new Set<string>(), originByTarget: new Map<string, string>(), ranked: [], rankIndex: 0, focusPending: false },
  aetherWallTargeting: { active: false, validOrigins: new Set<string>(), direction: "N", length: 1 },
  skyDockTargeting: { active: false, originKey: "", validTargets: new Set<string>() },
  musterMarchTargeting: { active: false, originX: 0, originY: 0 },
  marchOriginPicking: { active: false, targetX: 0, targetY: 0 },
  // Temporary combat-target visuals, never persisted with game state.
  winChancePaint: undefined,
  arrowGesture: undefined,
  pendingArrowGestureConfirm: undefined,
  garrisonMany: createGarrisonManyState()
});
