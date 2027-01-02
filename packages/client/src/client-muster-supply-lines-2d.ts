import { drawDockLandings2D } from "./client-dock-landing/client-dock-landing-2d.js";
import {
  activeMusterSupplyLines,
  outgoingMusterAttackTransitLines,
  resolveAdvanceMusterFallbackSource,
  type AdvanceMusterFallbackCache,
  type MusterSupplyLine
} from "./client-muster-transit/client-muster-transit.js";
import { drawMusterBadges2D } from "./client-muster-flag-badge/client-muster-flag-badge.js";
import { drawExpandCrews2D } from "./client-expand-crew-2d/client-expand-crew-2d.js";
import { drawInsurgentMarches2D } from "./client-insurgent-march/client-insurgent-march-2d.js";
import { drawRegimentMapMarkers } from "./client-regiments-map/client-regiments-map-canvas.js";
import type { ClientState } from "./client-state/client-state.js";
import { pruneRouteSeenAt, routedSupplyLine, strokeRoutedSupplyLine } from "./client-muster-route-2d/client-muster-route-2d.js";

type WorldToScreen = (x: number, y: number, size: number, halfW: number, halfH: number) => { sx: number; sy: number };

let advanceSrcCache2D: AdvanceMusterFallbackCache;

// 2D-canvas flag → attack front line, one per active muster flag/auto-fire
// fight. 2D-only: the 3D map shows the same attacks with its marching company
// (client-map-3d-muster-transit-sync.ts) and target X instead, which the 2D
// map has no equivalent of, so this line is its only outgoing-attack cue.
// Covers three sources:
//   - a manually-armed muster transit (activeMusterSupplyLines)
//   - a server-fired ADVANCE-mode ATTACK not covered by any tracked flag
//     (state.capture fallback, only for attacks on owned tiles)
//   - ADVANCE/MARCH auto-fire's own mechanical travel-time delay
//     (state.outgoingMusterAttacksByTile), which also covers MARCH's
//     neutral-tile EXPAND fallback that the state.capture path above never
//     draws (EXPAND targets are never "owned" until the claim completes).
export function drawMusterSupplyLines2D(
  state: ClientState,
  keyFor: (x: number, y: number) => string,
  worldToScreen: WorldToScreen,
  ctx: CanvasRenderingContext2D,
  effectiveOverlayColor: (ownerId: string) => string,
  size: number,
  halfW: number,
  halfH: number,
  nowMs: number
): void {
  const lines = activeMusterSupplyLines(state, keyFor);
  const coveredTargetKeys = new Set(lines.map((line) => line.targetKey));
  const captureTargetKey = state.capture ? keyFor(state.capture.target.x, state.capture.target.y) : "";
  const targetOwned = Boolean(state.tiles.get(captureTargetKey)?.ownerId);
  if (state.capture && targetOwned && !coveredTargetKeys.has(captureTargetKey)) {
    const advanceFallback = resolveAdvanceMusterFallbackSource(state, captureTargetKey, state.capture.target, advanceSrcCache2D);
    advanceSrcCache2D = advanceFallback.cache;
    if (advanceFallback.result) {
      lines.push({
        musterX: advanceFallback.result.x,
        musterY: advanceFallback.result.y,
        targetX: state.capture.target.x,
        targetY: state.capture.target.y,
        targetKey: captureTargetKey,
        phase: "locked"
      });
      coveredTargetKeys.add(captureTargetKey);
    }
  }
  lines.push(...outgoingMusterAttackTransitLines(state, Date.now(), coveredTargetKeys));
  for (const line of lines) drawSupplyLine(state, line, worldToScreen, ctx, effectiveOverlayColor(state.me ?? ""), size, halfW, halfH, nowMs);
  pruneRouteSeenAt(new Set(lines.map((line) => line.targetKey)));
}

// Everything muster-related the 2D map draws over the tiles, in one pass:
// the expand crews claiming neutral tiles (client-expand-crew-2d.ts -- this
// player's own EXPANDs as well as a flag's), insurgent companies marching out
// of their camp (client-insurgent-march-2d.ts), the supply lines, then each of
// our flags' progress badge on top (client-muster-flag-badge.ts) so a line
// never crosses the number.
export function drawMusterOverlays2D(
  state: ClientState,
  keyFor: (x: number, y: number) => string,
  worldToScreen: WorldToScreen,
  ctx: CanvasRenderingContext2D,
  effectiveOverlayColor: (ownerId: string) => string,
  size: number,
  halfW: number,
  halfH: number,
  nowMs: number
): void {
  drawExpandCrews2D(state, keyFor, worldToScreen, ctx, effectiveOverlayColor(state.me ?? ""), size, halfW, halfH);
  drawInsurgentMarches2D(ctx, worldToScreen, size, halfW, halfH, { ownerAt: (x, y) => state.tiles.get(keyFor(x, y))?.ownerId });
  drawMusterSupplyLines2D(state, keyFor, worldToScreen, ctx, effectiveOverlayColor, size, halfW, halfH, nowMs);
  // The House's own marching regiments and fresh battles (client-regiments-map/); 3D: createPersistentAlertsFrame + the muster transit overlay.
  drawRegimentMapMarkers(ctx, worldToScreen, size, halfW, halfH, { drawColumns: true, color: effectiveOverlayColor(state.me ?? "") });
  drawDockLandings2D(state, keyFor, worldToScreen, ctx, effectiveOverlayColor, size, halfW, halfH, nowMs);
  drawMusterBadges2D(state, keyFor, worldToScreen, ctx, size, halfW, halfH, nowMs);
}

function drawSupplyLine(
  state: ClientState,
  line: MusterSupplyLine,
  worldToScreen: WorldToScreen,
  ctx: CanvasRenderingContext2D,
  strokeColor: string,
  size: number,
  halfW: number,
  halfH: number,
  nowMs: number
): void {
  const alpha = line.phase === "transit" ? 0.6 + 0.35 * Math.abs(Math.sin(nowMs / 400)) : 0.75;
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = line.phase === "transit" ? 3.5 : 2.5;
  if (line.phase === "transit") ctx.setLineDash([6, 4]);
  // Through a dock and along the sea lane where the company must sail (wall-clock, like the march timers it reads).
  strokeRoutedSupplyLine(routedSupplyLine(state, line, Date.now()), ctx, worldToScreen, strokeColor, size, halfW, halfH);
  ctx.setLineDash([]);
  ctx.restore();
}
