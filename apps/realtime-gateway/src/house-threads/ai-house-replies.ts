import { aiTemperamentForId, type AiTemperamentKind } from "../ai-diplomacy-stance/ai-diplomacy-temperament.js";
import type { HouseThreadStore } from "./house-thread-store.js";

// AI Houses take messages like any House (owner decision, First-15 round 4): a thread must never give away which
// Houses are AI. Now and then one answers with a short line in character, the way a busy noble would, so it reads
// like a quiet human ruler rather than a bot: at most one roll per thread every few hours, a 30% chance on that
// roll, and the reply lands minutes later. The voice follows the AI's diplomatic temperament
// (ai-diplomacy-temperament.ts). Lines are rival nobles competing for the Court: proud, transactional or
// threatening, never chatty. They never promise anything the AI's diplomacy would not do.
//
// Bounded (state-and-persistence-discipline.md): one entry per thread rolled in the last AI_REPLY_COOLDOWN_MS,
// pruned by prune() and capped at MAX_TRACKED_AI_REPLY_THREADS; pending timers are at most one per thread.

export const AI_REPLY_CHANCE = 0.3;
export const AI_REPLY_COOLDOWN_MS = 4 * 60 * 60_000;
export const AI_REPLY_DELAY_MIN_MS = 3 * 60_000;
export const AI_REPLY_DELAY_MAX_MS = 20 * 60_000;
export const MAX_TRACKED_AI_REPLY_THREADS = 10_000;

export type AiReplyVoice = "warlike" | "measured" | "merchant";

const VOICE_BY_TEMPERAMENT: Record<AiTemperamentKind, AiReplyVoice> = {
  WARLIKE: "warlike",
  VENGEFUL: "warlike",
  MERCHANT: "merchant",
  MEASURED: "measured",
  PEACEABLE: "measured"
};

export const AI_REPLY_LINES: Readonly<Record<AiReplyVoice, readonly string[]>> = {
  warlike: [
    "Your words are noted. My banners are not swayed by them.",
    "Speak plainly or not at all. My captains have work to do.",
    "Mind your border. I mind mine with steel.",
    "Bold of you to write. Bolder still to cross me.",
    "The Court rewards strength, not letters.",
    "If you want an answer, you will have it on the field."
  ],
  measured: [
    "Received. My council will weigh it in time.",
    "Noted. Keep to your lands and we have no quarrel.",
    "The Court favours the patient. So do I.",
    "Your message reached me. Deeds will say more.",
    "I have a sector to win. Be brief, and be useful.",
    "We shall see where this contest leaves us both."
  ],
  merchant: [
    "Words are cheap. Bring terms.",
    "If there is Coin in it, send an offer.",
    "My ledgers are full. Make it worth my while.",
    "Send figures, not pleasantries.",
    "Everything has a price. Name yours.",
    "An offer on the table outweighs a letter in my hand."
  ]
};

export const aiReplyVoiceFor = (aiPlayerId: string): AiReplyVoice => VOICE_BY_TEMPERAMENT[aiTemperamentForId(aiPlayerId).kind];

export const aiHouseReplyDiagnostics = { rolled: 0, scheduled: 0, sent: 0, skippedPiloted: 0, skippedCapacity: 0 };

export type AiHouseRepliesDeps = {
  store: HouseThreadStore;
  /** An AI someone is playing from a live socket answers for itself. */
  hasLiveSocket: (playerId: string) => boolean;
  now: () => number;
  random: () => number;
  setTimer: (task: () => void, delayMs: number) => { clear: () => void };
  recordGatewayEvent: (level: "info" | "warn" | "error", event: string, payload?: Record<string, unknown>) => void;
};

export type AiHouseReplies = {
  /** A message to an AI House just landed; maybe schedules its reply. */
  onMessageToAi: (fromPlayerId: string, aiPlayerId: string) => void;
  /** Forgets threads whose cooldown has passed. */
  prune: () => void;
  /** Cancels pending replies (shutdown, tests). */
  stop: () => void;
  trackedThreads: () => number;
};

export const createAiHouseReplies = (deps: AiHouseRepliesDeps): AiHouseReplies => {
  const rolledAt = new Map<string, number>();
  const pending = new Map<string, { clear: () => void }>();
  const keyOf = (playerId: string, aiPlayerId: string): string => `${aiPlayerId}\u0000${playerId}`;

  const reply = (playerId: string, aiPlayerId: string): void => {
    pending.delete(keyOf(playerId, aiPlayerId));
    if (deps.hasLiveSocket(aiPlayerId)) {
      aiHouseReplyDiagnostics.skippedPiloted += 1;
      return;
    }
    const lines = AI_REPLY_LINES[aiReplyVoiceFor(aiPlayerId)];
    const text = lines[Math.floor(deps.random() * lines.length) % lines.length] ?? lines[0]!;
    try {
      deps.store.append({ fromPlayerId: aiPlayerId, toPlayerId: playerId, at: deps.now(), kind: "message", text });
      aiHouseReplyDiagnostics.sent += 1;
      deps.recordGatewayEvent("info", "gateway_house_ai_reply", { aiPlayerId, sentTotal: aiHouseReplyDiagnostics.sent });
    } catch (error) {
      deps.recordGatewayEvent("error", "gateway_house_ai_reply_failed", { error: String(error) });
    }
  };

  return {
    onMessageToAi(playerId, aiPlayerId) {
      const key = keyOf(playerId, aiPlayerId);
      const now = deps.now();
      const last = rolledAt.get(key);
      if (pending.has(key) || (last !== undefined && now - last < AI_REPLY_COOLDOWN_MS)) return;
      if (last === undefined && rolledAt.size >= MAX_TRACKED_AI_REPLY_THREADS) {
        aiHouseReplyDiagnostics.skippedCapacity += 1;
        return;
      }
      rolledAt.set(key, now);
      aiHouseReplyDiagnostics.rolled += 1;
      if (deps.random() >= AI_REPLY_CHANCE) return;
      const delayMs = AI_REPLY_DELAY_MIN_MS + Math.floor(deps.random() * (AI_REPLY_DELAY_MAX_MS - AI_REPLY_DELAY_MIN_MS));
      pending.set(key, deps.setTimer(() => reply(playerId, aiPlayerId), delayMs));
      aiHouseReplyDiagnostics.scheduled += 1;
    },
    prune() {
      const now = deps.now();
      for (const [key, at] of rolledAt) if (now - at >= AI_REPLY_COOLDOWN_MS && !pending.has(key)) rolledAt.delete(key);
    },
    stop() {
      for (const timer of pending.values()) timer.clear();
      pending.clear();
    },
    trackedThreads: () => rolledAt.size
  };
};
