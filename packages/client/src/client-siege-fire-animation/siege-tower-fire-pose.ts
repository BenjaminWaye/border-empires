import type { ArtilleryFirePose } from "../client-siege-models/open-artillery-overlay.js";
import type { SiegeTowerFirePose } from "./siege-fire-curves.js";

// Maps a tower's firing curves (siege-fire-curves.ts) onto its model pieces.
// Split out of client-map-3d-siege-tower-overlay.ts to keep that file small.

/** Tiles the accelerator slides back on its trunnion at full kick. */
export const TOWER_SLIDE_TILES = 0.06;
/** Radians the forked muzzle jumps up at full kick. */
export const TOWER_PITCH_KICK_RAD = 0.16;

/** The Siege Tower accelerator: channel surge and flare, then a kick back on the trunnion. */
export const towerFireArtilleryPose = (pose: SiegeTowerFirePose): ArtilleryFirePose => ({
  slide: pose.kick * TOWER_SLIDE_TILES,
  pitchKick: Math.max(0, pose.kick) * TOWER_PITCH_KICK_RAD,
  charge: pose.charge * 2.2 + pose.flare * 3,
  packetPhase: pose.packetPhase
});

/** Uniform scale for a native tower piece while firing (beams and the sky lance
 * only widen). The Dread core swells as it charges; its additive halo blooms
 * with the charge and flares at the shot; the beams flash wider at the strike. */
export const towerFireScale = (key: string, pose: SiegeTowerFirePose): number => {
  switch (key) {
    case "core": return 1 + 0.28 * pose.charge + 0.3 * pose.flare;
    case "coreHalo": return 1 + 0.9 * pose.charge + 1.3 * pose.flare;
    case "sky": return 1 + 1.5 * pose.charge + 2 * pose.flare;
    case "beam":
    case "beamCore": return 1 + 2.2 * pose.flare;
    default: return 1;
  }
};
