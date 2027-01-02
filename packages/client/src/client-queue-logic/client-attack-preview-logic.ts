import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { attackFloorForPlayer } from "../client-attack-commit/client-attack-floor.js";
// Attack-preview request/cache logic, split out of client-queue-logic.ts
// (already over the repo's 500-line file cap) to keep that file from
// growing further. Handles requesting, caching, and reading back the
// server's ATTACK_PREVIEW response for hover/selection/launch-button UI.
import { applyOddsScale, commitOddsMultiplier, defendingFortVariant, estimatedSettledAttackManpowerLoss, isCommitOddsEligibleTarget, terrainCombatFacts } from "@border-empires/shared";
import type { RealtimeSocket } from "../client-socket-types.js";
import { launchTileRegiments, launchTileRiskNote } from "../client-launch-tile-risk/client-launch-tile-risk.js";
import type { ClientState } from "../client-state/client-state.js";
import type { CaptureCombatSnapshot, Tile, TileCombatBreakdown } from "../client-types.js";

const ATTACK_PREVIEW_CACHE_TTL_MS = 5_000;
const ATTACK_PREVIEW_PENDING_TIMEOUT_MS = 4_000;

/** No answer in time. It is asked for again every second while the sheet is open, so it never means "no odds". */
export const PREVIEW_TIMED_OUT = "preview unavailable";

type AttackPreview = NonNullable<ClientState["attackPreview"]>;

const attackPreviewKey = (fromKey: string, toKey: string): string => `${fromKey}->${toKey}`;

const nextAttackPreviewRequestId = (state: ClientState): string => {
  state.attackPreviewRequestSeq += 1;
  return `attack-preview-${state.attackPreviewRequestSeq}`;
};

export const resetAttackPreviewState = (state: ClientState): void => {
  state.attackPreview = undefined;
  state.attackPreviewPendingKey = "";
  state.attackPreviewPendingRequestId = "";
  state.attackPreviewPendingStartedAt = 0;
  state.attackPreviewLatestRequestIdByKey.clear();
};

const freshCachedAttackPreview = (state: ClientState, previewKey: string): AttackPreview | undefined => {
  const preview = state.attackPreviewCacheByKey.get(previewKey);
  if (!preview) return undefined;
  if (Date.now() - preview.receivedAt > ATTACK_PREVIEW_CACHE_TTL_MS) {
    state.attackPreviewCacheByKey.delete(previewKey);
    return undefined;
  }
  return preview;
};

const requestAttackPreview = (
  state: ClientState,
  args: {
    fromKey: string;
    toKey: string;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
  },
  deps: { ws: RealtimeSocket; onPreviewTimeout?: () => void },
  options: { useCache?: boolean; throttle?: boolean } = {}
): void => {
  const useCache = options.useCache ?? true;
  const throttle = options.throttle ?? true;
  const previewKey = attackPreviewKey(args.fromKey, args.toKey);
  if (useCache) {
    const cached = freshCachedAttackPreview(state, previewKey);
    if (cached) {
      state.attackPreview = cached;
      state.attackPreviewPendingKey = "";
      state.attackPreviewPendingRequestId = "";
      state.attackPreviewPendingStartedAt = 0;
      state.attackPreviewLatestRequestIdByKey.delete(previewKey);
      return;
    }
  }
  if (useCache && state.attackPreviewPendingKey === previewKey) return;
  const nowMs = Date.now();
  if (throttle && nowMs - state.lastAttackPreviewAt < 120) return;
  state.lastAttackPreviewAt = nowMs;
  state.attackPreviewPendingKey = previewKey;
  state.attackPreviewPendingStartedAt = nowMs;
  const requestId = nextAttackPreviewRequestId(state);
  state.attackPreviewPendingRequestId = requestId;
  state.attackPreviewLatestRequestIdByKey.set(previewKey, requestId);
  if (!useCache) {
    state.attackPreviewCacheByKey.delete(previewKey);
    if (state.attackPreview?.fromKey === args.fromKey && state.attackPreview.toKey === args.toKey) state.attackPreview = undefined;
  }
  // The gateway can't build terrain, so the client supplies its hills/river facts (terrain-combat.ts).
  const terrain = terrainCombatFacts({ x: args.fromX, y: args.fromY }, { x: args.toX, y: args.toY });
  deps.ws.send(JSON.stringify({ type: "ATTACK_PREVIEW", fromX: args.fromX, fromY: args.fromY, toX: args.toX, toY: args.toY, requestId, ...terrain }));
  globalThis.setTimeout(() => {
    if (state.attackPreviewPendingKey !== previewKey) return;
    if (state.attackPreviewPendingRequestId !== requestId) return;
    if (Date.now() - state.attackPreviewPendingStartedAt < ATTACK_PREVIEW_PENDING_TIMEOUT_MS) return;
    state.attackPreview = {
      fromKey: args.fromKey,
      toKey: args.toKey,
      valid: false,
      reason: PREVIEW_TIMED_OUT,
      receivedAt: Date.now()
    };
    state.attackPreviewPendingKey = "";
    state.attackPreviewPendingStartedAt = 0;
    deps.onPreviewTimeout?.();
  }, ATTACK_PREVIEW_PENDING_TIMEOUT_MS);
};

const resolvedAttackPreviewForTarget = (
  state: ClientState,
  args: {
    fromKey?: string;
    toKey: string;
    dockFallback: boolean;
  }
): AttackPreview | undefined => {
  const currentPreview = state.attackPreview;
  if (args.fromKey) {
    const previewKey = attackPreviewKey(args.fromKey, args.toKey);
    if (state.attackPreviewPendingKey === previewKey) return undefined;
    const currentMatches = currentPreview && currentPreview.toKey === args.toKey && currentPreview.fromKey === args.fromKey;
    if (currentMatches && Date.now() - currentPreview.receivedAt <= ATTACK_PREVIEW_CACHE_TTL_MS) return currentPreview;
    return freshCachedAttackPreview(state, previewKey);
  }
  if (!args.dockFallback) return undefined;
  const previewKey = attackPreviewKey(args.toKey, args.toKey);
  if (state.attackPreviewPendingKey === previewKey) return undefined;
  const currentMatches = currentPreview && currentPreview.toKey === args.toKey;
  if (currentMatches && Date.now() - currentPreview.receivedAt <= ATTACK_PREVIEW_CACHE_TTL_MS) return currentPreview;
  return freshCachedAttackPreview(state, previewKey);
};


export const requestAttackPreviewForHover = (
  state: ClientState,
  deps: {
    ws: RealtimeSocket;
    authSessionReady: boolean;
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  }
): void => {
  if (deps.ws.readyState !== deps.ws.OPEN) return;
  if (!deps.authSessionReady) return;
  if (state.actionInFlight || state.capture) return;
  if (!state.hover) return;
  const hoveredTile = state.tiles.get(deps.keyFor(state.hover.x, state.hover.y));
  if (!hoveredTile) return;

  if (state.selected) {
    const from = state.tiles.get(deps.keyFor(state.selected.x, state.selected.y));
    if (from && from.ownerId === state.me && hoveredTile.ownerId && hoveredTile.ownerId !== state.me && !hoveredTile.fogged) {
      requestAttackPreview(
        state,
        {
          fromKey: deps.keyFor(from.x, from.y),
          toKey: deps.keyFor(hoveredTile.x, hoveredTile.y),
          fromX: from.x,
          fromY: from.y,
          toX: hoveredTile.x,
          toY: hoveredTile.y
        },
        deps
      );
      return;
    }
  }

  if (!hoveredTile.ownerId || hoveredTile.ownerId === state.me || hoveredTile.fogged) return;
  const from = deps.pickOriginForTarget(hoveredTile.x, hoveredTile.y);
  if (!from && !hoveredTile.dockId) return;
  if (from && from.ownerId !== state.me) return;
  requestAttackPreview(
    state,
    {
      fromKey: deps.keyFor(from?.x ?? hoveredTile.x, from?.y ?? hoveredTile.y),
      toKey: deps.keyFor(hoveredTile.x, hoveredTile.y),
      fromX: from?.x ?? hoveredTile.x,
      fromY: from?.y ?? hoveredTile.y,
      toX: hoveredTile.x,
      toY: hoveredTile.y
    },
    deps
  );
};

export const requestAttackPreviewForTarget = (
  state: ClientState,
  to: Tile,
  deps: {
    ws: RealtimeSocket;
    authSessionReady: boolean;
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
    onPreviewTimeout?: () => void;
  }
): void => {
  if (deps.ws.readyState !== deps.ws.OPEN) return;
  if (!deps.authSessionReady) return;
  // An expansion elsewhere is no reason to wait: the sheet said "Reading the odds…" until it ended (fast playtest run 14, pt-predator).
  if (state.capture && state.capture.target.x === to.x && state.capture.target.y === to.y) return;
  if (!to.ownerId || to.ownerId === state.me || to.fogged) return;
  const from = deps.pickOriginForTarget(to.x, to.y);
  if (!from && !to.dockId) return;
  if (from && from.ownerId !== state.me) return;
  const fromKey = deps.keyFor(from?.x ?? to.x, from?.y ?? to.y);
  const toKey = deps.keyFor(to.x, to.y);
  requestAttackPreview(
    state,
    {
      fromKey,
      toKey,
      fromX: from?.x ?? to.x,
      fromY: from?.y ?? to.y,
      toX: to.x,
      toY: to.y
    },
    deps,
    { useCache: false, throttle: false }
  );
};

export const attackPreviewDetailForTarget = (
  state: ClientState,
  to: Tile,
  deps: {
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  }
): string | undefined => {
  const from = deps.pickOriginForTarget(to.x, to.y);
  const toKey = deps.keyFor(to.x, to.y);
  const preview = resolvedAttackPreviewForTarget(
    state,
    from
      ? { fromKey: deps.keyFor(from.x, from.y), toKey, dockFallback: Boolean(to.dockId) }
      : { toKey, dockFallback: Boolean(to.dockId) }
  );
  if (!preview) return undefined;
  if (!preview.valid) return preview.reason ? `Attack ${preview.reason}` : undefined;
  if (typeof preview.winChance === "number") return `${Math.round(preview.winChance * 100)}% win chance`;
  return undefined;
};

export const attackPreviewManpowerCostForTarget = (
  state: ClientState,
  to: Tile,
  deps: {
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  }
): string | undefined => {
  const from = deps.pickOriginForTarget(to.x, to.y);
  const toKey = deps.keyFor(to.x, to.y);
  const preview = resolvedAttackPreviewForTarget(
    state,
    from
      ? { fromKey: deps.keyFor(from.x, from.y), toKey, dockFallback: Boolean(to.dockId) }
      : { toKey, dockFallback: Boolean(to.dockId) }
  );
  if (!preview || !preview.valid) return undefined;
  if (
    typeof preview.manpowerMin !== "number" ||
    typeof preview.winChance !== "number" ||
    typeof preview.atkEff !== "number" ||
    typeof preview.defEff !== "number"
  ) {
    return undefined;
  }
  // Regiments on: a House's garrisoned land is a battle, which costs only its casualties.
  if (to.ownershipState === "SETTLED" && flagsFillFromRegimentsOnly() && !to.ownerId?.startsWith("barbarian")) return "casualties only";
  const estimate = to.ownershipState === "SETTLED"
    ? estimatedSettledAttackManpowerLoss(defendingFortVariant(to.fort))
    : attackFloorForPlayer({}, to); // frontier: fixed loss = commitment (floor by default)
  return `est. ${Math.round(estimate)} manpower`;
};

// docs/replenishment-update-plan.md D6: win chance at a chosen commitment
// level, for the not-yet-built commitment-choice slider UI ("Commit 30 · 45
// · 60 -> 40% · 60% · 73%"). Pure client-side math on top of the already-
// cached ATTACK_PREVIEW response -- no extra round trip per slider tick,
// matching how F's win-chance map paint is specified to work. Only SETTLED
// targets and FRONTIER tiles still holding captured ground use the
// commit-ladder odds formula (commitOddsMultiplier); other target kinds
// (plain FRONTIER, barbarian) return the server's base winChance
// unchanged, mirroring resolveAttackCombat's own exclusion of those cases
// (runtime-combat-support.ts).
export const commitPreviewWinChanceForTarget = (
  state: ClientState,
  to: Tile,
  commitManpower: number,
  deps: {
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  }
): number | undefined => {
  const baseWinChance = previewBaseWinChanceForTarget(state, to, deps);
  return baseWinChance === undefined ? undefined : winChanceAtCommit(state, to, baseWinChance, commitManpower);
};

/** The fresh server preview's win chance at the attack floor, or undefined when none is cached. */
export const previewBaseWinChanceForTarget = (
  state: ClientState,
  to: Tile,
  deps: {
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  }
): number | undefined => {
  const from = deps.pickOriginForTarget(to.x, to.y);
  const toKey = deps.keyFor(to.x, to.y);
  const preview = resolvedAttackPreviewForTarget(
    state,
    from
      ? { fromKey: deps.keyFor(from.x, from.y), toKey, dockFallback: Boolean(to.dockId) }
      : { toKey, dockFallback: Boolean(to.dockId) }
  );
  return preview?.valid && typeof preview.winChance === "number" ? preview.winChance : undefined;
};

/**
 * The server preview's base win chance scaled to `commitManpower` -- the
 * commit-ladder math commitPreviewWinChanceForTarget applies, split out so
 * the effort sheet can keep scaling the last base it saw while a fresh
 * preview is in flight.
 */
export const winChanceAtCommit = (
  state: { domainIds?: readonly string[] },
  to: Tile,
  baseWinChance: number,
  commitManpower: number
): number => {
  if (!isCommitOddsEligibleTarget(to, Date.now())) return baseWinChance;
  const multiplier = commitOddsMultiplier(commitManpower, attackFloorForPlayer(state, to));
  return Math.max(0, Math.min(1, applyOddsScale(baseWinChance, multiplier)));
};

// The full base/infrastructure/battle breakdown for the "verify the math"
// panel next to the Launch Attack button — same source data as
// attackPreviewDetailForTarget's win-chance %, just unformatted so the UI
// can render each tier.
export const attackPreviewBreakdownForTarget = (
  state: ClientState,
  to: Tile,
  deps: {
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  }
): TileCombatBreakdown | undefined => {
  const from = deps.pickOriginForTarget(to.x, to.y);
  const toKey = deps.keyFor(to.x, to.y);
  const preview = resolvedAttackPreviewForTarget(
    state,
    from
      ? { fromKey: deps.keyFor(from.x, from.y), toKey, dockFallback: Boolean(to.dockId) }
      : { toKey, dockFallback: Boolean(to.dockId) }
  );
  if (!preview || !preview.valid || !preview.attacker || !preview.defender || typeof preview.winChance !== "number") return undefined;
  const atRisk = from && launchTileRiskNote(state.me, from, to, preview.winChance) ? { launchTileAtRisk: { x: from.x, y: from.y, ...(from.ownerId !== state.me ? { allied: true } : {}), ...(launchTileRegiments(state.me, from) > 0 ? { held: true } : {}) } } : {};
  return { winChance: preview.winChance, attacker: preview.attacker, defender: preview.defender, ...atRisk };
};

// Best-effort win-odds snapshot for an attack being dispatched right now:
// if the Launch Attack UI already fetched a preview for this from->to pair
// (it's cached, not requested fresh here), captures it onto state.capture so
// the tile-menu progress card can show a versus bar while the attack
// resolves. Returns undefined when no fresh preview is cached -- e.g. an
// attack dispatched from the queue without the player hovering/opening the
// menu first -- in which case the progress card simply omits the bar.
export const captureCombatSnapshotForAttack = (
  state: ClientState,
  to: Tile,
  deps: { keyFor: (x: number, y: number) => string; pickOriginForTarget: (x: number, y: number) => Tile | undefined }
): CaptureCombatSnapshot | undefined => {
  if (!to.ownerId) return undefined;
  const breakdown = attackPreviewBreakdownForTarget(state, to, deps);
  if (!breakdown) return undefined;
  return { winChance: breakdown.winChance, attackerEffective: breakdown.attacker.effective, defenderEffective: breakdown.defender.effective, defenderOwnerId: to.ownerId, breakdown };
};

export const attackPreviewPendingForTarget = (
  state: ClientState,
  to: Tile,
  deps: {
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  }
): boolean => {
  const from = deps.pickOriginForTarget(to.x, to.y);
  const toKey = deps.keyFor(to.x, to.y);
  const preview = resolvedAttackPreviewForTarget(
    state,
    from
      ? { fromKey: deps.keyFor(from.x, from.y), toKey, dockFallback: Boolean(to.dockId) }
      : { toKey, dockFallback: Boolean(to.dockId) }
  );
  if (preview) return false;
  if (from) return state.attackPreviewPendingKey === attackPreviewKey(deps.keyFor(from.x, from.y), toKey);
  if (!to.dockId) return false;
  return state.attackPreviewPendingKey === attackPreviewKey(toKey, toKey);
};

// Used by the attack-preview keepalive ticker (client-attack-preview-
// keepalive-ticker.ts) to decide whether an open tile menu's win-chance
// display needs a silent re-request. "Stale" here means: no resolvable
// preview for this from->to pairing (either it never arrived, or it aged
// past ATTACK_PREVIEW_CACHE_TTL_MS) and nothing is already in flight for it.
//
// Mirrors requestAttackPreviewForTarget's own no-op guards (fogged target,
// origin not owned by the player) -- without them, a request for such a
// target would silently no-op (never actually going "pending"), so this
// would keep reporting "stale" and the keepalive ticker would re-fire it
// every second forever with no way to ever resolve.
export const attackPreviewIsStaleForTarget = (
  state: ClientState,
  to: Tile,
  deps: {
    keyFor: (x: number, y: number) => string;
    pickOriginForTarget: (x: number, y: number) => Tile | undefined;
  }
): boolean => {
  if (to.fogged) return false;
  const from = deps.pickOriginForTarget(to.x, to.y);
  if (!from && !to.dockId) return false;
  if (from && from.ownerId !== state.me) return false;
  const toKey = deps.keyFor(to.x, to.y);
  const preview = resolvedAttackPreviewForTarget(
    state,
    from
      ? { fromKey: deps.keyFor(from.x, from.y), toKey, dockFallback: Boolean(to.dockId) }
      : { toKey, dockFallback: Boolean(to.dockId) }
  );
  if (preview) return false;
  return !attackPreviewPendingForTarget(state, to, deps);
};
