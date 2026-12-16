import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { AFC_LANDING_GUARANTEED_REACH_RADIUS, DOCK_REACH_RADIUS, reachSetForPlayer, isInReach, type ReachAnchor } from "@border-empires/shared";
import type { DockRouteDefinition } from "../dock-network/dock-network.js";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";

/**
 * Pure reach-anchor helpers extracted out of runtime.ts (Stage 2 of the
 * god-class breakup plan). These are read-mostly query/diff functions over
 * `this.tiles` and a few adjacency indexes — see each function's doc
 * comment (carried over verbatim from the private methods they replace) for
 * the domain rules. `applyReachAnchorActivation` / `applyReachAnchorDeactivation`
 * deliberately stay on SimulationRuntime: they mutate `this.reachBorder` and
 * call `this.replaceTileState`, which is tightly coupled to other spine
 * state (economy/index caches, event emission) and too risky to peel off
 * here.
 */

// Barbarian territory is environment, not a bordered empire: it contributes no
// reach anchors (see runtime-reach-border-apply.ts's module doc and the
// "they hold no reach anchors" note in runtime-frontier-command.ts). Without
// this, a barbarian that captured a player's town/dock (barb tiles go SETTLED
// the instant they win, and keep the structure) became a real TOWN/DOCK
// anchor for `barbarian-1`, and a fresh spawn nearby lost every contested
// reach tile to it -- the barbarian "defended" ground it should never own.
const isBarbarianOwner = (ownerId: string | undefined): boolean => ownerId?.startsWith("barbarian-") === true;

// A spawn/respawn-landed AFC its lander still holds keeps its 3x3 footprint
// whatever rival reach covers it (ReachAnchor.guaranteedRadius). A captured
// AFC carries no landedAt (capturedAfc strips it), so a capture never gets to
// strip a defender's surrounding ground this way.
const landedAfcGuarantee = (tile: DomainTileState): Pick<ReachAnchor, "guaranteedRadius"> =>
  tile.afc?.landedAt !== undefined && tile.afc.ownerId === tile.ownerId ? { guaranteedRadius: AFC_LANDING_GUARANTEED_REACH_RADIUS } : {};

// A garrisoned relic's whole 3x3 site is its holder's (the super tile mirrors
// ownership), so its reach covers the site outright even inside a rival's live
// reach; otherwise a relic garrisoned there would leave its own footprint
// "Inside <rival> Reach". Its reach never extends past the site.
const relicSiteGuarantee = (tile: DomainTileState): Pick<ReachAnchor, "guaranteedRadius"> =>
  tile.naturalWonder && !tile.dockId ? { guaranteedRadius: DOCK_REACH_RADIUS } : {};

export interface GatherReachAnchorsDeps {
  players?: ReadonlyMap<string, DomainPlayer>;
  playerSummaries: ReadonlyMap<string, PlayerRuntimeSummary>;
  tiles: ReadonlyMap<string, DomainTileState>;
  activeRelayBeaconsByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  docks: readonly DockRouteDefinition[];
  tileSettledAtByKey: ReadonlyMap<string, number>;
  now: number;
}

// Every reach anchor world-wide, right now: every player's town tiles,
// every active RELAY_BEACON tile (sourced from the already-maintained
// activeRelayBeaconsByOwner index), every owned dock tile and every
// garrisoned relic (DOCK radius). Siege
// batteries (and their Siege Tower / Dread Tower upgrades) are combat
// structures only and deliberately hold NO reach: a battery parked on the
// edge of a fight must not keep a rival's ground pinned under its owner's
// border after every beacon around it has fallen. Used both for
// `liveReachForOwner`'s "can this owner currently defend this tile" check
// during a contest, and once at
// startup to reconcile `reachBorder`. Live contests resolve via coverage,
// not build order; `activatedAt` only orders the boot replay (earliest
// first), and only towns' stamps survive a restart (others fall back to
// `now`), so it is a tiebreak for unclaimed slots, not history.
export function gatherReachAnchors(deps: GatherReachAnchorsDeps): ReachAnchor[] {
  const { playerSummaries, tiles, activeRelayBeaconsByOwner, docks, tileSettledAtByKey, now } = deps;
  const anchors: ReachAnchor[] = [];
  for (const [playerId, summary] of playerSummaries) {
    if (isBarbarianOwner(playerId)) continue;
    for (const tileKey of summary.ownedTownTierByTile.keys()) {
      const tile = tiles.get(tileKey);
      // ownershipState gate: a tile that was overtaken by the unsettle
      // transition keeps its `town`/`siegeBattery`/`economicStructure`
      // fields untouched (structures stay, only ownershipState flips), so
      // without this check a dormant/downgraded structure would keep
      // functioning as a full reach anchor forever — contradicting the
      // same SETTLED-only dormancy rule already enforced for combat aura
      // in outpost-aura.ts. Gate TOWN, OUTPOST, and DOCK anchors on it.
      if (!tile || tile.ownerId !== playerId || tile.ownershipState !== "SETTLED") continue;
      anchors.push({ x: tile.x, y: tile.y, ownerId: playerId, activatedAt: tileSettledAtByKey.get(tileKey) ?? now, kind: "TOWN" });
    }
    // Automated Fabrication Complex (Phase 6, docs/manifest-tree-mapping-plan.md):
    // not a "town" for ownedTownTierByTile/economy purposes, but it must
    // still project reach at TOWN radius -- otherwise a House whose only
    // tile is its AFC could never EXPAND/SETTLE anything at all.
    for (const tileKey of summary.ownedAfcTileKeys) {
      const tile = tiles.get(tileKey);
      if (!tile || tile.ownerId !== playerId || tile.ownershipState !== "SETTLED") continue;
      anchors.push({ x: tile.x, y: tile.y, ownerId: playerId, activatedAt: tileSettledAtByKey.get(tileKey) ?? now, kind: "TOWN", ...landedAfcGuarantee(tile) });
    }
    // A garrisoned relic makes reach like a dock (owner rule 2026-12-15), so
    // it can also be garrisoned outside reach (settleIgnoresReach). Only the
    // centre carries naturalWonder; DOCK_REACH_RADIUS covers its footprint.
    for (const tileKey of summary.relicTileKeys ?? []) {
      const tile = tiles.get(tileKey);
      if (!tile?.naturalWonder || tile.ownerId !== playerId || tile.ownershipState !== "SETTLED") continue;
      anchors.push({ x: tile.x, y: tile.y, ownerId: playerId, activatedAt: tileSettledAtByKey.get(tileKey) ?? now, kind: "DOCK", ...relicSiteGuarantee(tile) });
    }
  }
  for (const [ownerId, keys] of activeRelayBeaconsByOwner) {
    if (isBarbarianOwner(ownerId)) continue;
    for (const tileKey of keys) {
      const tile = tiles.get(tileKey);
      if (!tile || tile.ownershipState !== "SETTLED") continue;
      anchors.push({ x: tile.x, y: tile.y, ownerId, activatedAt: tile.economicStructure?.activatedAt ?? now, kind: "OUTPOST" });
    }
  }
  for (const dock of docks) {
    const tile = tiles.get(dock.tileKey);
    // Gated on ownershipState === "SETTLED", same as TOWN/OUTPOST above. A
    // captured dock tile lands FRONTIER first; it needs to actually be
    // settled (including via the out-of-reach auto-settle path in
    // runtime-lock-resolution.ts) before it projects reach, so a raw
    // capture can't instantly bootstrap territory nobody chose to hold.
    if (!tile?.ownerId || isBarbarianOwner(tile.ownerId) || tile.ownershipState !== "SETTLED") continue;
    anchors.push({ x: tile.x, y: tile.y, ownerId: tile.ownerId, activatedAt: tileSettledAtByKey.get(dock.tileKey) ?? now, kind: "DOCK" });
  }
  return anchors;
}

// Detects any reach anchor that just became active on this tile as a
// result of `previous` -> `tile` (town gained/changed owner, an
// outpost-family structure went active, or a dock tile gained an owner —
// AND, for TOWN/OUTPOST, the tile just became SETTLED: re-settling a tile
// that was downgraded by the unsettle transition while it still carried a
// live structure must re-fire the grant, since gatherReachAnchors now
// excludes non-SETTLED tiles entirely — without this, a re-settled anchor
// would silently stop extending the border even though it once did).
// A single tile can in principle activate more than one anchor kind at
// once (e.g. a town tile that also carries a dock), so this returns a
// list. Deactivations (structure destroyed/captured away, town lost, or a
// downgrade to FRONTIER) are NOT reported here — the border is sticky and
// only changes on a new activation contesting it (see
// grantAnchorToBorder's doc comment).
export function newlyActivatedReachAnchors(previous: DomainTileState | undefined, tile: DomainTileState, now: number): ReachAnchor[] {
  const anchors: ReachAnchor[] = [];
  const wasSettled = previous?.ownershipState === "SETTLED";
  const isSettled = tile.ownershipState === "SETTLED";

  // AFC (see gatherReachAnchors above) counts alongside town for TOWN-kind
  // reach activation, but never both at once for the same tile in this pass.
  const wasActiveTown = wasSettled && (previous?.town || previous?.afc) ? previous.ownerId : undefined;
  const isActiveTown = isSettled && (tile.town || tile.afc) ? tile.ownerId : undefined;
  if (isActiveTown && isActiveTown !== wasActiveTown) {
    anchors.push({ x: tile.x, y: tile.y, ownerId: isActiveTown, activatedAt: now, kind: "TOWN", ...landedAfcGuarantee(tile) });
  }
  const wasActiveBeacon =
    wasSettled && previous?.economicStructure?.status === "active" && previous.economicStructure.type === "RELAY_BEACON"
      ? previous.economicStructure.ownerId
      : undefined;
  const isActiveBeacon =
    isSettled && tile.economicStructure?.status === "active" && tile.economicStructure.type === "RELAY_BEACON"
      ? tile.economicStructure.ownerId
      : undefined;
  if (isActiveBeacon && isActiveBeacon !== wasActiveBeacon) {
    anchors.push({ x: tile.x, y: tile.y, ownerId: isActiveBeacon, activatedAt: tile.economicStructure?.activatedAt ?? now, kind: "OUTPOST" });
  }
  // DOCK now gated on SETTLED, same as TOWN/OUTPOST — see gatherReachAnchors.
  // A relic projects DOCK-radius reach too (see gatherReachAnchors).
  const wasActiveDock = wasSettled && (previous?.dockId || previous?.naturalWonder) ? previous.ownerId : undefined;
  const isActiveDock = isSettled && (tile.dockId || tile.naturalWonder) ? tile.ownerId : undefined;
  if (isActiveDock && isActiveDock !== wasActiveDock) {
    anchors.push({ x: tile.x, y: tile.y, ownerId: isActiveDock, activatedAt: now, kind: "DOCK", ...relicSiteGuarantee(tile) });
  }
  // Barbarians hold no anchors (see isBarbarianOwner): a capture hands the
  // barbarian no activation, so it never writes a border slot.
  return anchors.length === 0 ? anchors : anchors.filter((anchor) => !isBarbarianOwner(anchor.ownerId));
}

// True only when a Relay Beacon on this tile just finished BUILDING (an
// instant build or an under_construction -> active completion), not when an
// existing beacon is re-enabled or its tile is re-settled. Gates the beacon's
// sweep of neutral ground already in reach (claimNeutralAlreadyInReach), so
// toggling a beacon off and on can't be used as a free, repeatable mass claim.
export function isRelayBeaconBuildCompletion(previous: DomainTileState | undefined, tile: DomainTileState): boolean {
  const beacon = tile.economicStructure;
  if (tile.ownershipState !== "SETTLED" || beacon?.type !== "RELAY_BEACON" || beacon.status !== "active") return false;
  const before = previous?.economicStructure;
  return before?.type !== "RELAY_BEACON" || before.status === "under_construction";
}

// Mirror of newlyActivatedReachAnchors, inverted: detects any reach anchor
// that just went INACTIVE on this tile as a result of `previous` -> `tile`
// (town lost/downgraded, an outpost-family structure destroyed/captured
// away, a dock tile losing its owner, or a SETTLED -> FRONTIER downgrade
// taking a TOWN/OUTPOST anchor down with it). Feeds
// applyReachAnchorDeactivation, which re-checks only the tiles this
// specific anchor used to help defend against rival coverage that already
// exists right now — see reassessBorderOnAnchorDeactivation's doc comment
// for why this is needed even though the border is otherwise sticky.
export function newlyDeactivatedReachAnchors(previous: DomainTileState | undefined, tile: DomainTileState, now: number): ReachAnchor[] {
  const anchors: ReachAnchor[] = [];
  const wasSettled = previous?.ownershipState === "SETTLED";
  const isSettled = tile.ownershipState === "SETTLED";

  const wasActiveTown = wasSettled && (previous?.town || previous?.afc) ? previous.ownerId : undefined;
  const isActiveTown = isSettled && (tile.town || tile.afc) ? tile.ownerId : undefined;
  if (wasActiveTown && wasActiveTown !== isActiveTown) {
    anchors.push({ x: tile.x, y: tile.y, ownerId: wasActiveTown, activatedAt: now, kind: "TOWN" });
  }
  const wasActiveBeacon =
    wasSettled && previous?.economicStructure?.status === "active" && previous.economicStructure.type === "RELAY_BEACON"
      ? previous.economicStructure.ownerId
      : undefined;
  const isActiveBeacon =
    isSettled && tile.economicStructure?.status === "active" && tile.economicStructure.type === "RELAY_BEACON"
      ? tile.economicStructure.ownerId
      : undefined;
  if (wasActiveBeacon && wasActiveBeacon !== isActiveBeacon) {
    anchors.push({ x: tile.x, y: tile.y, ownerId: wasActiveBeacon, activatedAt: now, kind: "OUTPOST" });
  }
  // DOCK now gated on SETTLED, same as TOWN/OUTPOST — see gatherReachAnchors.
  // A relic projects DOCK-radius reach too (see gatherReachAnchors).
  const wasActiveDock = wasSettled && (previous?.dockId || previous?.naturalWonder) ? previous.ownerId : undefined;
  const isActiveDock = isSettled && (tile.dockId || tile.naturalWonder) ? tile.ownerId : undefined;
  if (wasActiveDock && wasActiveDock !== isActiveDock) {
    anchors.push({ x: tile.x, y: tile.y, ownerId: wasActiveDock, activatedAt: now, kind: "DOCK" });
  }
  // Barbarians hold no anchors (see isBarbarianOwner): a barbarian-held
  // tile never had an anchor to lose.
  return anchors.length === 0 ? anchors : anchors.filter((anchor) => !isBarbarianOwner(anchor.ownerId));
}

export function isPlayerTileInReach(playerId: string, x: number, y: number, reachBorder: ReadonlyMap<string, string>): boolean {
  return isInReach(playerId, x, y, reachBorder);
}

// Diagnostic-only (admin debug surface): size of the persistent reach
// border currently granted to a player, LAND-ONLY — the "reachTiles"
// answer to "how much of their reach is frontier / still usable" (owned
// tiles are always a SUBSET of granted reach — a border can extend into
// ground not yet claimed). The border itself is purely geometric (a
// radius disk with no terrain awareness — same as the client's
// computeLocalReachSet), so a coastal or island anchor's disk routinely
// covers SEA/COASTAL_SEA/MOUNTAIN tiles that can never actually be
// EXPANDed onto (handleFrontierCommandImpl requires terrain === "LAND").
// Reporting the raw geometric size overstated how much room a player
// actually has — an island empire could read as having plenty of "reach"
// left when most of that disk was open water. Filtered here, not on
// reachTileKeysForPlayer below: that one feeds the AI planner's actual
// legality lookup and must stay exactly geometric to match the server's
// authoritative isInReach check bit-for-bit (filtering there would be
// harmless for legality — EXPAND already separately requires LAND — but
// needlessly risks drifting from the ground truth it's meant to mirror).
// O(border size), not called from any hot path.
export function reachTileCountForPlayer(playerId: string, reachBorder: ReadonlyMap<string, string>, tiles: ReadonlyMap<string, DomainTileState>): number {
  let count = 0;
  for (const tileKey of reachSetForPlayer(playerId, reachBorder)) {
    if (tiles.get(tileKey)?.terrain === "LAND") count += 1;
  }
  return count;
}

// Real (non-diagnostic) accessor: the full key set the AI planner needs to
// build its own reachLookup, for both the in-process and worker-thread
// planning paths — see buildRuntimePlannerPlayerViews's reachTileKeys.
export function reachTileKeysForPlayer(playerId: string, reachBorder: ReadonlyMap<string, string>): string[] {
  return [...reachSetForPlayer(playerId, reachBorder)];
}
