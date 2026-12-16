import { normalizeColorForThree } from "../client-three-color/client-three-color.js";

// The selected tile's ownership-render snapshot the 3D rebuild hands to its
// ownership debug emitter (createOwnershipDebugEmitter). Extracted from the
// per-tile loop in client-map-3d.ts, which is over the 500-line cap.

export type SelectedOwnershipDebugDeps = {
  readonly state: { readonly playerColors: ReadonlyMap<string, string> };
  readonly effectiveOverlayColor: (ownerId: string) => string;
};

export type SelectedOwnershipFacts = {
  readonly x: number;
  readonly y: number;
  readonly terrain: string;
  readonly visibility: string;
  readonly ownerId: string | undefined;
  readonly ownershipState: string | undefined;
  readonly isOwnedLand: boolean;
};

export const selectedOwnershipDebugSnapshot = (deps: SelectedOwnershipDebugDeps, facts: SelectedOwnershipFacts): Record<string, unknown> => {
  const { ownerId } = facts;
  const playerColor = ownerId ? deps.state.playerColors.get(ownerId) : undefined;
  const effectiveColor = ownerId ? deps.effectiveOverlayColor(ownerId) : undefined;
  const normalizedColor = effectiveColor ? normalizeColorForThree(effectiveColor) : undefined;
  return {
    selected: { x: facts.x, y: facts.y },
    terrain: facts.terrain,
    visibility: facts.visibility,
    ownerId: ownerId ?? null,
    ownershipState: facts.ownershipState ?? null,
    playerColor: playerColor ?? null,
    effectiveColor: effectiveColor ?? null,
    normalizedColor: normalizedColor ?? null,
    isOwnedLand: facts.isOwnedLand
  };
};
