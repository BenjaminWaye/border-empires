import { isNetworkResource } from "@border-empires/shared";
import type { TechInfo, Tile } from "../client-types.js";
import { createRetiredProspectCluesLookup } from "../client-prospect-clue/client-prospect-clue.js";
import { drawProspectSignatureOverlay, prospectClueDrawFor } from "../client-prospect-signature-overlay.js";
import { drawLiveOwnershipTint2D } from "./client-map-render-live-ownership-tint.js";
import { settledEdgeMaskForOwner } from "../client-settled-edge-glow/client-settled-edge-glow.js";
import type { ClientState } from "../client-state/client-state.js";
import { collectFrontierClaims } from "../client-frontier-claim-collect/client-frontier-claim-collect.js";
import { drawResourceLensTile2D, resourceLensTileColor } from "../client-resource-lens/client-resource-lens.js";

interface VisibleTerrainDeps {
  ctx: CanvasRenderingContext2D;
  drawForestOverlay: (wx: number, wy: number, px: number, py: number, size: number) => void;
  drawHillsOverlay: (wx: number, wy: number, px: number, py: number, size: number) => void;
  effectiveOverlayColor: (ownerId: string) => string;
  keyFor: (x: number, y: number) => string;
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
}

// The existing lookup retains only the latest tech-array pair and result.
const retiredClues = createRetiredProspectCluesLookup();

// Settled edge masks only change when tiles do, so they're cached per
// tilesRevision instead of re-walking 8 neighbours every frame -- the same
// freshness signal the 3D rebuild uses (tilesRevisionChangedKeys). Bounded by
// the tiles drawn since the last revision; the cap only matters for a long
// pan with no tile updates.
const MAX_CACHED_EDGE_MASKS = 20_000;
const edgeMaskCache = { revision: -1, masks: new Map<string, number>() };
const settledEdgeMaskCached = (key: string, revision: number, compute: () => number): number => {
  if (edgeMaskCache.revision !== revision || edgeMaskCache.masks.size >= MAX_CACHED_EDGE_MASKS) {
    edgeMaskCache.revision = revision;
    edgeMaskCache.masks.clear();
  }
  const cached = edgeMaskCache.masks.get(key);
  if (cached !== undefined) return cached;
  const mask = compute();
  edgeMaskCache.masks.set(key, mask);
  return mask;
};

// While this player's own claim runs, its stripes draw the tile in
// (client-expand-crew-2d.ts, client-claim-stripes.ts), so the tile's current
// tint must not show underneath: an accepted EXPAND is already painted as this
// player's frontier (optimistic state), and an undefended frontier ATTACK's
// target still wears the old owner's hatch. Exactly the claims the 2D crew
// layer draws (crew > 0), so the two never disagree; the 3D map hides the same
// tiles through activeFrontierAttackClaimTargetKeys. Recomputed at most once
// per frame-ish window, not per tile.
const CLAIM_KEYS_TTL_MS = 16;
let claimKeysCache: { at: number; state: unknown; keys: ReadonlySet<string> } | undefined;
const ownClaimingKeys = (state: Parameters<typeof drawVisibleTerrain2D>[1], keyFor: (x: number, y: number) => string, nowMs: number): ReadonlySet<string> => {
  if (claimKeysCache && claimKeysCache.state === state && nowMs - claimKeysCache.at < CLAIM_KEYS_TTL_MS && nowMs >= claimKeysCache.at) return claimKeysCache.keys;
  const keys = new Set<string>();
  if (state.capture || (state.outgoingMusterAttacksByTile?.size ?? 0) > 0) {
    const source = {
      capture: state.capture,
      outgoingMusterAttacksByTile: state.outgoingMusterAttacksByTile ?? new Map(),
      incomingAttacksByTile: new Map(),
      tiles: state.tiles,
      me: state.me ?? "",
      playerColors: new Map()
    } as unknown as Parameters<typeof collectFrontierClaims>[0];
    for (const claim of collectFrontierClaims(source, keyFor, nowMs)) if (claim.crew > 0) keys.add(keyFor(claim.targetX, claim.targetY));
  }
  claimKeysCache = { at: nowMs, state, keys };
  return keys;
};

/** Visible land details, then ownership, then small prospect clues above both. */
export const drawVisibleTerrain2D = (
  deps: VisibleTerrainDeps,
  state: {
    readonly techIds: readonly string[]; readonly techCatalog: readonly TechInfo[]; readonly tiles: ReadonlyMap<string, Tile>; readonly tilesRevision: number; readonly showResourceOverlay?: boolean;
    // This player's own claims (ClientState's fields): their tiles' tint is hidden while they draw in.
    readonly capture?: ClientState["capture"]; readonly outgoingMusterAttacksByTile?: ClientState["outgoingMusterAttacksByTile"]; readonly me?: string;
  },
  tile: Tile,
  wx: number, wy: number, px: number, py: number, size: number
): void => {
  if (!isNetworkResource(tile.resource)) deps.drawForestOverlay(wx, wy, px, py, size);
  deps.drawHillsOverlay(wx, wy, px, py, size);
  // Resources lens: the resource colour replaces territory paint, and tiles without a resource get none.
  const lensColor = resourceLensTileColor(state, tile);
  if (lensColor) drawResourceLensTile2D(deps.ctx, lensColor, px, py, size);
  else if (tile.ownerId && lensColor === undefined && !ownClaimingKeys(state, deps.keyFor, Date.now()).has(deps.keyFor(wx, wy))) {
    const ownerId = tile.ownerId;
    const edgeMask = tile.ownershipState === "SETTLED"
      ? settledEdgeMaskCached(`${ownerId}|${wx},${wy}`, state.tilesRevision, () =>
        settledEdgeMaskForOwner(wx, wy, ownerId, { tiles: state.tiles, keyFor: deps.keyFor, wrapX: deps.wrapX, wrapY: deps.wrapY }))
      : undefined;
    drawLiveOwnershipTint2D(deps.ctx, tile, deps.effectiveOverlayColor(tile.ownerId), wx, wy, px, py, size, Date.now(), edgeMask);
  }
  const clue = prospectClueDrawFor(tile, true, retiredClues(state.techIds, state.techCatalog));
  drawProspectSignatureOverlay(deps.ctx, clue, wx, wy, px, py, size);
};
