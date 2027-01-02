// AI regiment training (docs/standing-regiments-plan.md §11, Phase 1 defence half).
//
// While regiments are on, an AI House orders TRAIN_REGIMENT at the town or AFC
// nearest a hostile border, so its homes have regiments behind the militia when
// a rival attacks (regiment-battle-attack.ts: regiments waiting at a home within
// 3 tiles of the attacked tile defend it). Rules:
//  - one regiment in training at a time per House (the cadence: one per REGIMENT_TRAIN_MS);
//  - only from manpower above a reserve: the build manpower floor
//    (ai-build-manpower-floor.ts) always, plus the unmet war reserve while the
//    House is not threatened (automation-command-planner-war-reserve.ts), so
//    regiments never starve building or attacking;
//  - only at a home with room (capacity per home, REGIMENT_PLAYER_MAX per House);
//  - only at a home with a hostile House's tile within AI_REGIMENT_HOSTILE_SCAN_RADIUS, or, while a flag waits for
//    regiments to attack with, at the home nearest that flag (its AFC usually lies behind the border);
//  - else a home guard: one regiment for each home, and AI_FLAG_REGIMENTS more while it borders a rival, at the home with
//    the fewest. Six-player playtest round 7 (2026-12-31): no AI House ever trained one, because no rival came within 4
//    tiles of a home before it had taken it, and every flag and town players reached stood empty.
// Runs in the planner worker's preplan step (ai-preplan-command.ts) and emits a
// normal TRAIN_REGIMENT {x, y}; the sim validates it as it does a human's.
// Cost: gates first, then at most AI_REGIMENT_HOME_VIEW_MAX homes x 80 tile reads.
import { REGIMENT_PLAYER_MAX, REGIMENT_SIZE, WORLD_HEIGHT, WORLD_WIDTH, aiWarReserveManpower, wrappedChebyshevDistance } from "@border-empires/shared";

import { aiBuildManpowerFloor } from "../ai-build-manpower-floor.js";
import { AI_FLAG_REGIMENTS, type PlannerRegimentDefence } from "./ai-regiment-defence-view.js";
import type { PlannerPlayerView } from "./planner-world-view.js";

/** Battle radius (3) plus the attacker's adjacent tile. */
export const AI_REGIMENT_HOSTILE_SCAN_RADIUS = 4;

export const AI_REGIMENT_TRAIN_OUTCOMES = [
  "trained",
  "disabled",
  "cooldown",
  "training",
  "house_max",
  "below_reserve",
  "no_room",
  "no_hostile",
  "no_border_home"
] as const;
export type AiRegimentTrainOutcome = (typeof AI_REGIMENT_TRAIN_OUTCOMES)[number];

export type AiRegimentTrainInput = {
  /** Absent while regiments are off (the main thread sends it only then). */
  defence: PlannerRegimentDefence | undefined;
  manpower: number;
  manpowerCapacity?: number | undefined;
  musterStagedManpower?: number | undefined;
  threatened: boolean;
  /** Bordering hostile Houses (allies, truce partners and barbarians already left out). */
  hostilePlayerIds: ReadonlySet<string>;
  ownerAt: (x: number, y: number) => string | undefined;
  /** A recent TRAIN_REGIMENT rejection (ai-rejection-cooldown.ts). */
  coolingDown?: boolean | undefined;
};

export type AiRegimentTrainChoice = { outcome: AiRegimentTrainOutcome; target?: { x: number; y: number } };

/** Manpower the pool must still hold after paying REGIMENT_SIZE. */
export const aiRegimentTrainReserve = (input: Pick<AiRegimentTrainInput, "manpowerCapacity" | "musterStagedManpower" | "threatened">): number => {
  if (input.threatened || typeof input.manpowerCapacity !== "number") return aiBuildManpowerFloor();
  const unmetWarReserve = aiWarReserveManpower(input.manpowerCapacity) - (input.musterStagedManpower ?? 0);
  return Math.max(aiBuildManpowerFloor(), unmetWarReserve);
};

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

/** Chebyshev distance to the nearest hostile tile, ring by ring, or undefined past the radius. */
const nearestHostileDistance = (input: AiRegimentTrainInput, x: number, y: number): number | undefined => {
  for (let ring = 1; ring <= AI_REGIMENT_HOSTILE_SCAN_RADIUS; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const owner = input.ownerAt(wrap(x + dx, WORLD_WIDTH), wrap(y + dy, WORLD_HEIGHT));
        if (owner && input.hostilePlayerIds.has(owner)) return ring;
      }
    }
  }
  return undefined;
};

export const chooseAiRegimentTrain = (input: AiRegimentTrainInput): AiRegimentTrainChoice => {
  const defence = input.defence;
  if (!defence) return { outcome: "disabled" };
  if (input.coolingDown) return { outcome: "cooldown" };
  if (defence.training > 0) return { outcome: "training" };
  if (defence.total >= REGIMENT_PLAYER_MAX) return { outcome: "house_max" };
  if (input.manpower - REGIMENT_SIZE < aiRegimentTrainReserve(input)) return { outcome: "below_reserve" };
  const withRoom = defence.homes.filter((home) => home.count < home.capacity);
  if (withRoom.length === 0) return { outcome: "no_room" };
  let best: { x: number; y: number; distance: number; count: number } | undefined;
  for (const home of input.hostilePlayerIds.size > 0 ? withRoom : []) {
    const distance = nearestHostileDistance(input, home.x, home.y);
    if (distance === undefined) continue;
    // Nearest the border first; then the home with fewest regiments.
    if (!best || distance < best.distance || (distance === best.distance && home.count < best.count)) {
      best = { x: home.x, y: home.y, distance, count: home.count };
    }
  }
  if (!best) {
    for (const flag of defence.flagsWaiting) {
      for (const home of withRoom) {
        const distance = wrappedChebyshevDistance(home.x, home.y, flag.x, flag.y);
        if (!best || distance < best.distance) best = { x: home.x, y: home.y, distance, count: home.count };
      }
    }
  }
  if (!best) {
    const wanted = defence.homes.length + (input.hostilePlayerIds.size > 0 ? AI_FLAG_REGIMENTS : 0);
    if (defence.total >= wanted) return { outcome: input.hostilePlayerIds.size > 0 ? "no_border_home" : "no_hostile" };
    // The view lists AFCs first, so an equal count goes to the home that holds most.
    for (const home of withRoom) if (!best || home.count < best.count) best = { x: home.x, y: home.y, distance: 0, count: home.count };
  }
  if (!best) return { outcome: "no_room" };
  return { outcome: "trained", target: { x: best.x, y: best.y } };
};

/** The preplan input for one AI House from its planner view and the worker's tile cache. */
export const regimentTrainInputFor = (
  player: Pick<PlannerPlayerView, "manpower" | "manpowerCapacity" | "musterStagedManpower" | "hostileNeighbours" | "defenceThreat" | "regimentDefence">,
  tilesByKey: ReadonlyMap<string, { ownerId?: string | null | undefined }>
): AiRegimentTrainInput => {
  const hostilePlayerIds = new Set<string>();
  for (const neighbour of player.hostileNeighbours ?? []) if (!neighbour.overseas) hostilePlayerIds.add(neighbour.playerId);
  for (const id of player.defenceThreat?.threatPlayerIds ?? []) hostilePlayerIds.add(id);
  return {
    defence: player.regimentDefence,
    manpower: player.manpower,
    manpowerCapacity: player.manpowerCapacity,
    musterStagedManpower: player.musterStagedManpower,
    threatened: player.defenceThreat?.threatened === true,
    hostilePlayerIds,
    ownerAt: (x, y) => tilesByKey.get(`${x},${y}`)?.ownerId ?? undefined
  };
};
