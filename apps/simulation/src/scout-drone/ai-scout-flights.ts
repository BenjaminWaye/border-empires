import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { MANPOWER_REFILL_WINDOW_MS, SCOUT_DRONE_MAX_CHARGES, SCOUT_DRONE_MAX_LEG_TILES, aiEnvoyHash, liveScoutChargeSpends, nextManpowerRefillAtMs } from "@border-empires/shared";
import type { CommandEnvelope } from "@border-empires/sim-protocol";

// AI Houses fly scout drones too (owner decision 2026-12-27, with first contact from a House that sees you first:
// an AI saw one tile past its border, so none ever saw a newcomer). Once per turn, at the House's own manpower
// refill, it sends one drone through the same EXPLORE a player sends: same AFC, charges, range, alerts and rewards.
// The route goes out past its border and along an arc, picked where the most ground is still unexplored to it; it
// knows nothing else about what is out there. With nothing left unexplored it keeps watch, a new direction each turn.
//
// Cheap by design (docs/agents/ai-guardrails.md): at most one House plans per tick, about a thousand set lookups.
// Not persisted: a restart lets each House fly again, within its saved charges.

/** Stops, so charges, per flight. A charge refills in one turn, so this leaves the rest for whatever comes up. */
export const AI_SCOUT_STOPS = 4;
/** Open tiles between stops: just inside a leg's limit, so rounding never cuts a leg short. */
const LEG = SCOUT_DRONE_MAX_LEG_TILES - 3;
const DIRECTIONS = 16;
/** How far from its AFC a House's own border is looked for. */
const MAX_BORDER_TILES = 60;
const MAX_TRIES = 3;
/** After a start, before the first flight: the world is still loading. The Houses then go one by one, not all at once. */
export const AI_SCOUT_START_DELAY_MS = 60_000;
export const AI_SCOUT_START_GAP_MS = 15_000;

export const AI_SCOUT_OUTCOMES = ["launched", "no_afc", "no_charges", "already_out", "refused"] as const;
type AiScoutOutcome = (typeof AI_SCOUT_OUTCOMES)[number];
const totals: Record<AiScoutOutcome, number> = { launched: 0, no_afc: 0, no_charges: 0, already_out: 0, refused: 0 };

/** Lines for /metrics; monotonic across a runtime rebuild. */
export const renderAiScoutFlightPrometheusLines = (): string[] => [
  "# TYPE sim_ai_scout_flight_total counter",
  ...AI_SCOUT_OUTCOMES.map((outcome) => `sim_ai_scout_flight_total{outcome="${outcome}"} ${totals[outcome]}`)
];

type Point = { x: number; y: number };

export type AiScoutFlightsDeps = {
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly players: () => ReadonlyMap<string, DomainPlayer>;
  readonly afcTileKeys: (playerId: string) => Iterable<string>;
  readonly isExplored?: (playerId: string, x: number, y: number) => boolean;
  /** The player's own EXPLORE handler. */
  readonly explore: (command: CommandEnvelope) => void;
  readonly isFlying: (playerId: string) => boolean;
};

const wrap = (v: number, size: number): number => ((Math.round(v) % size) + size) % size;

/** Every route worth considering from `afc`, the one over the most unexplored ground first; ties turn with `turn`. */
export const aiScoutRoutes = (playerId: string, afc: Point, turn: number, deps: Pick<AiScoutFlightsDeps, "worldWidth" | "worldHeight" | "tiles" | "isExplored">, stopCount = AI_SCOUT_STOPS): Point[][] => {
  const at = (radius: number, angle: number): Point => ({
    x: wrap(afc.x + Math.cos(angle) * radius, deps.worldWidth),
    y: wrap(afc.y + Math.sin(angle) * radius, deps.worldHeight)
  });
  const routes: Array<{ stops: Point[]; unexplored: number; tie: number }> = [];
  for (let direction = 0; direction < DIRECTIONS; direction += 1) {
    const angle = (direction / DIRECTIONS) * Math.PI * 2;
    let border = 0;
    for (let radius = 1; radius <= MAX_BORDER_TILES; radius += 1) {
      const tile = at(radius, angle);
      if (deps.tiles().get(`${tile.x},${tile.y}`)?.ownerId === playerId) border = radius;
    }
    const far = border + LEG * 2;
    for (const side of [1, -1]) {
      // Out one leg, out another, then along the arc; `path` holds [radius, angle] at each stop.
      const path: Array<[number, number]> = [[border + LEG, angle], [far, angle]];
      while (path.length < stopCount) path.push([far, angle + (side * LEG * (path.length - 1)) / far]);
      path.length = Math.min(path.length, stopCount);
      let unexplored = 0;
      let [fromRadius, fromAngle]: [number, number] = [border, angle];
      for (const [radius, turnTo] of path) {
        for (let step = 1; step <= LEG; step += 1) {
          const tile = at(fromRadius + ((radius - fromRadius) * step) / LEG, fromAngle + ((turnTo - fromAngle) * step) / LEG);
          if (!deps.isExplored?.(playerId, tile.x, tile.y)) unexplored += 1;
        }
        [fromRadius, fromAngle] = [radius, turnTo];
      }
      routes.push({ stops: path.map(([radius, turnTo]) => at(radius, turnTo)), unexplored, tie: (routes.length + turn * 5) % (DIRECTIONS * 2) });
    }
  }
  return routes.sort((a, b) => b.unexplored - a.unexplored || a.tie - b.tie).map((route) => route.stops);
};

export const createAiScoutFlights = (deps: AiScoutFlightsDeps): { tick: (nowMs: number) => void } => {
  /** When each AI House flies next: one entry per AI player. */
  const dueAt = new Map<string, number>();

  const fly = (player: DomainPlayer, nowMs: number): AiScoutOutcome => {
    if (deps.isFlying(player.id)) return "already_out";
    const afc = [...deps.afcTileKeys(player.id)].map((key) => deps.tiles().get(key)).find((tile) => tile?.afc?.status === "active");
    if (!afc) return "no_afc";
    const charges = SCOUT_DRONE_MAX_CHARGES - liveScoutChargeSpends(player.scoutChargeSpends ?? [], nowMs).length;
    if (charges <= 0) return "no_charges";
    const turn = aiEnvoyHash(player.id) + Math.floor(nowMs / MANPOWER_REFILL_WINDOW_MS);
    const routes = aiScoutRoutes(player.id, afc, turn, deps, Math.min(AI_SCOUT_STOPS, charges)).slice(0, MAX_TRIES);
    for (const [index, stops] of routes.entries()) {
      deps.explore({
        commandId: `ai-scout:${player.id}:${nowMs}:${index}`,
        sessionId: "ai-runtime:scout",
        playerId: player.id,
        clientSeq: 0,
        issuedAt: nowMs,
        type: "EXPLORE",
        payloadJson: JSON.stringify({ ...stops[0], waypoints: stops })
      });
      if (deps.isFlying(player.id)) return "launched";
    }
    return "refused";
  };

  return {
    tick: (nowMs) => {
      if (!deps.isExplored) return;
      for (const player of deps.players().values()) {
        // Insurgents and Planetary Defense are not Houses, and carry no AI flag.
        if (player.isAi !== true) continue;
        const due = dueAt.get(player.id);
        if (due === undefined) {
          dueAt.set(player.id, nowMs + AI_SCOUT_START_DELAY_MS + dueAt.size * AI_SCOUT_START_GAP_MS);
          continue;
        }
        if (nowMs < due) continue;
        dueAt.set(player.id, nextManpowerRefillAtMs(player.id, nowMs));
        totals[fly(player, nowMs)] += 1;
        return;
      }
    }
  };
};
