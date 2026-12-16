import { WORLD_HEIGHT, WORLD_WIDTH, isDockLandingTile, terrainAt } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import { clamp01, clampLocal, marineKitFor, stopOffsetFor, type MarinePose } from "../client-map-3d-popup-marine/popup-marine-timeline.js";

export type LandingPoint = { x: number; z: number };
/** Route and positions are relative to the destination tile's centre. */
export type DockLanding = {
  startAt: number;
  inwardX: number;
  inwardZ: number;
  route: readonly LandingPoint[];
  /** Voyage time; scales with route length so far crossings read as a long sail. */
  sailMs: number;
  /** When the marines reach the firing line: sail + ramp + unloading. */
  approachMs: number;
};
/** Shortest voyage, for a dock pair that is close together. */
export const SAIL_MS = 3000;
const MAX_SAIL_MS = 8000;
const SAIL_MS_PER_TILE = 100;
export const RAMP_MS = 500;
// Ramp-down plus the walk ashore keeps its original length however far the ship sailed.
export const UNLOAD_MS = 1600;
export const sailMsForRoute = (route: readonly LandingPoint[]): number => {
  let tiles = 0;
  for (let i = 1; i < route.length; i++) tiles += Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.z - route[i - 1]!.z);
  return Math.min(MAX_SAIL_MS, Math.max(SAIL_MS, Math.round(SAIL_MS + tiles * SAIL_MS_PER_TILE)));
};
const BERTH_DISTANCE = 0.72;

/**
 * Require a real linked-dock crossing; attacking a dock over land is ordinary
 * combat. A crossing lands on the linked dock or on a beach beside it
 * (packages/shared dock-landing), for ATTACK and EXPAND alike.
 */
export function dockLandingFor(
  state: Pick<ClientState, "dockPairs" | "tiles">,
  srcX: number, srcY: number, targetX: number, targetY: number, startAt: number
): DockLanding | undefined {
  const dx = toroidDelta(srcX, targetX, WORLD_WIDTH);
  const dz = toroidDelta(srcY, targetY, WORLD_HEIGHT);
  if (Math.max(Math.abs(dx), Math.abs(dz)) <= 1) return undefined;
  const terrainOf = (x: number, y: number): string => {
    const wx = ((x % WORLD_WIDTH) + WORLD_WIDTH) % WORLD_WIDTH;
    const wy = ((y % WORLD_HEIGHT) + WORLD_HEIGHT) % WORLD_HEIGHT;
    return state.tiles.get(`${wx},${wy}`)?.terrain ?? terrainAt(wx, wy);
  };
  const sea = (x: number, y: number): boolean => {
    const terrain = terrainOf(x, y);
    return terrain === "SEA" || terrain === "COASTAL_SEA";
  };
  // Far ends of this dock's links, each with its sea lane oriented outbound.
  const linked = (state.dockPairs ?? []).flatMap((p) =>
    p.ax === srcX && p.ay === srcY ? [{ x: p.bx, y: p.by, route: p.route ?? [] }]
      : p.bx === srcX && p.by === srcY ? [{ x: p.ax, y: p.ay, route: [...(p.route ?? [])].reverse() }] : []);
  // The dock itself first, so a dock target never resolves to a neighbour's beach.
  const dock = linked.find((d) => d.x === targetX && d.y === targetY)
    ?? linked.find((d) => isDockLandingTile(d.x, d.y, targetX, targetY, terrainOf));
  if (!dock) return undefined;
  const onBeach = dock.x !== targetX || dock.y !== targetY;
  const pairRoute = dock.route;
  const route = onBeach ? pairRoute.filter((p) => (p.x !== dock.x || p.y !== dock.y) && (p.x !== targetX || p.y !== targetY)) : pairRoute;
  const cardinal = [{ x: targetX, y: targetY + 1 }, { x: targetX + 1, y: targetY },
    { x: targetX, y: targetY - 1 }, { x: targetX - 1, y: targetY }].filter((p) => sea(p.x, p.y));
  // Do not draw a fabricated straight route over islands. Older payloads
  // without a sea path get just the final approach from a known sea neighbour.
  // Server waypoints already encode the frozen world's sea. Do not filter
  // them through procedural client terrain, which may disagree with it.
  const lastSea = [...route].reverse().find((p) => p.x !== targetX || p.y !== targetY);
  // A beach is approached from its own water, the side nearest the end of the sea lane.
  const nearLast = (p: { x: number; y: number }): number => lastSea
    ? Math.hypot(toroidDelta(lastSea.x, p.x, WORLD_WIDTH), toroidDelta(lastSea.y, p.y, WORLD_HEIGHT)) : 0;
  const shore = onBeach
    ? [...cardinal].sort((a, b) => nearLast(a) - nearLast(b))[0]
    : lastSea ?? cardinal[0];
  if (!shore) return undefined;
  const seaRoute = onBeach && (!lastSea || lastSea.x !== shore.x || lastSea.y !== shore.y) ? [...route, shore] : route;
  const sx = toroidDelta(targetX, shore.x, WORLD_WIDTH);
  const sz = toroidDelta(targetY, shore.y, WORLD_HEIGHT);
  const length = Math.hypot(sx, sz);
  const inwardX = -sx / length;
  const inwardZ = -sz / length;
  // Beach beside the pier, keeping the bow clear of the dock's centre; an
  // open beach has no pier, so the carrier runs straight up onto it.
  const berthDistance = Math.max(BERTH_DISTANCE, length - 0.28);
  const side = onBeach ? 0 : 0.45;
  const berth = { x: -inwardX * berthDistance + inwardZ * side,
    z: -inwardZ * berthDistance - inwardX * side };
  // Unwrap backwards from the landing so a route crossing the world seam
  // stays continuous and ends at the correct beach.
  const points: LandingPoint[] = [];
  let x = targetX; let y = targetY; let px = 0; let pz = 0;
  for (let i = seaRoute.length - 1; i >= 0; i--) {
    const p = seaRoute[i]!;
    px += toroidDelta(x, p.x, WORLD_WIDTH);
    pz += toroidDelta(y, p.y, WORLD_HEIGHT);
    points.push({ x: px, z: pz }); x = p.x; y = p.y;
  }
  points.reverse();
  if (points.length === 0) points.push({ x: sx, z: sz });
  points.push(berth);
  const sailMs = sailMsForRoute(points);
  return { startAt, inwardX, inwardZ, route: points, sailMs, approachMs: sailMs + RAMP_MS + UNLOAD_MS };
}

/** Shortest sail kept when a landing is squeezed into a short window. */
const MIN_FITTED_SAIL_MS = 400;
/**
 * An EXPAND has no resolved battle to carry the carrier past its claim, so a
 * long voyage would vanish mid-sea when the claim lands. Sail faster instead,
 * so the marines are ashore by the time the claim resolves.
 */
export function fitLandingWithin(landing: DockLanding, windowMs: number): DockLanding {
  if (landing.approachMs <= windowMs) return landing;
  const sailMs = Math.max(MIN_FITTED_SAIL_MS, Math.round(windowMs - RAMP_MS - UNLOAD_MS));
  return { ...landing, sailMs, approachMs: sailMs + RAMP_MS + UNLOAD_MS };
}

export function landingCarrierPose(landing: DockLanding, nowMs: number): LandingPoint & { yaw: number; rampOpen: number } {
  const t = clamp01((nowMs - landing.startAt) / landing.sailMs);
  const route = landing.route;
  const lengths = route.slice(1).map((p, i) => Math.hypot(p.x - route[i]!.x, p.z - route[i]!.z));
  let remaining = lengths.reduce((sum, length) => sum + length, 0) * t;
  let a = route[0]!; let b = route[route.length - 1]!;
  let mix = 1;
  for (let i = 0; i < lengths.length; i++) {
    a = route[i]!; b = route[i + 1]!;
    const length = lengths[i]!;
    if (remaining <= length || i === lengths.length - 1) { mix = length > 0 ? clamp01(remaining / length) : 1; break; }
    remaining -= length;
  }
  return { x: a.x + (b.x - a.x) * mix, z: a.z + (b.z - a.z) * mix,
    yaw: t >= 1 ? Math.atan2(landing.inwardX, landing.inwardZ) : Math.atan2(b.x - a.x, b.z - a.z),
    rampOpen: clamp01((nowMs - landing.startAt - landing.sailMs) / RAMP_MS) };
}

/** Walk from the cargo bay in two files, fan out, then join the existing firing line. */
export function landingMarinePose(base: MarinePose, landing: DockLanding | undefined, index: number, nowMs: number, hashSeed = 0): MarinePose {
  if (!landing) return base;
  const elapsed = nowMs - landing.startAt;
  if (elapsed >= landing.approachMs) return base;
  const departAt = landing.sailMs + RAMP_MS + Math.floor(index / 2) * 180;
  const t = clamp01((elapsed - departAt) / (landing.approachMs - departAt));
  const lane = (index % 2 === 0 ? -1 : 1) * 0.055;
  const berth = landing.route[landing.route.length - 1]!;
  const fromX = berth.x + landing.inwardX * 0.19 - landing.inwardZ * lane;
  const fromZ = berth.z + landing.inwardZ * 0.19 + landing.inwardX * lane;
  if (elapsed < departAt) return { ...base, scale: 0, flash: 0 };
  const kit = marineKitFor(hashSeed, 0, index);
  const firingX = clampLocal(-landing.inwardZ * kit.perpPos - landing.inwardX * stopOffsetFor(kit));
  const firingZ = clampLocal(landing.inwardX * kit.perpPos - landing.inwardZ * stopOffsetFor(kit));
  // Stay inside the two ramp lanes until reaching sand; only then fan out.
  const exitX = berth.x + landing.inwardX * 0.56 - landing.inwardZ * lane;
  const exitZ = berth.z + landing.inwardZ * 0.56 + landing.inwardX * lane;
  const rampT = clamp01(t / 0.55);
  const shoreT = clamp01((t - 0.55) / 0.45);
  const localX = t < 0.55 ? fromX * (1 - rampT) + exitX * rampT : exitX * (1 - shoreT) + firingX * shoreT;
  const localZ = t < 0.55 ? fromZ * (1 - rampT) + exitZ * rampT : exitZ * (1 - shoreT) + firingZ * shoreT;
  const alongRamp = (localX - berth.x) * landing.inwardX + (localZ - berth.z) * landing.inwardZ;
  return { ...base, localX, localZ, localY: clamp01((0.54 - alongRamp) / 0.24) * 0.055, scale: 1, flash: 0,
    stance: t < 1 ? "run" : base.stance,
    yaw: t < 0.55 ? Math.atan2(landing.inwardX, landing.inwardZ) : Math.atan2(firingX - exitX, firingZ - exitZ) };
}

/** The battle axes must point inland, regardless of the remote departure dock. */
export function landingBattleSource(landing: DockLanding | undefined, targetX: number, targetZ: number, srcX: number, srcZ: number): LandingPoint {
  return landing ? { x: targetX - landing.inwardX, z: targetZ - landing.inwardZ } : { x: srcX, z: srcZ };
}

/** A moving vessel, unlike a route polyline, needs its own nearest world copy. */
export function landingCarrierScenePoint(targetX: number, targetZ: number, pose: LandingPoint): LandingPoint {
  const centered = (value: number, size: number): number => ((value + size / 2) % size + size) % size - size / 2;
  return { x: centered(targetX + pose.x, WORLD_WIDTH), z: centered(targetZ + pose.z, WORLD_HEIGHT) };
}
