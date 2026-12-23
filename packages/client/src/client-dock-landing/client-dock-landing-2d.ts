import { canvasSummit } from "../client-garrison-post/post-2d.js";
import { garrisonStartFor } from "../client-map-3d-popup-marine/popup-marine-garrison.js";
import type { ClientState } from "../client-state/client-state.js";
import { collectBattleRenderEntries } from "../client-map-3d-capture-overlays.js";
import { computeBattlePose, computeSkirmishPose, MARINES_PER_SIDE, clampLocal } from "../client-map-3d-popup-marine/popup-marine-timeline.js";
import { drawDockCarrier2D } from "./client-dock-carrier-2d.js";
import { landingCarrierPose, landingCarrierScenePoint, landingMarinePose } from "./client-dock-landing.js";

type WorldToScreen = (x: number, y: number, size: number, halfW: number, halfH: number) => { sx: number; sy: number };

/** Lightweight canvas counterpart: the same boat, ramp, unloading and battle clock. */
export function drawDockLandings2D(
  state: ClientState, keyFor: (x: number, y: number) => string, worldToScreen: WorldToScreen,
  ctx: CanvasRenderingContext2D, colorFor: (ownerId: string) => string,
  size: number, halfW: number, halfH: number, nowMs: number
): void {
  const { entries, skirmishes } = collectBattleRenderEntries(state, keyFor, colorFor, () => 0, 0, 0, nowMs, (x, y) => canvasSummit(x, y, size));
  for (const b of [...entries, ...skirmishes].filter(b => b.landing || b.defenderPost).slice(0, 16)) {
    const landing = b.landing;
    const target = worldToScreen(b.tgtWorldX - 0.5, b.tgtWorldZ - 0.5, size, halfW, halfH);
    ctx.save();
    ctx.translate(target.sx, target.sy);
    ctx.scale(size, size);
    if (landing) {
      const carrier = landingCarrierPose(landing, nowMs);
      const point = landingCarrierScenePoint(b.tgtWorldX, b.tgtWorldZ, carrier);
      const boat = worldToScreen(point.x - 0.5, point.z - 0.5, size, halfW, halfH);
      ctx.save();
      ctx.translate((boat.sx - target.sx) / size, (boat.sy - target.sy) / size);
      ctx.rotate(-carrier.yaw);
      drawDockCarrier2D(ctx, b.attackerColor, carrier.rampOpen, nowMs >= landing.startAt && nowMs - landing.startAt < landing.sailMs * 0.8);
      ctx.restore();
    }
    const dx = b.tgtWorldX - b.srcWorldX;
    const dz = b.tgtWorldZ - b.srcWorldZ;
    const distance = Math.hypot(dx, dz) || 1;
    const ux = landing?.inwardX ?? dx / distance;
    const uz = landing?.inwardZ ?? dz / distance;
    for (const side of [0, 1] as const) {
      if (side === 1 && "unopposed" in b && b.unopposed) continue;
      const forward = side === 0 ? 1 : -1;
      for (let i = 0; i < MARINES_PER_SIDE; i++) {
        const args = [side, i, nowMs, -forward * ux * 0.46, -forward * uz * 0.46, -uz, ux, forward * ux, forward * uz] as const;
        const garrison = side === 1 ? garrisonStartFor(b.defenderGarrison, b.hashSeed, i) : undefined;
        const raw = "clashAt" in b ? computeBattlePose(b, ...args, undefined, garrison) : computeSkirmishPose(b, ...args, undefined, garrison);
        const clamped = { ...raw, localX: clampLocal(raw.localX), localZ: clampLocal(raw.localZ) };
        const pose = side === 0 ? landingMarinePose(clamped, landing, i, nowMs, b.hashSeed) : clamped;
        if (pose.scale <= 0) continue;
        ctx.globalAlpha = pose.scale * (1 - pose.fallT);
        ctx.fillStyle = side === 0 ? b.attackerColor : b.defenderColor;
        ctx.beginPath(); ctx.arc(pose.localX, pose.localZ, 0.025, 0, Math.PI * 2); ctx.fill();
        if (pose.flash > 0) {
          ctx.strokeStyle = "#fff4b0"; ctx.lineWidth = 0.012;
          ctx.beginPath(); ctx.moveTo(pose.localX, pose.localZ);
          ctx.lineTo(pose.localX + forward * ux * 0.16, pose.localZ + forward * uz * 0.16); ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
}
