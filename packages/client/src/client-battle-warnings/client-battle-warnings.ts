// In-game battle warnings: a terse "Under attack" HUD banner plus a brief
// flash on each tile you just lost, in both renderers.
//
// Builds on two signals the client already receives:
// - Tile losses: a TILE_DELTA_BATCH that moves one of your tiles to another
//   owner (a House, Planetary Defense, or a breakthrough that takes several
//   tiles in one attack). Reported by client-tile-delta-batch-handler.ts via
//   recordOwnTileLosses. Tiles that fall to neutral (frontier decay, a
//   failed claim reverting) are not attacks and are ignored.
// - Incoming attacks: ATTACK_ALERT fills state.incomingAttacksByTile before
//   the attack resolves (client-network.ts). Both renderers already mark
//   those tiles; syncIncomingAttacks only adds them to the banner.
//
// Rapid losses batch into one banner: every event inside
// BATTLE_WARNING_HOLD_MS of the previous one adds to the same count instead
// of raising a new alert. Purely presentational; no combat rule is touched.
import { playerNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import type { ClientState } from "../client-state/client-state.js";

/** Banner stays up this long after the latest loss / new incoming attack; events inside it batch together. */
export const BATTLE_WARNING_HOLD_MS = 20_000;
/** How long a lost tile flashes on the map. */
export const BATTLE_FLASH_MS = 8_000;
/** Bound on flashing tiles; the oldest flash drops first. */
export const BATTLE_FLASH_CAP = 64;

export type BattleFlash = { x: number; y: number; startedAt: number; until: number };

type BattleAttacker = { id: string; name: string };

export type BattleWarningBatch = {
  attackers: BattleAttacker[];
  lostCount: number;
  /** Towns among the lost tiles the player has not taken back, by tile key: a town must not read as "1 tile". */
  lostTowns: Map<string, string>;
  /** Tiles the player took from these attackers since the warning began. */
  takenCount: number;
  /** Towns among them the player still holds, by tile key: a town won back while its owner sat in Diplomacy went unsaid (fast playtest run 14, pt-grandparent). */
  takenTowns: Map<string, string>;
  townsEverTaken: Set<string>;
  townsRetaken: number;
  /** Own tiles the attack cut off from their supply, by key, with the name of a town among them: they go within a minute. */
  cutOff: Map<string, string | undefined>;
  focusX: number;
  focusY: number;
  lastEventAt: number;
  dismissed: boolean;
};

export type BattleWarningStore = {
  me: string | undefined;
  batch: BattleWarningBatch | undefined;
  flashes: Map<string, BattleFlash>;
  // incomingAttacksByTile key -> resolvesAt already counted, so each ATTACK_ALERT raises the banner once.
  seenIncoming: Map<string, number>;
  // Tile a strike on the player came from -> when it resolves (client-beaten-strike.ts).
  strikeOrigins: Map<string, number>;
};

export type BattleWarningView = { title: string; detail: string; focusX: number; focusY: number; attackerId?: string; won?: boolean };

export type OwnTileLoss = { x: number; y: number; newOwnerId: string; townName?: string };

type NameState = Pick<ClientState, "me" | "meName" | "playerNames" | "leaderboard">;
type IncomingAttackState = Pick<ClientState, "incomingAttacksByTile">;

export const createBattleWarningStore = (): BattleWarningStore => ({
  me: undefined,
  batch: undefined,
  flashes: new Map(),
  seenIncoming: new Map(),
  strikeOrigins: new Map()
});

/** Shared by the tile-delta handler (writes) and the per-frame HUD/renderers (reads). */
export const battleWarnings = createBattleWarningStore();

const resetForPlayer = (store: BattleWarningStore, me: string | undefined): void => {
  if (store.me === me) return;
  store.me = me;
  store.batch = undefined;
  store.flashes.clear();
  store.seenIncoming.clear();
  store.strikeOrigins.clear();
};

const noteEvent = (store: BattleWarningStore, attacker: BattleAttacker, x: number, y: number, nowMs: number): BattleWarningBatch => {
  const current = store.batch && nowMs - store.batch.lastEventAt <= BATTLE_WARNING_HOLD_MS ? store.batch : undefined;
  const batch: BattleWarningBatch = current ?? { attackers: [], lostCount: 0, lostTowns: new Map(), takenCount: 0, takenTowns: new Map(), townsEverTaken: new Set(), townsRetaken: 0, cutOff: new Map(), focusX: x, focusY: y, lastEventAt: nowMs, dismissed: false };
  // Latest attacker first, so the banner names whoever is hitting you now.
  batch.attackers = [attacker, ...batch.attackers.filter((entry) => entry.id !== attacker.id)];
  batch.focusX = x;
  batch.focusY = y;
  batch.lastEventAt = nowMs;
  batch.dismissed = false;
  store.batch = batch;
  return batch;
};

const addFlash = (store: BattleWarningStore, x: number, y: number, nowMs: number): void => {
  const key = `${x},${y}`;
  store.flashes.delete(key);
  store.flashes.set(key, { x, y, startedAt: nowMs, until: nowMs + BATTLE_FLASH_MS });
  while (store.flashes.size > BATTLE_FLASH_CAP) {
    const oldest = store.flashes.keys().next().value;
    if (oldest === undefined) break;
    store.flashes.delete(oldest);
  }
};

/**
 * Picks the tiles of `me` that a tile-delta batch handed to another owner.
 * `previousOwnerAt` is the cached tile before the batch merged, `currentOwnerAt`
 * after. A tile still pending our own optimistic claim was never really ours.
 * A Settlement counts as a tile: its people leave with their House, so no town changes hands.
 */
export const detectOwnTileLosses = (
  me: string | undefined,
  updates: ReadonlyArray<{ x: number; y: number }>,
  previousAt: (x: number, y: number) => { ownerId?: string | undefined; optimisticPending?: string | undefined; town?: { name?: string | undefined; populationTier?: string | undefined } | undefined } | undefined,
  currentOwnerAt: (x: number, y: number) => string | undefined
): OwnTileLoss[] => {
  if (!me) return [];
  const losses: OwnTileLoss[] = [];
  for (const update of updates) {
    const previous = previousAt(update.x, update.y);
    if (previous?.ownerId !== me || previous.optimisticPending === "expand") continue;
    const newOwnerId = currentOwnerAt(update.x, update.y);
    if (!newOwnerId || newOwnerId === me) continue;
    losses.push({ x: update.x, y: update.y, newOwnerId, ...(previous.town && previous.town.populationTier !== "SETTLEMENT" ? { townName: previous.town.name || "a town" } : {}) });
  }
  return losses;
};

export const recordOwnTileLosses = (
  store: BattleWarningStore,
  state: NameState,
  losses: readonly OwnTileLoss[],
  nowMs: number
): void => {
  resetForPlayer(store, state.me);
  for (const loss of losses) {
    const name = playerNameForOwnerFromState(state, loss.newOwnerId) ?? "Unknown";
    const batch = noteEvent(store, { id: loss.newOwnerId, name }, loss.x, loss.y, nowMs);
    batch.lostCount += 1;
    batch.takenTowns.delete(`${loss.x},${loss.y}`);
    if (loss.townName) batch.lostTowns.set(`${loss.x},${loss.y}`, loss.townName);
    addFlash(store, loss.x, loss.y, nowMs);
  }
};

/**
 * Counts tiles of `me` that were an attacker's before the batch, while the warning is up: the banner told only the
 * losing half of a fight the player was winning (fast playtest run 4, pt-predator: took 10, lost 4). Taking land is
 * not an attack on the player, so it neither raises the banner nor keeps it up.
 */
export const recordTilesTakenBack = (
  store: BattleWarningStore,
  me: string | undefined,
  updates: ReadonlyArray<{ x: number; y: number }>,
  previousAt: (x: number, y: number) => { ownerId?: string | undefined; town?: { name?: string | undefined; populationTier?: string | undefined } | undefined } | undefined,
  currentOwnerAt: (x: number, y: number) => string | undefined
): void => {
  const batch = store.batch;
  if (!batch || !me || store.me !== me) return;
  for (const { x, y } of updates) {
    const previous = previousAt(x, y);
    const from = previous?.ownerId;
    if (from === me || currentOwnerAt(x, y) !== me) continue;
    batch.lostTowns.delete(`${x},${y}`);
    if (!batch.attackers.some((entry) => entry.id === from)) continue;
    batch.takenCount += 1;
    if (!previous?.town || previous.town.populationTier === "SETTLEMENT") continue;
    // Won, lost and won again is one town, not "Lothlenvale and 1 tile".
    if (batch.townsEverTaken.has(`${x},${y}`)) batch.townsRetaken += 1;
    batch.townsEverTaken.add(`${x},${y}`);
    batch.takenTowns.set(`${x},${y}`, previous.town.name || "a town");
  }
};

/**
 * Counts the player's tiles this attack cut off while the warning is up: one tile taken out of a line took nine more and a
 * town with it, and the banner said "1 tile lost" (six-player playtest 2027-01-01, pt-explorer).
 */
export const recordTilesCutOff = (
  store: BattleWarningStore,
  me: string | undefined,
  updates: ReadonlyArray<{ x: number; y: number }>,
  currentAt: (x: number, y: number) => { ownerId?: string | undefined; frontierDecayKind?: string | undefined; town?: { name?: string | undefined } | undefined } | undefined
): void => {
  const batch = store.batch;
  if (!batch || batch.lostCount === 0 || !me || store.me !== me) return;
  for (const { x, y } of updates) {
    const tile = currentAt(x, y);
    // One that ran out stays counted; one won back, rejoined or captured does not.
    if (tile?.ownerId === me && tile.frontierDecayKind === "ENCIRCLEMENT") batch.cutOff.set(`${x},${y}`, tile.town ? tile.town.name || "a town" : undefined);
    else if (tile?.ownerId) batch.cutOff.delete(`${x},${y}`);
  }
};

const cutOffText = (batch: BattleWarningBatch): string => {
  const towns = [...batch.cutOff.values()].filter((name): name is string => name !== undefined);
  return `${towns.length > 0 ? townsAndTiles(towns, batch.cutOff.size) : tilesText(batch.cutOff.size)} cut off`;
};

const parseTileKey = (key: string): { x: number; y: number } | undefined => {
  const [xs, ys] = key.split(",");
  const x = Number(xs);
  const y = Number(ys);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
};

/** Raises the banner once per new ATTACK_ALERT still pending in state.incomingAttacksByTile. */
export const syncIncomingAttacks = (store: BattleWarningStore, state: NameState & IncomingAttackState, nowMs: number): void => {
  resetForPlayer(store, state.me);
  for (const key of [...store.seenIncoming.keys()]) {
    if (!state.incomingAttacksByTile.has(key)) store.seenIncoming.delete(key);
  }
  for (const [key, incoming] of state.incomingAttacksByTile) {
    if (incoming.resolvesAt <= nowMs || store.seenIncoming.get(key) === incoming.resolvesAt) continue;
    store.seenIncoming.set(key, incoming.resolvesAt);
    if (incoming.fromX !== undefined && incoming.fromY !== undefined) store.strikeOrigins.set(`${incoming.fromX},${incoming.fromY}`, incoming.resolvesAt);
    const tile = parseTileKey(key);
    if (!tile) continue;
    const id = incoming.attackerId ?? incoming.attackerName;
    const name = (incoming.attackerId ? playerNameForOwnerFromState(state, incoming.attackerId) : undefined) ?? incoming.attackerName;
    noteEvent(store, { id, name }, tile.x, tile.y, nowMs);
  }
};

const activeIncomingCount = (state: IncomingAttackState, nowMs: number): number => {
  let count = 0;
  for (const incoming of state.incomingAttacksByTile.values()) if (incoming.resolvesAt > nowMs) count += 1;
  return count;
};

const tilesText = (count: number): string => `${count} ${count === 1 ? "tile" : "tiles"}`;

/** "Lothlenvale", "Lothlenvale and 2 tiles", "2 towns". */
const townsAndTiles = (towns: readonly string[], total: number): string => {
  const rest = total - towns.length;
  return `${towns.length === 1 ? towns[0] : `${towns.length} towns`}${rest > 0 ? ` and ${tilesText(rest)}` : ""}`;
};

/** "3 lost", "4 tiles lost", "Lothlenvale and 2 tiles lost" or "2 towns lost". */
const lostText = (batch: BattleWarningBatch): string => {
  const towns = [...batch.lostTowns.values()];
  if (towns.length === 0) return batch.takenCount > 0 ? `${batch.lostCount} lost` : `${tilesText(batch.lostCount)} lost`;
  return `${townsAndTiles(towns, batch.lostCount)} lost`;
};

/** Terse banner text, e.g. "Insurgents · 5 taken · 3 lost · 1 incoming"; undefined when nothing to show. */
export const battleWarningView = (store: BattleWarningStore, state: IncomingAttackState, nowMs: number): BattleWarningView | undefined => {
  const batch = store.batch;
  if (!batch) return undefined;
  const incoming = activeIncomingCount(state, nowMs);
  if (nowMs - batch.lastEventAt > BATTLE_WARNING_HOLD_MS && incoming === 0) {
    store.batch = undefined;
    return undefined;
  }
  if (batch.dismissed) return undefined;
  const [latest] = batch.attackers;
  const who = latest ? (batch.attackers.length > 1 ? `${latest.name} +${batch.attackers.length - 1}` : latest.name) : "Unknown";
  const parts = [who];
  if (batch.takenCount > 0) parts.push(batch.takenTowns.size > 0 ? `${townsAndTiles([...batch.takenTowns.values()], batch.takenCount - batch.townsRetaken)} taken` : `${batch.takenCount} taken`);
  if (batch.lostCount > 0) parts.push(lostText(batch));
  if (batch.cutOff.size > 0) parts.push(cutOffText(batch));
  if (incoming > 0) parts.push(`${incoming} incoming`);
  // Their strike failed and its ground fell to the player: "Under attack · 1 taken" in red read as a loss, at the moment of a
  // first victory (six-player playtest 2027-01-01, pt-grandparent).
  const won = batch.takenCount > 0 && batch.lostCount === 0 && incoming === 0;
  return { title: won ? "Attack beaten" : "Under attack", ...(won ? { won } : {}), detail: parts.join(" · "), focusX: batch.focusX, focusY: batch.focusY, ...(latest ? { attackerId: latest.id } : {}) };
};

/** Hides the banner until the next loss or new incoming attack (tapping it jumps to the fight). */
export const dismissBattleWarning = (store: BattleWarningStore): void => {
  if (store.batch) store.batch.dismissed = true;
};

/** Live tile flashes, oldest first; expired ones are pruned. */
export const activeBattleFlashes = (store: BattleWarningStore, nowMs: number): BattleFlash[] => {
  const live: BattleFlash[] = [];
  for (const [key, flash] of store.flashes) {
    if (flash.until <= nowMs) store.flashes.delete(key);
    else live.push(flash);
  }
  return live;
};

/** 0..1 flash strength: three quick pulses that fade out over the flash's life. */
export const battleFlashIntensity = (flash: BattleFlash, nowMs: number): number => {
  const span = Math.max(1, flash.until - flash.startedAt);
  const t = Math.min(1, Math.max(0, (nowMs - flash.startedAt) / span));
  const pulse = 0.55 + 0.45 * Math.cos(t * Math.PI * 2 * 6);
  return (1 - t) * pulse;
};
