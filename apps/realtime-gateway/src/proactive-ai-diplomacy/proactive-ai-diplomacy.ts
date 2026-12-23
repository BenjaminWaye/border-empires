import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import { type AiDiplomacySnapshot } from "../ai-diplomacy-stance/ai-diplomacy-stance-input.js";
import { evaluateAiDiplomacy, type AiDiplomacyContextSource } from "../ai-diplomacy-stance/ai-diplomacy-evaluation.js";
import { isOverrun } from "../ai-diplomacy-stance/ai-war-outlook.js";
import { ATTITUDE_RANK } from "../ai-diplomacy-stance/ai-diplomacy-opinion.js";
import { TRUCE_COOLDOWN_AFTER_ATTACK_MS } from "../ai-diplomacy-stance/ai-diplomacy-pricing.js";
import { aiAsksForPeace } from "../ai-diplomacy-stance/ai-diplomacy-temperament.js";
import { aiTruceCounters, type AiTruceCounters } from "../ai-truce-counters/ai-truce-counters.js";
import type { SocialState } from "../social-state/social-state.js";
import { extractAllianceRequestFromPayloads, extractTruceRequestFromPayloads, type SeededAiDiplomacyResponder } from "../seeded-ai-diplomacy-responder/seeded-ai-diplomacy-responder.js";

type Tile = Pick<PlayerSubscriptionSnapshot["tiles"][number], "x" | "y" | "ownerId">;
const neighbors = (tile: Tile): string[] => [
  `${wrapX(tile.x + 1, WORLD_WIDTH)},${tile.y}`, `${wrapX(tile.x - 1, WORLD_WIDTH)},${tile.y}`,
  `${tile.x},${wrapY(tile.y + 1, WORLD_HEIGHT)}`, `${tile.x},${wrapY(tile.y - 1, WORLD_HEIGHT)}`
];

export function aiDiplomacyNeighbors(tiles: readonly Tile[], playerId: string): string[] {
  const owners = new Map(tiles.map(tile => [`${tile.x},${tile.y}`, tile.ownerId]));
  const ids = new Set<string>();
  for (const tile of tiles) {
    if (tile.ownerId !== playerId) continue;
    for (const key of neighbors(tile)) {
      const owner = owners.get(key);
      if (owner && owner !== playerId && !owner.startsWith("barbarian-")) ids.add(owner);
    }
  }
  return [...ids].sort();
}

export function haveSharedVisibleEnemy(tiles: readonly Tile[], aiId: string, targetId: string, friendly: ReadonlySet<string>): boolean {
  const owners = new Map(tiles.map(tile => [`${tile.x},${tile.y}`, tile.ownerId]));
  const aiEnemies = new Set<string>(), targetEnemies = new Set<string>();
  for (const tile of tiles) {
    if (tile.ownerId !== aiId && tile.ownerId !== targetId) continue;
    const enemies = tile.ownerId === aiId ? aiEnemies : targetEnemies;
    for (const key of neighbors(tile)) {
      const owner = owners.get(key);
      if (owner && owner !== aiId && owner !== targetId && !friendly.has(owner)) enemies.add(owner);
    }
  }
  return [...aiEnemies].some(id => targetEnemies.has(id));
}

export type ProactiveAiDiplomacyDeps = {
  socialState: SocialState;
  aiPlayerIds: ReadonlySet<string>;
  fetchSnapshot: (id: string) => Promise<AiDiplomacySnapshot | undefined>;
  hasLiveSocket: (id: string) => boolean;
  nameForPlayerId?: (id: string) => Promise<string | undefined>;
  responder: SeededAiDiplomacyResponder;
  diplomacyContext: AiDiplomacyContextSource;
  syncForcedTruce?: (playerId: string, targetPlayerId: string) => Promise<void>;
  fanout: (payloads: Map<string, unknown[]>) => void;
  recordEvent: (level: "info" | "warn" | "error", name: string, payload?: Record<string, unknown>) => void;
  /** Defaults to the process's own (ai-truce-counters.ts). */
  truceCounters?: AiTruceCounters;
  /**
   * True once the season has ended: there is no diplomacy left to do, and an
   * ended season's snapshot is the full map, too big to fetch every tick.
   */
  seasonEnded?: () => Promise<boolean>;
};

/** One AI and at most one offer per tick. No per-player timers/caches;
 * pending requests, cooldowns and relationships belong to durable SocialState. */
export function createProactiveAiDiplomacy(deps: ProactiveAiDiplomacyDeps): { tick: () => Promise<void>; stop: () => void } {
  let cursor = 0;
  let running = false;
  let stopped = false;
  // Logged on change only, so an ended season doesn't flood the event buffer.
  let pausedForEndedSeason = false;
  return { stop: () => { stopped = true; }, tick: async () => {
    if (stopped || running || deps.aiPlayerIds.size === 0) return;
    running = true;
    try {
      const ended = deps.seasonEnded ? await deps.seasonEnded() : false;
      if (ended !== pausedForEndedSeason) {
        pausedForEndedSeason = ended;
        deps.recordEvent("info", ended ? "gateway_ai_diplomacy_paused_season_ended" : "gateway_ai_diplomacy_resumed");
      }
      if (ended || stopped) return;
      const ids = [...deps.aiPlayerIds];
      const round = Math.floor(cursor / ids.length);
      const aiId = ids[cursor % ids.length]!;
      cursor = (cursor + 1) % (ids.length * 1000);
      if (deps.hasLiveSocket(aiId)) return;
      const ai = await deps.fetchSnapshot(aiId);
      if (stopped || !ai?.player || deps.hasLiveSocket(aiId)) return;
      const social = deps.socialState.snapshotForPlayer(aiId);
      if (social.incomingTruceRequests[0]) {
        await deps.responder.maybeAutoRespondToSeededAiTruce(social.incomingTruceRequests[0]);
        return;
      }
      if (social.incomingAllianceRequests[0]) {
        await deps.responder.maybeAutoRespondToSeededAiAlliance(social.incomingAllianceRequests[0]);
        return;
      }
      if (social.outgoingAllianceRequests.length || social.outgoingTruceRequests.length) return;
      const friendly = new Set([...social.allies, ...social.activeTruces.map(t => t.otherPlayerId)]);
      const candidates = aiDiplomacyNeighbors(ai.tiles, aiId).filter(id => !friendly.has(id) &&
        !social.truceBreaksThisSeason.some(record => record.targetPlayerId === id) &&
        !social.activeAllianceBreaks.some(record => record.otherPlayerId === id) &&
        !social.offerCooldowns.some(cooldown => cooldown.targetPlayerId === id && cooldown.until > Date.now()));
      const targetId = candidates[round % candidates.length];
      if (!targetId) return;
      const target = await deps.fetchSnapshot(targetId);
      const targetName = await deps.nameForPlayerId?.(targetId) ?? target?.player?.name;
      // Awaited before the live-socket check: a human may claim this AI during any of these round trips.
      const context = await deps.diplomacyContext(targetId, aiId);
      if (stopped || !target?.player || !targetName || deps.hasLiveSocket(aiId)) return;
      const targetSocial = deps.socialState.snapshotForPlayer(targetId);
      const evaluation = evaluateAiDiplomacy({ aiPlayerId: aiId, aiName: ai.player.name ?? aiId,
        aiSnapshot: ai, requesterId: targetId, requesterSnapshot: target,
        ...context });
      if (!evaluation) return;
      const { stance } = evaluation;
      const aiLand = ai.tiles.filter(tile => tile.ownerId === aiId).length;
      const targetLand = target.tiles.filter(tile => tile.ownerId === targetId).length;
      // Alliances need a common enemy and a partner no larger than the AI.
      // A threatened AI asks for peace instead.
      // An AI that would only ally for tribute (below Pleased) doesn't propose one.
      const alliance = !evaluation.allianceRefusal && ATTITUDE_RANK[evaluation.opinion.attitude] >= ATTITUDE_RANK.PLEASED && social.allies.length < 2 && aiLand >= targetLand && targetLand > 0 &&
        stance.kind !== "SEEKING_PEACE" && stance.kind !== "DISTRUSTFUL" &&
        haveSharedVisibleEnemy(ai.tiles, aiId, targetId, new Set([...friendly, ...targetSocial.allies, ...targetSocial.activeTruces.map(t => t.otherPlayerId)]));
      // The AI may accept a truce right after being attacked, but it doesn't go asking the attacker for one --
      // unless it is being overrun with no reload that could stop it (ai-war-outlook.ts): then it sues at once.
      const freshlyAttacked = context.memory.lastPlayerAttackAt !== undefined && context.now - context.memory.lastPlayerAttackAt < TRUCE_COOLDOWN_AFTER_ATTACK_MS;
      const suing = evaluation.outlook.kind === "SUE_FOR_PEACE" && evaluation.opinion.war.aiLosing;
      const wantsPeace = !evaluation.truceRefusal && (suing || (!freshlyAttacked && aiAsksForPeace(stance.kind, evaluation.temperament)));
      // It doesn't ask away its last open front (ai-last-front.ts), unless it is being overrun.
      const withheld = wantsPeace && !isOverrun(evaluation.outlook) && evaluation.front === "LAST_FRONT";
      const peace = wantsPeace && !withheld;
      const count = (outcome: "offered" | "withheld_last_front"): void => (deps.truceCounters ?? aiTruceCounters).increment({
        outcome, stance: stance.kind, front: evaluation.front, counterparty: deps.aiPlayerIds.has(targetId) ? "ai" : "human" });
      if (withheld && !alliance) count("withheld_last_front");
      // A losing AI's price is negative: it puts that payment in its own offer (rechecked on accept, ai-offer-recheck.ts).
      const payment = peace && !alliance ? Math.max(0, -(evaluation.pricing.required.truce12 ?? 0)) : 0;
      if (!alliance && !peace) return;
      if (peace && ai.player.domainIds?.includes("afc-chancery-4") && deps.syncForcedTruce && (social.forcedTruceCooldownUntil ?? 0) <= Date.now()) {
        const forced = deps.socialState.forceTruce(aiId, targetId);
        if (forced.ok) { await deps.syncForcedTruce(aiId, targetId); deps.fanout(forced.payloadsByPlayerId); return; }
      }
      // The AI only proposes to a House no bigger than itself, and it demands fealty: it is the liege.
      const result = alliance ? deps.socialState.requestAlliance(aiId, targetName, { fealtyStanding: "DEMAND" })
        : deps.socialState.requestTruce(aiId, targetName, 12, payment > 0 ? { targetPlayerId: targetId, terms: { give: { gold: payment }, ask: { gold: 0 } } } : undefined);
      if (!result.ok) {
        deps.recordEvent("info", "gateway_ai_diplomacy_offer_blocked", { aiPlayerId: aiId, targetId, code: result.code });
        return;
      }
      deps.recordEvent("info", "gateway_ai_diplomacy_offer", { aiPlayerId: aiId, targetId, kind: alliance ? "alliance" : "truce", ...(payment > 0 ? { payment, suing } : {}) });
      if (!alliance) count("offered");
      deps.fanout(result.payloadsByPlayerId);
      if (alliance) await deps.responder.maybeAutoRespondToSeededAiAlliance(extractAllianceRequestFromPayloads(result.payloadsByPlayerId, aiId));
      else await deps.responder.maybeAutoRespondToSeededAiTruce(extractTruceRequestFromPayloads(result.payloadsByPlayerId, aiId));
    } catch (error) {
      deps.recordEvent("warn", "gateway_ai_diplomacy_tick_failed", { error: error instanceof Error ? error.message : String(error) });
    } finally { running = false; }
  } };
}
