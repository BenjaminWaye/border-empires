import { combatSideIsBesieged, landmarkSuperTileAt, findKnownShieldAmount, fortPerimeterSourceVariant, isCaptureHoldActive, hillsDefenseModifiersAt, isCommitOddsEligibleTarget, winChanceForTile, type FrontierCombatPreviewTile } from "@border-empires/shared";
import { collectKnownShieldFlags } from "./client-known-shield-flags.js";
import { besiegedOddsSuffix, townBesiegedFromKnownTiles } from "./client-town-siege/client-town-siege.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments/client-regiments-flag-note.js";
import { regimentTileOdds } from "./client-regiments/client-regiments-march-odds.js";
import type { ClientState } from "./client-state/client-state.js";
import type { MarchServerOdds } from "./client-march-win-chance-preview/client-march-win-chance-preview.js";
import type { Tile } from "./client-types.js";
import type { TileCommit } from "./client-march-budget/client-march-budget.js";

// Workstream F0 (docs/replenishment-update-plan.md): trigger for the
// win-chance map paint. Originally painted the armed target tile + its 8
// neighbors as tinted squares; per later design feedback this now instead
// labels every ENEMY-owned tile the arrow actually crosses (origin ->
// target, Bresenham) with its win-chance percentage, so the player reads
// odds along the whole line, not just at the tip. Called once when the
// March-To target is clicked (client-arrow-gesture-confirm.ts) and again on
// every confirm-sheet slider/preset change (client-arrow-gesture-confirm-
// sheet.ts), passing the currently chosen commitManpower, so the labels are
// slider-live rather than frozen at the target's base cost.
//
// Kept out of client-map-3d.ts and client-action-flow.ts (both already well
// over the repo's 500-line file cap) as its own module — only a single call
// site is added to each, appended onto an existing line rather than a new
// one, so neither file's line count grows (AGENTS.md file-line cap).

const WIN_CHANCE_PAINT_DURATION_MS = 6000;
const MAX_WIN_CHANCE_LABELS = 20;

// Like the sim, an attack on any tile of an AFC/relic site fights the centre (and any fort on it).
const previewTileFor = (aimed: Tile | undefined, state?: Pick<ClientState, "tiles" | "me">): FrontierCombatPreviewTile =>
  previewTileForSite(aimed && state ? landmarkSuperTileAt(state.tiles, aimed.x, aimed.y)?.centre ?? aimed : aimed, state);

const previewTileForSite = (tile: Tile | undefined, state?: Pick<ClientState, "tiles" | "me">): FrontierCombatPreviewTile => ({
  terrain: tile?.terrain,
  ownershipState: tile?.ownershipState ?? undefined,
  dockId: tile?.dockId,
  townType: tile?.townType,
  fortVariant: tile?.fort?.status === "active" ? tile.fort.variant : undefined,
  fortPerimeterVariant:
    tile?.ownerId && tile.ownershipState === "SETTLED" && state
      ? fortPerimeterSourceVariant(tile.ownerId, tile.x, tile.y, (x, y) => state.tiles.get(`${x},${y}`), Date.now(), (x, y) => {
          // Same as the sim: a fort seen only through fog, or held by its captors, projects nothing.
          const fortTile = state.tiles.get(`${x},${y}`);
          return Boolean(fortTile && !fortTile.fogged && !isCaptureHoldActive(fortTile, Date.now()));
        })
      : undefined,
  // A freshly captured FRONTIER tile still holding ground defends (capture-hold).
  captureHoldUntil: tile?.captureHoldUntil,
  // Siege (town-siege.ts): same shared rule the sim rolls with.
  townBesieged: townBesiegedFromKnownTiles(tile, state)
});

/**
 * Bresenham's line algorithm over integer tile coordinates, inclusive of
 * both endpoints — the exact set of tiles the straight attack arrow (see
 * client-map-3d-arrow-overlay.ts / the 2D equivalent) visually crosses on
 * its way from origin to target.
 */
export const tilesAlongLine = (x0: number, y0: number, x1: number, y1: number): { x: number; y: number }[] => {
  const points: { x: number; y: number }[] = [];
  let x = x0, y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    points.push({ x, y });
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return points;
};

/** The target's commitment, plus what the fights on the way get (client-march-budget.ts). */
export type MarchCommit = TileCommit & { byTile?: ReadonlyMap<string, TileCommit> };

/**
 * The commitment that actually scales the odds on `tile`: the chosen one only where the simulation applies it
 * (isCommitOddsEligibleTarget, the same test resolveAttackCombat uses); elsewhere commitment equals the floor,
 * so the shown odds are the rolled ones. The March sheet used to scale every target: an 81% march on a camp
 * tile whose own Launch Attack (and real roll) said 37% (playtest run 6, 2026-12-02, pt-warlord).
 */
const effectiveCommit = (tile: Tile, commit: MarchCommit): TileCommit =>
  commit.byTile?.get(`${tile.x},${tile.y}`) ?? (isCommitOddsEligibleTarget(tile, Date.now()) ? { committedManpower: commit.committedManpower, baseMusterCost: commit.baseMusterCost } : { committedManpower: commit.baseMusterCost, baseMusterCost: commit.baseMusterCost });

/**
 * Client-side win-chance estimate for one enemy tile (the same math as the
 * march arrow's labels). `serverBaseWinChance`, when passed, is the cached
 * server ATTACK_PREVIEW odds and replaces the modifier-less estimate as the
 * base the commit/shield scaling applies to.
 */
export const estimateTileWinChance = (
  state: Pick<ClientState, "tiles" | "me">,
  tile: Tile,
  commit: { committedManpower: number; baseMusterCost: number; strength?: number | undefined },
  serverBaseWinChance?: number
): number =>
  winChanceForTile(previewTileFor(tile, state), {
    knownShieldAmount: tile.ownerId ? findKnownShieldAmount(tile.x, tile.y, tile.ownerId, collectKnownShieldFlags(state.tiles.values())) : 0,
    modifiers: { nowMs: Date.now(), ...hillsDefenseModifiersAt(tile.x, tile.y) },
    ...effectiveCommit(tile, commit),
    ...(serverBaseWinChance != null ? { baseWinChance: serverBaseWinChance } : {}),
    ...regimentTileOdds(state, tile, commit)
  }).winChance;

/**
 * The enemy-owned tiles the origin->target line crosses, the ones the arrow labels: never the player's own
 * origin tile, at most MAX_WIN_CHANCE_LABELS of them.
 */
export const enemyTilesAlongLine = (
  state: Pick<ClientState, "tiles" | "me">,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  keyFor: (x: number, y: number) => string
): { x: number; y: number; tile: Tile }[] => {
  const found: { x: number; y: number; tile: Tile }[] = [];
  for (const { x, y } of tilesAlongLine(originX, originY, targetX, targetY)) {
    if (x === originX && y === originY) continue; // never label the player's own flag tile
    if (found.length >= MAX_WIN_CHANCE_LABELS) break;
    const tile = state.tiles.get(keyFor(x, y));
    if (!tile?.ownerId || tile.ownerId === state.me) continue; // only enemy-owned tiles the arrow crosses
    found.push({ x, y, tile });
  }
  return found;
};

type WinChanceEntry = { x: number; y: number; winChance: number; color: string };

/** The cached server base win chance (before commit/shield scaling) for attacking tile (x, y), if one has arrived. */
export type ServerWinChanceAt = (x: number, y: number) => number | undefined;

/**
 * The "XX%" label data for every enemy-owned tile the origin->target line
 * crosses (never the player's own origin tile), scored against `commit` when
 * passed -- see triggerWinChancePaintOnMarchArm. `serverWinChanceAt` gives
 * the cached server ATTACK_PREVIEW odds for a tile on the line
 * (client-march-win-chance-preview.ts), which carry both sides' tech,
 * weapons factories and war industry; a tile without one falls back to the
 * modifier-less client estimate. Only the target used to get server odds, so a
 * tile on the way read e.g. 37% while the player's real odds were far higher
 * (Android playtest 2026-12-07).
 * Pure: shared by the map paint and the March To sheet's live win-chance line.
 */
export const winChanceEntriesAlongLine = (
  state: Pick<ClientState, "tiles" | "me">,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  keyFor: (x: number, y: number) => string,
  commit?: MarchCommit,
  serverWinChanceAt?: ServerWinChanceAt
): WinChanceEntry[] => {
  const entries: WinChanceEntry[] = [];
  // F3: the same client-known shield flags the shield-area overlay uses
  // (client-known-shield-flags.ts) -- never a hidden/predicted defender
  // shield, only whatever's currently in state.tiles.
  const knownShieldFlags = collectKnownShieldFlags(state.tiles.values());
  for (const { x, y, tile } of enemyTilesAlongLine(state, originX, originY, targetX, targetY, keyFor)) {
    const knownShieldAmount = findKnownShieldAmount(x, y, tile.ownerId, knownShieldFlags);
    const serverBase = serverWinChanceAt?.(x, y);
    const { winChance, color } = winChanceForTile(previewTileFor(tile, state), {
      knownShieldAmount,
      modifiers: { nowMs: Date.now(), ...hillsDefenseModifiersAt(x, y) },
      ...(commit ? effectiveCommit(tile, commit) : {}),
      ...(serverBase != null ? { baseWinChance: serverBase } : {}),
      ...regimentTileOdds(state, tile, commit)
    });
    entries.push({ x, y, winChance, color });
  }
  return entries;
};

/**
 * Computes and stashes state.winChancePaint: a "XX%" label for every
 * enemy-owned tile the origin->target line crosses (the player's own origin
 * tile is never labeled). No-op when vis is "unexplored" (nothing known to
 * label) or origin===target.
 *
 * `commit`, when passed, scores the target against that commitManpower over its own base
 * muster cost and each tile on the way against its share (`byTile`), the
 * confirm sheet's slider-live recompute, instead of each tile's own "just enough"
 * default (commit === base, i.e. no boost/penalty) used when omitted.
 */
export const triggerWinChancePaintOnMarchArm = (
  state: Pick<ClientState, "tiles" | "winChancePaint" | "me">,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  vis: "visible" | "fogged" | "unexplored",
  keyFor: (x: number, y: number) => string,
  nowMs: number,
  commit?: MarchCommit,
  serverWinChanceAt?: ServerWinChanceAt
): void => {
  if (vis === "unexplored" || (targetX === originX && targetY === originY)) return;
  const entries = winChanceEntriesAlongLine(state, originX, originY, targetX, targetY, keyFor, commit, serverWinChanceAt);
  state.winChancePaint = { targetX, targetY, expiresAt: nowMs + WIN_CHANCE_PAINT_DURATION_MS, entries };
};

/**
 * The March To sheet's live info line: the win chance at the march target at
 * the chosen commitment. Only the target is scored -- the route the march
 * actually walks isn't known here, and tiles on the way get their own share
 * (client-march-budget.ts), so the arrow's labels cover those.
 * `serverOdds` is the cached march ATTACK_PREVIEW (marchPreviewServerOdds).
 */
export const describeMarchWinChance = (
  state: Pick<ClientState, "tiles" | "me">,
  target: { x: number; y: number },
  keyFor: (x: number, y: number) => string,
  commit: { committedManpower: number; baseMusterCost: number; strength?: number | undefined },
  serverOdds?: MarchServerOdds
): string => {
  const tile = state.tiles.get(keyFor(target.x, target.y));
  if (!tile?.ownerId || tile.ownerId === state.me) return "The target isn't enemy-held — win chances show on enemy tiles along the arrow";
  const winChance = Math.round(estimateTileWinChance(state, tile, commit, serverOdds?.winChance) * 100);
  // The "Besieged" tag follows whichever odds are shown: the server's breakdown
  // when its odds are used, else the shared rule over the known tiles.
  const besieged = serverOdds ? combatSideIsBesieged(serverOdds.defender) : townBesiegedFromKnownTiles(tile, state);
  // A flag of regiments commits no manpower: the sheet's note says which regiments go.
  const effort = flagsFillFromRegimentsOnly()
    ? ""
    : isCommitOddsEligibleTarget(tile, Date.now())
      ? ` · ${commit.committedManpower} manpower spent, win or lose`
      : " · extra manpower doesn't change the odds here";
  return `Win chance ${winChance}%${besiegedOddsSuffix(besieged)} at (${target.x}, ${target.y})${effort}`;
};
