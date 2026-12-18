import { WORLD_HEIGHT, WORLD_WIDTH, buildAetherWallSegments } from "@border-empires/shared";
import type { ClientState } from "./client-state/client-state.js";
import type { StartClientRuntimeLoopDeps } from "./client-runtime-loop.js";
import { effectiveFogDisabled } from "./client-map-reveal/client-map-reveal.js";
import { drawLandingGroundAndSupply2D } from "./client-dock-landing-ground/client-dock-landing-ground-2d.js";
import { createBombardFx2D } from "./client-map-render-2d-bombard-fx/client-map-render-2d-bombard-fx.js";
import { createFxScripts2D } from "./client-map-render-2d-fx-scripts/client-map-render-2d-fx-scripts.js";
import { drawScorchMarks2D } from "./client-map-render-2d-scorch-marks/client-map-render-2d-scorch-marks.js";
import { createScorchSpriteCache } from "./client-map-render-2d-scorch-marks/scorch-blotch-sprites.js";
import { liveScorchMarks } from "./client-scorch-marks/client-scorch-marks.js";
import { drawLoopMinFrameGapMs, isPhoneViewport } from "./client-runtime-loop-frame-gap.js";
import { fxPacedGapMs, fxQualityGovernor } from "./client-fx-physics/fx-quality.js";
import { drainAbilityFxQueues2D, drainSiegeFireFxQueue2D } from "./client-map-render-2d-fx-scripts/fx-2d-queue-drains.js";
import { fireSiegeForLaunchedAttacks } from "./client-battle-overlay/client-siege-live-attacks.js";
import { playWorldShake2D } from "./client-worldbreaker-shot/client-map-2d-world-shake.js";

// The 2D map's field and impact effects pass, drawn after routes and before
// the minimap: 24 h scorch marks, Aether walls and bridges, a selected dock's landing ground and
// frontier supply lines, bombard impacts, the Worldbreaker Shot's map shake, and crystal ability / monument effects. Only called while the 2D canvas
// renderer is active (client-runtime-loop.ts guards the call with
// isTrue3DRendererActive()); the true-3D map draws its own versions of all
// of these.

export type FieldFxPass2DDeps = Pick<
  StartClientRuntimeLoopDeps,
  "ctx" | "canvas" | "worldToScreen" | "toroidDelta" | "drawAetherBridgeLane" | "wrapX" | "wrapY" | "effectiveOverlayColor" | "tileVisibilityStateAt" | "keyFor"
>;

export type AetherWallEdgeDrawer2D = (
  baseX: number,
  baseY: number,
  direction: "N" | "E" | "S" | "W",
  options?: { preview?: boolean; nowMs?: number; pylons?: boolean }
) => void;

export type FieldFxPass2DFrame = {
  readonly size: number;
  readonly halfW: number;
  readonly halfH: number;
  readonly nowMs: number;
  readonly drawAetherWallEdge: AetherWallEdgeDrawer2D;
};

export const createFieldFxPass2D = (state: ClientState, deps: FieldFxPass2DDeps): ((frame: FieldFxPass2DFrame) => void) => {
  const bombardFx = createBombardFx2D();
  const abilityFx = createFxScripts2D();
  const scorchSprites = createScorchSpriteCache();

  return ({ size, halfW, halfH, nowMs, drawAetherWallEdge }) => {
    // 24 h burnt ground (client-scorch-marks.ts), under every other field effect.
    drawScorchMarks2D(liveScorchMarks(state, Date.now()), {
      ctx: deps.ctx,
      tileCenter: (x, y) => deps.worldToScreen(x, y, size, halfW, halfH),
      size,
      viewWidth: halfW * 2,
      viewHeight: halfH * 2,
      nowMs: Date.now(),
      explored: (x, y) => state.tiles.has(deps.keyFor(x, y)),
      sprites: scorchSprites
    });
    const visibleAetherWalls = state.activeAetherWalls.filter((wall) => wall.endsAt > nowMs);
    for (const wall of visibleAetherWalls) {
      const segments = buildAetherWallSegments(wall.origin.x, wall.origin.y, wall.direction, wall.length, deps.wrapX, deps.wrapY);
      for (const segment of segments) drawAetherWallEdge(segment.baseX, segment.baseY, wall.direction, { nowMs, pylons: true });
    }

    const visibleAetherBridges = state.activeAetherBridges.filter((bridge) => bridge.endsAt > nowMs);
    for (const bridge of visibleAetherBridges) {
      const from = deps.worldToScreen(bridge.from.x, bridge.from.y, size, halfW, halfH);
      const dx = deps.toroidDelta(bridge.from.x, bridge.to.x, WORLD_WIDTH) * size;
      const dy = deps.toroidDelta(bridge.from.y, bridge.to.y, WORLD_HEIGHT) * size;
      const to = { sx: from.sx + dx, sy: from.sy + dy };
      deps.drawAetherBridgeLane(deps.ctx, from.sx, from.sy, to.sx, to.sy, nowMs, { anchors: true });
    }

    // Landing ground of a selected dock, then frontier supply lines (the 3D path draws
    // client-map-3d-dock-landing-overlay.ts and client-map-3d-frontier-supply-overlay.ts):
    // pale pulsing lines from settled land out to fragile land beyond reach, a ring on the tile it hangs on.
    drawLandingGroundAndSupply2D(deps.ctx, state, {
      tileCenter: (x, y) => deps.worldToScreen(x, y, size, halfW, halfH),
      size,
      viewportWidth: deps.canvas.width,
      viewportHeight: deps.canvas.height,
      ownerColor: deps.effectiveOverlayColor(state.me),
      nowMs,
      tileVisible: (x, y) => effectiveFogDisabled(state) || deps.tileVisibilityStateAt(x, y, state.tiles.get(deps.keyFor(x, y))) === "visible"
    });

    // Bombard impacts, 2D twin of client-map-3d-bombard-fx.ts. Uses wall-clock ms like the 3D layer's performance clock.
    const fxNow = performance.now();
    fxQualityGovernor().recordFrame(fxNow, fxPacedGapMs(drawLoopMinFrameGapMs(isPhoneViewport()))); // adaptive fx quality (fx-quality.ts)
    bombardFx.drain(state, fxNow);
    const tileCenter = (x: number, y: number): { sx: number; sy: number } => deps.worldToScreen(x, y, size, halfW, halfH);
    bombardFx.draw({ ctx: deps.ctx, tileCenter, size, nowMs: fxNow });
    // A Worldbreaker Shot shakes the whole map (the 3D map shakes its camera instead).
    for (const shake of state.sovereignSiegeEngineStrikeShakeQueue.splice(0)) playWorldShake2D(deps.canvas, Date.now() - shake.queuedAt);
    // Crystal abilities and monument effects (client-fx-physics/ability-recipes/).
    drainAbilityFxQueues2D(state, (wx, wy, script) => abilityFx.play(wx, wy, script, fxNow));
    // Siege Battery / Tower / Dread Tower firing on a battle (client-fx-physics/siege-fire-recipes/), from launch on.
    fireSiegeForLaunchedAttacks(state, fxNow);
    drainSiegeFireFxQueue2D(state.siegeBombardFxQueue, { width: WORLD_WIDTH, height: WORLD_HEIGHT }, (wx, wy, script) => abilityFx.play(wx, wy, script, fxNow));
    abilityFx.draw({ ctx: deps.ctx, tileCenter, size, nowMs: fxNow });
  };
};
