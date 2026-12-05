import { aiEnvoyAlreadyShown, type AiEnvoyShownRecord, type ClientMessage } from "@border-empires/shared";
import type { StoredMetPlayers } from "../player-profile-store/met-players-profile.js";
import type { SocialSnapshot } from "../social-state/social-state-types.js";

// Deals need contact (owner decision 2026-11-30): a truce, fealty or resource
// trade offer to a House the sender has never met is refused. A playtester got
// AI Houses to swear fealty without ever meeting them.
//
// "Met" mirrors the client's Diplomacy list (docs/game-mechanics.md, Met
// empires): the met set stored on the sender's profile for the current season
// (client-reported, so this stops accidents rather than a determined cheater),
// plus the gateway's own records: any pact, break or pending offer either way,
// a first-contact envoy card it sent, and combat with an AI it remembers.
// Answering an offer you received (ACCEPT / REJECT) is not gated, and a counter
// always has the offer it answers as contact. AI-initiated offers never pass
// through here.

export const DIPLOMACY_NOT_MET_CODE = "DIPLOMACY_NOT_MET";
export const DIPLOMACY_NOT_MET_MESSAGE = "Meet them first.";

export const DIPLOMACY_CONTACT_OUTCOMES = ["refused_truce", "refused_alliance", "refused_trade", "season_unknown"] as const;
export type DiplomacyContactOutcome = (typeof DIPLOMACY_CONTACT_OUTCOMES)[number];

export const createDiplomacyContactCounters = () => {
  const totals = Object.fromEntries(DIPLOMACY_CONTACT_OUTCOMES.map((outcome) => [outcome, 0])) as Record<DiplomacyContactOutcome, number>;
  return {
    increment: (outcome: DiplomacyContactOutcome): void => { totals[outcome] += 1; },
    snapshot: (): Readonly<Record<DiplomacyContactOutcome, number>> => ({ ...totals }),
    /** Starts and ends with a newline, like the other sources /metrics appends. */
    renderPrometheus: (): string =>
      "\n" + ["# TYPE gateway_diplomacy_contact_total counter", ...DIPLOMACY_CONTACT_OUTCOMES.map((outcome) => `gateway_diplomacy_contact_total{outcome="${outcome}"} ${totals[outcome]}`)].join("\n") + "\n"
  };
};
export type DiplomacyContactCounters = ReturnType<typeof createDiplomacyContactCounters>;
/** The process's counters, appended to /metrics (http-routes.ts). */
export const diplomacyContactCounters = createDiplomacyContactCounters();

type GatedKind = "truce" | "alliance" | "trade";
type GatedMessage = Extract<ClientMessage, { type: "TRUCE_REQUEST" | "ALLIANCE_REQUEST" | "RESOURCE_TRADE_REQUEST" }>;

const gatedKind = (message: ClientMessage): GatedKind | undefined =>
  message.type === "TRUCE_REQUEST" ? "truce" : message.type === "ALLIANCE_REQUEST" ? "alliance" : message.type === "RESOURCE_TRADE_REQUEST" ? "trade" : undefined;

/** Every House the gateway's own social records tie this player to: pacts, breaks and pending offers, either way. */
export const socialContactIds = (snapshot: SocialSnapshot): Set<string> => {
  const ids = new Set<string>(snapshot.allies);
  for (const row of [...snapshot.activeAllianceBreaks, ...snapshot.recentAllianceBreaks, ...snapshot.activeTruces]) ids.add(row.otherPlayerId);
  for (const row of snapshot.truceBreaksThisSeason) ids.add(row.targetPlayerId);
  for (const row of [...snapshot.incomingAllianceRequests, ...snapshot.outgoingAllianceRequests, ...snapshot.incomingTruceRequests, ...snapshot.outgoingTruceRequests, ...(snapshot.resourceTradeOffers ?? [])]) {
    ids.add(row.fromPlayerId);
    ids.add(row.toPlayerId);
  }
  return ids;
};

export type DiplomacyContactGateDeps = {
  resolvePlayerById: (playerId: string) => { id: string } | undefined;
  resolvePlayerByName: (playerName: string) => { id: string } | undefined;
  socialSnapshot: (playerId: string) => SocialSnapshot;
  /** The sender's profile (cached): its met set and the envoy cards it was shown. */
  profileOf: (playerId: string) => Promise<(StoredMetPlayers & AiEnvoyShownRecord) | undefined>;
  /** The running season's id, or undefined when it can't be read. */
  currentSeasonId: () => Promise<string | undefined>;
  /** True when the gateway remembers combat between the two (it tracks AI pairs only). */
  foughtWith: (playerId: string, targetPlayerId: string) => boolean;
  counters?: DiplomacyContactCounters;
  recordGatewayEvent?: (level: "info", event: string, payload: Record<string, unknown>) => void;
};

export type DiplomacyContactRefusal = { type: "ERROR"; code: typeof DIPLOMACY_NOT_MET_CODE; message: string };

/**
 * The refusal to send for an offer to a House the sender hasn't met, or
 * undefined to let the message through (not an offer, an unknown target --
 * the offer path rejects that itself -- or a House already met).
 */
export const createDiplomacyContactGate = (deps: DiplomacyContactGateDeps) => {
  const counters = deps.counters ?? diplomacyContactCounters;
  const hasMet = async (playerId: string, targetId: string): Promise<boolean> => {
    if (socialContactIds(deps.socialSnapshot(playerId)).has(targetId) || deps.foughtWith(playerId, targetId)) return true;
    const [profile, seasonId] = await Promise.all([deps.profileOf(playerId).catch(() => undefined), deps.currentSeasonId().catch(() => undefined)]);
    if (!profile) return false;
    // Season unreadable (simulation down): trust the stored set rather than refuse every deal.
    if (!seasonId) counters.increment("season_unknown");
    const metThisSeason = !seasonId || profile.metPlayersSeasonId === seasonId;
    if (metThisSeason && (profile.metPlayerIds ?? []).includes(targetId)) return true;
    return seasonId !== undefined && aiEnvoyAlreadyShown(profile, seasonId, targetId);
  };
  return async (message: ClientMessage, playerId: string): Promise<DiplomacyContactRefusal | undefined> => {
    const kind = gatedKind(message);
    if (!kind) return undefined;
    const offer = message as GatedMessage;
    const target = (offer.targetPlayerId ? deps.resolvePlayerById(offer.targetPlayerId) : undefined) ?? deps.resolvePlayerByName(offer.targetPlayerName);
    if (!target || target.id === playerId || (await hasMet(playerId, target.id))) return undefined;
    counters.increment(`refused_${kind}`);
    deps.recordGatewayEvent?.("info", "gateway_diplomacy_offer_not_met_refused", { kind, playerId, targetPlayerId: target.id });
    return { type: "ERROR", code: DIPLOMACY_NOT_MET_CODE, message: DIPLOMACY_NOT_MET_MESSAGE };
  };
};
export type DiplomacyContactGate = ReturnType<typeof createDiplomacyContactGate>;
