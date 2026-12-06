import { WORLD_HEIGHT, WORLD_WIDTH, afcCallDownChargesLeft, afcCallDownSiteProblem, isCaptureHoldActive, wrapX, wrapY } from "@border-empires/shared";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { CombatLockTileReader } from "../combat-lock-index/combat-lock-index.js";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { afcCampaignGuardCounters } from "../afc-specializations/afc-diagnostics.js";
import { additiveEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";

/** Owned tiles visited per planning pass; interior ones cost 4 neighbour reads and are passed over. */
export const AFC_CALL_DOWN_ORIGIN_VISIT_LIMIT = 512;
/** Border tiles probed per planning pass; the cursor resumes where the last pass stopped. */
export const AFC_CALL_DOWN_BORDER_PROBE_LIMIT = 32;
/** Candidate sites sit 3 or 5 tiles from a border tile, in the 8 compass directions. */
export const AFC_CALL_DOWN_PROBE_OFFSETS: ReadonlyArray<readonly [number, number]> = [3, 5].flatMap((d) =>
  [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [d, -d], [-d, d], [-d, -d]] as Array<[number, number]>);
const SCORE_RADIUS = 2;
const MAX_SCORE = (SCORE_RADIUS * 2 + 1) ** 2;

export type AiAfcCallDownContext = {
  tiles: ReadonlyMap<string, DomainTileState>;
  locksByTile: CombatLockTileReader;
  pendingSettlementsByTile: ReadonlyMap<string, unknown>;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  isExplored: (playerId: string, x: number, y: number) => boolean;
  now: () => number;
};

const tileAt = (context: AiAfcCallDownContext, x: number, y: number): DomainTileState | undefined =>
  context.tiles.get(simulationTileKey(wrapX(x, WORLD_WIDTH), wrapY(y, WORLD_HEIGHT)));

/** A charge is unspent while Orbital Drop Clearance grants more call-downs than the campaign has used. */
export const aiHasAfcCallDownCharge = (player: DomainPlayer): boolean =>
  afcCallDownChargesLeft(additiveEffectForPlayer(player, "afcCallDownCharges"), player.afcCampaign?.callDownsUsed) > 0;

/** The footprint checks the handler makes beyond the shared site rule, so the AI doesn't spend a pass on a sure rejection. */
const footprintBusy = (context: AiAfcCallDownContext, x: number, y: number): boolean => {
  const now = context.now();
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const key = simulationTileKey(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT));
    if (context.locksByTile.has(key) || context.pendingSettlementsByTile.has(key) || isCaptureHoldActive(context.tiles.get(key), now)) return true;
  }
  return false;
};

/** New ground the landing would add: explored, unowned land around the site. */
const newGroundScore = (context: AiAfcCallDownContext, playerId: string, x: number, y: number): number => {
  let score = 0;
  for (let dy = -SCORE_RADIUS; dy <= SCORE_RADIUS; dy++) for (let dx = -SCORE_RADIUS; dx <= SCORE_RADIUS; dx++) {
    const tile = tileAt(context, x + dx, y + dy);
    if (tile?.terrain === "LAND" && !tile.ownerId && context.isExplored(playerId, tile.x, tile.y)) score++;
  }
  return score;
};

const isBorderTile = (context: AiAfcCallDownContext, playerId: string, x: number, y: number): boolean =>
  tileAt(context, x + 1, y)?.ownerId !== playerId || tileAt(context, x - 1, y)?.ownerId !== playerId ||
  tileAt(context, x, y + 1)?.ownerId !== playerId || tileAt(context, x, y - 1)?.ownerId !== playerId;

const siteProblem = (context: AiAfcCallDownContext, playerId: string, x: number, y: number): boolean =>
  Boolean(afcCallDownSiteProblem((tx, ty) => tileAt(context, tx, ty), (tx, ty) => context.isExplored(playerId, tx, ty), playerId, x, y)) || footprintBusy(context, x, y);

/**
 * Orbital Drop Clearance for AI Houses: once the House holds an unspent charge, find an explored,
 * neutral site just past its border that passes `afcCallDownSiteProblem`, preferring the most open
 * land around it, and return a CALL_DOWN_AFC for the normal handler. The charge is one-shot, so the
 * best site is kept across passes and the command waits for a full rotation of the territory (or a
 * site that can't be beaten). Runs on the AFC recovery ticker (15s throttle); each pass visits at
 * most AFC_CALL_DOWN_ORIGIN_VISIT_LIMIT owned tiles and probes at most AFC_CALL_DOWN_BORDER_PROBE_LIMIT
 * border tiles. Houses without a charge return at the effect check, so a spent charge is never retried.
 */
export function planAiAfcCallDown(context: AiAfcCallDownContext, player: DomainPlayer): CommandEnvelope | undefined {
  if (!player.isAi || player.id.startsWith("barbarian-") || !aiHasAfcCallDownCharge(player)) return undefined;
  const summary = context.summaryForPlayer(player.id);
  if (summary.territoryTileKeys.size === 0) return undefined;
  // A rotation covers the territory as it stood when the scan began: keys added mid-scan land at the
  // iterator's tail, and a fast-growing House would otherwise never finish a rotation.
  const scan = summary.afcCallDownSiteScan ??= { cursor: summary.territoryTileKeys.values(), remaining: summary.territoryTileKeys.size };
  const seen = new Set<string>();
  let rotationDone = false;
  let borderProbed = 0;
  scan: for (let visited = 0; visited < AFC_CALL_DOWN_ORIGIN_VISIT_LIMIT && borderProbed < AFC_CALL_DOWN_BORDER_PROBE_LIMIT; visited++) {
    const next = scan.remaining > 0 ? scan.cursor.next() : undefined;
    if (!next || next.done) { rotationDone = true; break; }
    scan.remaining--;
    const origin = context.tiles.get(next.value);
    if (origin?.ownerId !== player.id || !isBorderTile(context, player.id, origin.x, origin.y)) continue;
    borderProbed++;
    for (const [dx, dy] of AFC_CALL_DOWN_PROBE_OFFSETS) {
      const x = wrapX(origin.x + dx, WORLD_WIDTH), y = wrapY(origin.y + dy, WORLD_HEIGHT);
      const key = simulationTileKey(x, y);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!context.isExplored(player.id, x, y) || context.tiles.get(key)?.ownerId || siteProblem(context, player.id, x, y)) continue;
      const score = newGroundScore(context, player.id, x, y);
      if (!scan.best || score > scan.best.score) scan.best = { x, y, score };
      if (score === MAX_SCORE) { rotationDone = true; break scan; }
    }
  }
  if (!rotationDone) return undefined;
  const best = scan.best;
  delete summary.afcCallDownSiteScan;
  // The best site may be from an earlier pass: re-check it against today's world before spending the charge.
  if (!best) { afcCampaignGuardCounters.aiCallDownScansWithoutSite += 1; return undefined; }
  if (tileAt(context, best.x, best.y)?.ownerId || siteProblem(context, player.id, best.x, best.y)) { afcCampaignGuardCounters.aiCallDownSitesWentStale += 1; return undefined; }
  afcCampaignGuardCounters.aiCallDownsIssued += 1;
  const now = context.now();
  return { commandId: `ai-runtime:afc-call-down:${player.id}:${now}`, playerId: player.id, type: "CALL_DOWN_AFC", payloadJson: JSON.stringify({ x: best.x, y: best.y }), clientSeq: 0, sessionId: "ai-runtime:afc-call-down", issuedAt: now };
}
