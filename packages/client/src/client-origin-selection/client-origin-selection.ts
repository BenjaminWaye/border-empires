import { MAX_SUPPORT_RING_RADIUS, attackCrossesRiver, RIVER_CROSSING_ATTACK_MULT, SIEGE_BATTERY_ATTACK_MULT, WORLD_HEIGHT, WORLD_WIDTH, supportRingCandidates, supportRingRadiusForTier } from "@border-empires/shared";
import { tileSyncDebugEnabled } from "../client-debug/client-debug.js";
import { townHasSupportStructureType } from "../client-support-structures/client-support-structures.js";
import type { SupportTownStructureKey } from "../client-support-structures/client-support-structures.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { isFrontierOriginCutOff } from "../client-tile-menu-status/client-tile-menu-status.js";
import { ownTileSiegeAt } from "../client-muster-siege/client-muster-siege.js";
import { isOwnFlagOnAlliedLand } from "../client-muster-allied-ground/client-muster-allied-ground.js";
import { isDockLandingTargetFrom } from "../client-dock-landing-ground/client-dock-landing-ground.js";

type OriginSelectionDeps = {
  state: ClientState;
  keyFor: (x: number, y: number) => string;
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
};

export const createClientOriginSelection = (deps: OriginSelectionDeps) => {
  const { state, keyFor, wrapX, wrapY } = deps;

  const currentOutpostAttackMult = (): number => {
    let mult = 1;
    for (const tech of state.techCatalog) {
      if (!state.techIds.includes(tech.id)) continue;
      const effectMult = tech.effects?.outpostAttackMult;
      if (typeof effectMult === "number" && effectMult > 0) mult *= effectMult;
    }
    for (const domain of state.domainCatalog) {
      if (!state.domainIds.includes(domain.id)) continue;
      const effectMult = domain.effects?.outpostAttackMult;
      if (typeof effectMult === "number" && effectMult > 0) mult *= effectMult;
    }
    return mult;
  };

  const attackOriginMultiplierForTile = (tile: Tile): number => {
    if (tile.siegeBattery?.ownerId === state.me && tile.siegeBattery.status === "active") {
      return SIEGE_BATTERY_ATTACK_MULT * currentOutpostAttackMult();
    }
    return 1;
  };

  // With `target`, an origin across a river edge from it ranks at its
  // penalised attack (terrain-combat.ts), so a dry neighbour wins a tie but a
  // siege battery across the river can still out-rank it.
  const pickBestOrigin = (candidates: Tile[], target?: { x: number; y: number }): Tile | undefined => {
    let best: Tile | undefined;
    let bestMult = -1;
    for (const candidate of candidates) {
      const riverMult = target && attackCrossesRiver(candidate, target) ? RIVER_CROSSING_ATTACK_MULT : 1;
      const attackMult = attackOriginMultiplierForTile(candidate) * riverMult;
      if (attackMult > bestMult) {
        best = candidate;
        bestMult = attackMult;
      }
    }
    return best;
  };

  // anchorTier is the CANDIDATE's own populationTier (GREAT_CITY/METROPOLIS
  // get a wider, distance-2 ring -- see supportRingRadiusForTier). Omitted
  // for dock anchors (docks never carry a populationTier), which keeps them
  // pinned to the base radius-1 ring.
  const isTownSupportNeighbor = (tx: number, ty: number, sx: number, sy: number, anchorTier?: string): boolean => {
    const dx = Math.min(Math.abs(tx - sx), WORLD_WIDTH - Math.abs(tx - sx));
    const dy = Math.min(Math.abs(ty - sy), WORLD_HEIGHT - Math.abs(ty - sy));
    if (dx === 0 && dy === 0) return false;
    return Math.max(dx, dy) <= supportRingRadiusForTier(anchorTier);
  };

  const isTownSupportHighlightableTile = (tile: Tile | undefined): boolean => {
    if (!tile) return false;
    if (tile.terrain !== "LAND") return false;
    if (tile.dockId) return false;
    return true;
  };

  // Scans outward from `tile` (bounded to MAX_SUPPORT_RING_RADIUS) instead of
  // walking every known tile in state.tiles -- see town-support-ring.ts's doc
  // comment for why an unbounded scan here is exactly the bug class that
  // module exists to prevent. Each candidate town is filtered by ITS OWN
  // tier's radius.
  const supportedOwnedTownsForTile = (tile: Tile): Tile[] =>
    supportRingCandidates(state.tiles, tile.x, tile.y, MAX_SUPPORT_RING_RADIUS)
      .filter(
        ({ tile: candidate, dx, dy }) =>
          candidate.town &&
          candidate.ownerId === state.me &&
          candidate.ownershipState === "SETTLED" &&
          candidate.town.populationTier !== "SETTLEMENT" &&
          Math.max(Math.abs(dx), Math.abs(dy)) <= supportRingRadiusForTier(candidate.town.populationTier)
      )
      .map(({ tile: candidate }) => candidate)
      .sort((a, b) => a.x - b.x || a.y - b.y)
      .slice(0, 1);

  const townHasSupportStructure = (
    town: Tile | undefined,
    structureType: SupportTownStructureKey
  ): boolean => townHasSupportStructureType(state.tiles, town, state.me, structureType);

  // Docks never carry a populationTier, so they stay pinned to the base
  // radius-1 ring (unlike supportedOwnedTownsForTile above).
  const supportedOwnedDocksForTile = (tile: Tile): Tile[] =>
    supportRingCandidates(state.tiles, tile.x, tile.y, 1)
      .filter(({ tile: candidate }) => candidate.dockId && candidate.ownerId === state.me && candidate.ownershipState === "SETTLED")
      .map(({ tile: candidate }) => candidate)
      .sort((a, b) => a.x - b.x || a.y - b.y);

  const hoverTile = (): Tile | undefined => {
    if (!state.hover) return undefined;
    return state.tiles.get(keyFor(state.hover.x, state.hover.y));
  };

  // A neutral neighbor still counts as a usable (optimistic) origin when we
  // already have an EXPAND claim of ours heading toward it -- queued locally
  // and not yet dispatched, dispatched and awaiting server accept, or
  // accepted and running its claim timer. This lets targets be queued behind
  // (chained off) each other before the chain actually resolves. It only
  // ever feeds the `allowOptimisticExpandOrigin` branch below, never the
  // strict origin used for real dispatch, so a command can still only be
  // sent from a tile the player actually holds.
  const hasPendingExpandClaim = (t: Tile): boolean => {
    if (t.ownerId) return false; // only ever true for a neutral tile being claimed via EXPAND
    if (t.optimisticPending === "expand") return true;
    if (
      state.actionInFlight &&
      state.actionCurrent?.actionType === "EXPAND" &&
      state.actionCurrent.x === t.x &&
      state.actionCurrent.y === t.y
    ) {
      return true;
    }
    // actionQueue entries carry no actionType: a still-neutral queued entry
    // can only resolve to EXPAND when it's dispatched (an owned/enemy target
    // there would resolve to ATTACK, already excluded by the ownerId guard
    // above).
    if (state.actionQueue.some((entry) => entry.x === t.x && entry.y === t.y)) return true;
    // A plain adjacent-tile expand click (client-adjacent-expand-claim.ts)
    // enqueues straight into state.waypoint now, not state.actionQueue --
    // it's only promoted into actionQueue/actionCurrent lazily, the next
    // time processActionQueue's topUpFromWaypoint runs (which it skips
    // entirely whenever another action is still actionInFlight). Missing
    // this check meant a tile queued behind an in-flight claim was
    // invisible here until that promotion happened, so the very next
    // click adjacent to it fell through to opening the tile menu instead
    // of chaining -- exactly the flow this function exists to support.
    return state.waypoint.some((entry) => entry.target.x === t.x && entry.target.y === t.y);
  };

  const isAdjacent = (ax: number, ay: number, bx: number, by: number): boolean => {
    const dx = Math.min(Math.abs(ax - bx), WORLD_WIDTH - Math.abs(ax - bx));
    const dy = Math.min(Math.abs(ay - by), WORLD_HEIGHT - Math.abs(ay - by));
    return dx <= 1 && dy <= 1 && (dx !== 0 || dy !== 0);
  };

  const isAdjacentCardinal = (ax: number, ay: number, bx: number, by: number): boolean => {
    const dx = Math.min(Math.abs(ax - bx), WORLD_WIDTH - Math.abs(ax - bx));
    const dy = Math.min(Math.abs(ay - by), WORLD_HEIGHT - Math.abs(ay - by));
    return (dx === 1 && dy === 0) || (dx === 0 && dy === 1);
  };

  const dockDestinationsFor = (dx: number, dy: number): Array<{ x: number; y: number }> => {
    const out: Array<{ x: number; y: number }> = [];
    const seen = new Set<string>();
    for (const pair of state.dockPairs) {
      if (pair.ax === dx && pair.ay === dy) {
        const k = keyFor(pair.bx, pair.by);
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ x: pair.bx, y: pair.by });
        }
      }
      if (pair.bx === dx && pair.by === dy) {
        const k = keyFor(pair.ax, pair.ay);
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ x: pair.ax, y: pair.ay });
        }
      }
    }
    return out;
  };

  // The linked dock and the beaches beside it are always landing ground (the
  // server's beach-landing rule, client-dock-landing-ground.ts); `allowAdjacent`
  // additionally accepts any other land next to the linked dock.
  const isDockLinkedToTarget = (dx: number, dy: number, tx: number, ty: number, allowAdjacent: boolean): boolean => {
    if (isDockLandingTargetFrom(state, dx, dy, tx, ty)) return true;
    return allowAdjacent && dockDestinationsFor(dx, dy).some((d) => isAdjacent(d.x, d.y, tx, ty));
  };

  const pickDockOriginForTarget = (
    tx: number,
    ty: number,
    allowAdjacentToDock = true,
    allowOptimisticExpandOrigin = true
  ): Tile | undefined => {
    const candidates: Tile[] = [];
    for (const t of state.tiles.values()) {
      if (
        t.ownerId !== state.me ||
        t.terrain !== "LAND" ||
        t.fogged ||
        !t.dockId ||
        isFrontierOriginCutOff(t) ||
        (!allowOptimisticExpandOrigin && t.optimisticPending === "expand")
      ) continue;
      if (isDockLinkedToTarget(t.x, t.y, tx, ty, allowAdjacentToDock)) {
        candidates.push(t);
      }
    }
    const result = pickBestOrigin(candidates);
    if (!result && tileSyncDebugEnabled() && state.tiles.get(keyFor(tx, ty))?.dockId) {
      const playerDocks: Array<Record<string, unknown>> = [];
      for (const t of state.tiles.values()) {
        if (t.ownerId === state.me && t.dockId) {
          playerDocks.push({ x: t.x, y: t.y, dockId: t.dockId, ownershipState: t.ownershipState, optimisticPending: t.optimisticPending, cutOff: isFrontierOriginCutOff(t) });
        }
      }
      console.warn("[dock-origin] pickDockOriginForTarget: no origin for dock target", {
        target: { x: tx, y: ty }, allowAdjacentToDock, allowOptimisticExpandOrigin,
        dockPairs: state.dockPairs, playerDocks,
      });
    }
    return result;
  };

  const pickAetherBridgeOriginForTarget = (
    tx: number,
    ty: number,
    allowOptimisticExpandOrigin = true
  ): Tile | undefined => {
    const now = Date.now();
    const candidates: Tile[] = [];
    for (const bridge of state.activeAetherBridges) {
      if (bridge.ownerId !== state.me || bridge.endsAt <= now) continue;
      if (bridge.to.x !== tx || bridge.to.y !== ty) continue;
      const origin = state.tiles.get(keyFor(bridge.from.x, bridge.from.y));
      if (!origin || origin.ownerId !== state.me || origin.fogged) continue;
      if (isFrontierOriginCutOff(origin)) continue;
      if (!allowOptimisticExpandOrigin && origin.optimisticPending === "expand") continue;
      candidates.push(origin);
    }
    return pickBestOrigin(candidates);
  };

  const pickOriginForTarget = (
    tx: number,
    ty: number,
    allowAdjacentToDock = true,
    allowOptimisticExpandOrigin = true
  ): Tile | undefined => {
    const candidates = [
      state.tiles.get(keyFor(wrapX(tx), wrapY(ty - 1))),
      state.tiles.get(keyFor(wrapX(tx + 1), wrapY(ty))),
      state.tiles.get(keyFor(wrapX(tx), wrapY(ty + 1))),
      state.tiles.get(keyFor(wrapX(tx - 1), wrapY(ty))),
      state.tiles.get(keyFor(wrapX(tx - 1), wrapY(ty - 1))),
      state.tiles.get(keyFor(wrapX(tx + 1), wrapY(ty - 1))),
      state.tiles.get(keyFor(wrapX(tx + 1), wrapY(ty + 1))),
      state.tiles.get(keyFor(wrapX(tx - 1), wrapY(ty + 1)))
    ].filter((t): t is Tile => Boolean(t));
    const usable = candidates.filter((t) =>
      t.ownerId === state.me
        ? (allowOptimisticExpandOrigin || t.optimisticPending !== "expand") && !isFrontierOriginCutOff(t)
        : allowOptimisticExpandOrigin && hasPendingExpandClaim(t)
    );
    // A tile an enemy is attacking can't launch anything until that fight
    // resolves (the server answers LOCKED), so prefer any other neighbour.
    // Only when every neighbour is under attack is a besieged one returned:
    // a muster-funded attack is then held until the siege ends
    // (client-queue-muster-dispatch.ts); anything else is refused LOCKED
    // with the "launch tile is under attack" explanation.
    const nowMs = Date.now();
    const target = { x: tx, y: ty };
    const adjacent =
      pickBestOrigin(usable.filter((t) => !ownTileSiegeAt(state, t.x, t.y, nowMs)), target) ?? pickBestOrigin(usable, target);
    if (adjacent) return adjacent;
    // Next, the player's own flag on an ally's land (the server's rule, runtime-frontier-command.ts).
    const alliedFlag = pickBestOrigin(candidates.filter((t) => isOwnFlagOnAlliedLand(state, t)), target);
    if (alliedFlag) return alliedFlag;
    const dockOrigin = pickDockOriginForTarget(tx, ty, allowAdjacentToDock, allowOptimisticExpandOrigin);
    if (dockOrigin) return dockOrigin;
    return pickAetherBridgeOriginForTarget(tx, ty, allowOptimisticExpandOrigin);
  };

  const startingExpansionArrowTargets = (): Array<{ x: number; y: number; dx: number; dy: number }> => {
    if (!state.homeTile) return [];
    if (state.actionInFlight || state.capture || state.actionQueue.length > 0 || state.settleProgressByTile.size > 0) return [];
    const homeKey = keyFor(state.homeTile.x, state.homeTile.y);
    const home = state.tiles.get(homeKey);
    if (!home || home.fogged || home.ownerId !== state.me || home.ownershipState !== "SETTLED") return [];
    for (const tile of state.tiles.values()) {
      if (tile.ownerId !== state.me) continue;
      if (keyFor(tile.x, tile.y) === homeKey) continue;
      if (tile.ownershipState === "FRONTIER" || tile.ownershipState === "SETTLED") return [];
    }

    const dirs = [
      { dx: 0, dy: -1 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
      { dx: -1, dy: -1 },
      { dx: 1, dy: -1 },
      { dx: 1, dy: 1 },
      { dx: -1, dy: 1 }
    ];
    const out: Array<{ x: number; y: number; dx: number; dy: number }> = [];
    for (const dir of dirs) {
      const x = wrapX(state.homeTile.x + dir.dx);
      const y = wrapY(state.homeTile.y + dir.dy);
      const tile = state.tiles.get(keyFor(x, y));
      if (!tile || tile.fogged || tile.terrain !== "LAND" || tile.ownerId) continue;
      if (!pickOriginForTarget(x, y, false)) continue;
      out.push({ x, y, dx: dir.dx, dy: dir.dy });
    }
    return out;
  };

  return {
    isTownSupportNeighbor,
    isTownSupportHighlightableTile,
    supportedOwnedTownsForTile,
    townHasSupportStructure,
    supportedOwnedDocksForTile,
    hoverTile,
    isAdjacent,
    isAdjacentCardinal,
    dockDestinationsFor,
    pickDockOriginForTarget,
    pickAetherBridgeOriginForTarget,
    pickOriginForTarget,
    startingExpansionArrowTargets
  };
};
