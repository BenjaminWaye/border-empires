// A town's plate stands on the ground behind the town, so a tap on the name opened that ground: a forest, a stretch of
// sea (fast playtest runs 5 and 6, three testers). A tap on a plate means its town. The plates still take no pointer
// events of their own, so a drag that starts on one pans the map.
import type { ClientState } from "../client-state/client-state.js";

export type GroundPickState = Pick<
  ClientState,
  "buildingPlacement" | "crystalTargeting" | "aetherWallTargeting" | "skyDockTargeting" | "musterMarchTargeting" | "marchOriginPicking" | "scoutDronePicking" | "garrisonMany"
>;

/** Plates that stepped aside for a tile the guide marks (.town-plate-aside) don't count. While a tile is being picked for something, a tap means the ground under it. */
export const pickingGround = (state: GroundPickState): boolean =>
  state.buildingPlacement.active || state.crystalTargeting.active || state.aetherWallTargeting.active || state.skyDockTargeting.active ||
  state.musterMarchTargeting.active || state.marchOriginPicking.active || state.scoutDronePicking.active || state.garrisonMany.active;

export const townAtPlate = (state: GroundPickState, doc: Document, clientX: number, clientY: number): { wx: number; wy: number } | undefined => {
  if (pickingGround(state)) return undefined;
  for (const body of Array.from(doc.querySelectorAll<HTMLElement>("[data-town-plate-key]:not(.town-plate-aside) .town-plate-body"))) {
    const r = body.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) continue;
    const [wx, wy] = (body.closest<HTMLElement>("[data-town-plate-key]")?.dataset.townPlateKey ?? "").split(",").map(Number);
    if (wx !== undefined && wy !== undefined && Number.isFinite(wx) && Number.isFinite(wy)) return { wx, wy };
  }
  return undefined;
};
