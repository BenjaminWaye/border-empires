import type { PerspectiveCamera } from "three";
import { WORLDBREAKER_SHAKE_TOTAL_MS, worldbreakerShakeOffset } from "../client-worldbreaker-shot/worldbreaker-shot-timeline.js";

// "The world just moved" for a Worldbreaker Shot (Sovereign Siege Engine
// Strike): every connected client plays it once, live, when the strike
// broadcast arrives (client-sovereign-siege-engine-strike-network.ts). It
// follows the shot's timeline (worldbreaker-shot-timeline.ts): a rumble while
// the engine charges, a kick as it fires, then a heavy jolt at impact dying
// away. Not scaled by distance: the whole world feels it. The 2D map plays
// the same curve on its canvas (client-map-2d-world-shake.ts).
const AMPLITUDE = 1.1;

export type CameraShakeFx = {
  readonly trigger: (nowMs: number) => void;
  readonly update: (nowMs: number) => void;
};

export const createCameraShakeFx = (camera: PerspectiveCamera): CameraShakeFx => {
  let startedAt: number | undefined;
  // Offset applied to camera.position on the previous tick, so each tick can
  // subtract it back out before computing the next one — this keeps the
  // jitter additive around whatever camera.position actually is (including a
  // zoom change mid-shake via applyPerspectiveCamera) instead of drifting.
  let appliedX = 0;
  let appliedY = 0;
  let appliedZ = 0;

  const trigger = (nowMs: number): void => {
    startedAt = nowMs;
  };

  const update = (nowMs: number): void => {
    camera.position.x -= appliedX;
    camera.position.y -= appliedY;
    camera.position.z -= appliedZ;
    appliedX = 0;
    appliedY = 0;
    appliedZ = 0;

    if (startedAt === undefined) return;
    const age = nowMs - startedAt;
    if (age >= WORLDBREAKER_SHAKE_TOTAL_MS) {
      startedAt = undefined;
      return;
    }
    const offset = worldbreakerShakeOffset(age);
    appliedX = offset.x * AMPLITUDE;
    appliedY = offset.y * AMPLITUDE;
    appliedZ = offset.z * AMPLITUDE;
    camera.position.x += appliedX;
    camera.position.y += appliedY;
    camera.position.z += appliedZ;
    camera.updateMatrixWorld(true);
  };

  return { trigger, update };
};
