// What the diplomacy trade screen needs from the client, and the treaty
// buttons it shows. Split out of client-diplomacy-trade.ts (line cap).
import type { DiplomacyGoods, DiplomacyTownRef, ResourceSupplyAgreementStatus, ResourceSupplyOffer, ResourceTradeOffer } from "@border-empires/shared";
import type { ChronicleWarCounts } from "./client-diplomacy-trade-view.js";
import type { AllianceFealty } from "@border-empires/shared";
import { fealtyLookupFor, type FealtyLookup, type FealtyState } from "../client-fealty/client-fealty.js";
import { recordedFealtyLookupFor, swornLiegeIds, type RecordedFealtyState } from "../client-fealty/client-fealty-recorded.js";
import { ownAttackUnderWay, type AttackEnRouteState } from "../client-attack-en-route-gate/client-attack-en-route-gate.js";
import { dropCounteredOffer, type CounteredOfferState } from "./client-countered-offer-drop.js";

export type DiplomacyTradeDeps = {
  /** Sends a client message; false when not signed in yet. */
  send: (payload: unknown, notSignedInMessage: string) => boolean;
  ownHoldings: () => DiplomacyGoods;
  /** When your current truce with this empire began and ends, if you have one: a truce offer then extends it. */
  runningTruce?: (targetPlayerId: string | undefined, targetName: string) => { startedAt: number; endsAt: number } | undefined;
  /** True when you are already allied with this empire: the screen then offers goods only, no truce or alliance. */
  isAlly?: (targetPlayerId: string | undefined) => boolean;
  activeSupply?: () => { ownId: string; agreements: readonly ResourceSupplyAgreementStatus[]; offers?: readonly ResourceTradeOffer[] };
  /** This empire's row in your last-fetched Chronicle, so the war tally shows the Chronicle's own tile counts. */
  chronicleRival?: (targetPlayerId: string) => ChronicleWarCounts | undefined;
  /**
   * The side a fealty offer to the target starts on: the recorded side of a
   * pending offer between you (a counter keeps it), else by size (swear to a
   * House your size or bigger, demand of a smaller one). The player can switch.
   * A House already sworn to another liege starts on Demand, a counter too (Run 7 Day 15).
   */
  fealtyWith?: FealtyLookup;
  /** True while your own attack is on this town: the server refuses to hand over a town that is being fought over. */
  attackingTown?: (town: DiplomacyTownRef) => boolean;
  /** True when you are already sworn to a liege other than this House: the deal says so beside Swear fealty. */
  swornElsewhere?: (targetPlayerId: string | undefined) => boolean;
};

type TradeDepsState = CounteredOfferState & Partial<AttackEnRouteState> & {
  resourceTradeOffers?: readonly ResourceTradeOffer[];
  me?: string;
  resourceTradeAgreements?: readonly ResourceSupplyAgreementStatus[];
  gold: number;
  resourceTradeHoldings?: ResourceSupplyOffer | undefined;
  activeTruces?: ReadonlyArray<{ otherPlayerId: string; otherPlayerName: string; startedAt: number; endsAt: number }>;
  allies?: readonly string[];
  activityDashboard?: { timeline?: { rivals?: ReadonlyArray<ChronicleWarCounts & { playerId: string }> } | undefined };
  leaderboard?: FealtyState["leaderboard"];
  allianceFealty?: Readonly<Record<string, AllianceFealty>>;
  outgoingAllianceRequests?: ReadonlyArray<RecordedRequest>;
};

const knowsAttacks = <T extends TradeDepsState>(state: T): state is T & AttackEnRouteState =>
  state.outgoingMusterAttacksByTile !== undefined && state.musterTransitByCommand !== undefined && state.deferredAttackByCommand !== undefined && state.detachedAttacksByCommandId !== undefined;

type RecordedRequest = { fromPlayerId: string; toPlayerId: string; fealty?: AllianceFealty };
const isRecordedRequest = (request: { id: string }): request is { id: string } & RecordedRequest =>
  typeof (request as Partial<RecordedRequest>).fromPlayerId === "string" && typeof (request as Partial<RecordedRequest>).toPlayerId === "string";

const bondRecords = (state: TradeDepsState): Pick<RecordedFealtyState, "me" | "allies" | "allianceFealty"> => ({
  me: state.me,
  allies: state.allies ?? [],
  ...(state.allianceFealty ? { allianceFealty: state.allianceFealty } : {})
});

/**
 * Trade-screen deps from the client's own state: every truce/alliance entry
 * point (tile menu, Diplomacy screen) opens the screen with these, so none of
 * them sends an offer without terms and the AI's verdict.
 */
export const diplomacyTradeDepsFor = (state: TradeDepsState, send: DiplomacyTradeDeps["send"]): DiplomacyTradeDeps => ({
  // A sent counter replaces the offer it answers, so that offer leaves the dock and Diplomacy at once.
  send: (payload, notSignedInMessage) => {
    const sent = send(payload, notSignedInMessage);
    if (sent) dropCounteredOffer(state, payload);
    return sent;
  },
  fealtyWith: (otherPlayerId) => {
    const recorded = bondRecords(state);
    const side = recordedFealtyLookupFor({
      ...recorded,
      incomingAllianceRequests: (state.incomingAllianceRequests ?? []).filter(isRecordedRequest),
      outgoingAllianceRequests: state.outgoingAllianceRequests ?? []
    })(otherPlayerId) ?? fealtyLookupFor({ me: state.me ?? "", leaderboard: state.leaderboard })(otherPlayerId);
    // A bond keeps its record; a new offer or a counter from a House already sworn elsewhere starts on Demand.
    const bound = otherPlayerId !== undefined && recorded.allies.includes(otherPlayerId);
    return side === "SWEAR" && !bound && swornLiegeIds(recorded, otherPlayerId).length > 0 ? "DEMAND" : side;
  },
  attackingTown: ({ x, y }) => knowsAttacks(state) && ownAttackUnderWay(state, x, y),
  swornElsewhere: (targetPlayerId) => swornLiegeIds(bondRecords(state), targetPlayerId).length > 0,
  chronicleRival: (targetPlayerId) => state.activityDashboard?.timeline?.rivals?.find((rival) => rival.playerId === targetPlayerId),
  runningTruce: (targetPlayerId, targetName) =>
    state.activeTruces?.find((t) => (targetPlayerId ? t.otherPlayerId === targetPlayerId : t.otherPlayerName.toLocaleLowerCase() === targetName.toLocaleLowerCase())),
  isAlly: (targetPlayerId) => targetPlayerId !== undefined && (state.allies ?? []).includes(targetPlayerId),
  activeSupply: () => ({ ownId: state.me ?? "", agreements: state.resourceTradeAgreements ?? [], offers: state.resourceTradeOffers ?? [] }),
  ownHoldings: () => ({
    ...(state.resourceTradeHoldings ? { resources: state.resourceTradeHoldings } : {}),
    gold: Math.max(0, Math.floor(state.gold))
  })
});

/** Swearing again is allowed (a House may have several lieges), so a note, not a disabled button. */
export const SWORN_ELSEWHERE_NOTE = `<p class="diplomacy-trade-allied-note" data-trade-sworn-note>Already sworn to a liege, so this starts on Demand.</p>`;

/**
 * The Truce / Swear fealty / Demand fealty buttons on the deal's left: every
 * bond has one liege, and the sender picks which side it takes (owner,
 * 2026-11-29). A House already bound to you gets a note instead: playtest
 * 2026-11-13 (pt-diplomat) found an ally's screen still offering both and
 * pricing a bond that already existed.
 */
export const treatyButtonsHtml = (input: { allied: boolean; inTruce: boolean; fits: (hours: 12 | 24) => boolean; capTitle: string; swornElsewhere?: boolean }): string => {
  if (input.allied) return `<p class="diplomacy-trade-allied-note" data-trade-allied>Already bound by fealty. Trade goods below.</p>`;
  const truceButton = (hours: 12 | 24): string =>
    input.inTruce
      ? `<button type="button" data-trade-kind="truce:${hours}"${input.fits(hours) ? "" : ` disabled title="${input.capTitle}"`}>Extend ${hours}h</button>`
      : `<button type="button" data-trade-kind="truce:${hours}">Truce ${hours}h</button>`;
  // The greyed button said why only in a hover title, which a phone never shows (playtest day 6: "greyed, no reason").
  const capNote = !input.inTruce || input.fits(24)
    ? ""
    : `<p class="diplomacy-trade-allied-note" data-trade-cap-note>${input.fits(12) ? "Only 12h fits." : "Can't extend."} ${input.capTitle}</p>`;
  return `${truceButton(12)}${truceButton(24)}
          <button type="button" data-trade-kind="alliance:SWEAR" title="You become their sworn House">Swear fealty</button>
          <button type="button" data-trade-kind="alliance:DEMAND" title="You become their liege">Demand fealty</button>${capNote}${input.swornElsewhere ? SWORN_ELSEWHERE_NOTE : ""}`;
};
