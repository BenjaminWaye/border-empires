// The planned scout route on the 2D canvas: the flat counterpart of the true-3D beads and numbers
// (client-map-3d-scout-drone-plan-overlay.ts). A dashed line from the launch through each stop, a fainter one
// home, a numbered disc on every stop, and a thin outer ring where the tap was past the leg's range. Without it
// a player on the 2D map planned blind (fast playtest run 3, pt-oldphone). Drawn from drawRouteOverlays2D,
// only with true 3D off. The leg under the pointer stays 3D-only: a phone, where 2D is the usual map, has none.
import { scoutDroneStepIndexAt } from "@border-empires/shared";
import { flyingScoutDrone, scoutPlanPreview, type ScoutPlanState } from "../client-scout-drone/client-scout-drone-plan.js";

type Point = { x: number; y: number };
type Project = (wx: number, wy: number) => { sx: number; sy: number };
export type ScoutPlanRoute2D = { outbound: Point[]; home: Point[]; stops: Array<Point & { n: number; clamped: boolean }> };

const CYAN = "#4fd8ff";
const CYAN_DIM = "#2a7f99";
const INK = "#06222c";
const EMPTY: ScoutPlanRoute2D = { outbound: [], home: [], stops: [] };

let cache: { key: string; route: ScoutPlanRoute2D } | undefined;

/** The route to draw for the plan open now; worked out again only when the plan, the map or the drone's step changes. */
export const scoutPlanRoute2D = (state: ScoutPlanState, nowMs: number): ScoutPlanRoute2D => {
  const plan = state.scoutDronePicking;
  if (!plan.active || plan.stops.length === 0) return EMPTY;
  const flying = flyingScoutDrone(state, nowMs);
  const flyingKey = flying ? `${flying.launchedAt}:${flying.landsAt}:${scoutDroneStepIndexAt(flying, nowMs)}` : "";
  const key = `${plan.stops.map((s) => `${s.x},${s.y}`).join(";")}|${state.tilesRevision}|${state.serverReachRevision}|${flyingKey}|${state.me}|${state.allies.join(",")}`;
  if (cache?.key === key) return cache.route;
  const preview = scoutPlanPreview(state, plan.stops, nowMs);
  // Stops added to a drone in the air continue its numbering, as in 3D.
  const before = flying?.waypoints?.length ?? 0;
  const route = preview
    ? {
        outbound: [preview.launch, ...preview.route.legs.flatMap((leg) => leg.tiles)],
        home: preview.flight ? preview.flight.steps.slice(preview.flight.turnIndex) : [],
        stops: preview.route.legs.map((leg, i) => ({ x: leg.end.x, y: leg.end.y, n: before + i + 1, clamped: leg.clamped }))
      }
    : EMPTY;
  cache = { key, route };
  return route;
};

const strokePath = (ctx: CanvasRenderingContext2D, path: readonly Point[], project: Project, size: number, color: string, width: number): void => {
  if (path.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  let prev: { sx: number; sy: number } | undefined;
  for (const tile of path) {
    const at = project(tile.x, tile.y);
    // A segment that jumps across the wrap seam on screen is skipped, not drawn across the view.
    if (!prev || Math.hypot(at.sx - prev.sx, at.sy - prev.sy) > size * 3) ctx.moveTo(at.sx, at.sy);
    else ctx.lineTo(at.sx, at.sy);
    prev = at;
  }
  ctx.stroke();
};

/** Returns how many stops it drew. */
export const drawScoutPlan2D = (ctx: CanvasRenderingContext2D, state: ScoutPlanState, project: Project, size: number, nowMs: number): number => {
  const { outbound, home, stops } = scoutPlanRoute2D(state, nowMs);
  if (stops.length === 0) return 0;
  ctx.save();
  ctx.setLineDash([Math.max(3, size * 0.3), Math.max(2, size * 0.2)]);
  ctx.globalAlpha = 0.75;
  strokePath(ctx, home, project, size, CYAN_DIM, Math.max(1.5, size * 0.06));
  ctx.globalAlpha = 0.95;
  strokePath(ctx, outbound, project, size, CYAN, Math.max(2, size * 0.09));
  ctx.setLineDash([]);
  // Readable at any zoom: never smaller than a small map label.
  const radius = Math.max(9, Math.min(16, size * 0.42));
  ctx.font = `700 ${Math.round(radius * 1.25)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const stop of stops) {
    const { sx, sy } = project(stop.x, stop.y);
    if (stop.clamped) {
      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = CYAN;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(String(stop.n), sx, sy + 0.5);
  }
  ctx.restore();
  return stops.length;
};
