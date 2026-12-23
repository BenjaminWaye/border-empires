import type { Post } from "./post.js";

const EXIT_LENGTH = 0.1;
const EXIT_PHASE = 0.25;

/** Walk through the doorway before spreading into the battle's firing line. */
export function postExitPose(post: Post, firingX: number, firingZ: number, t: number, yaw: number, targetY: number) {
  const exitZ = Math.min(0.46, post.localZ + EXIT_LENGTH);
  const leaving = t < EXIT_PHASE;
  const progress = leaving ? t / EXIT_PHASE : (t - EXIT_PHASE) / (1 - EXIT_PHASE);
  const x = leaving ? post.localX : post.localX + (firingX - post.localX) * progress;
  const z = leaving ? post.localZ + (exitZ - post.localZ) * progress : exitZ + (firingZ - exitZ) * progress;
  return {
    localX: x,
    localZ: z,
    yaw: t === 0 || t === 1 ? yaw : leaving ? 0 : Math.atan2(firingX - post.localX, firingZ - exitZ),
    scale: Math.min(1, t / EXIT_PHASE),
    ...(post.surfaceY !== undefined ? { lift: (post.surfaceY - targetY) * (1 - t) } : {})
  };
}
