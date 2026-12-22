// Run 7 PR 11 (diplomat ×3, oldphone, spender): truces lapsed and offers expired
// overnight, and the player loaded the game to no notice of either.
import type { PersonalActivityCard, PersonalActivityDiplomacyEvent, PersonalActivityTimeline } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { AWAY_DIPLOMACY_HEADING, awayDiplomacyLines, type AwayDiplomacyInput } from "./client-hud-v2-chronicle-away-diplomacy.js";
import { chronicleHtml } from "./client-hud-v2-chronicle.js";

const diplomacy = (id: string, at: number, event: PersonalActivityDiplomacyEvent, counterparty: string, byPlayerId?: string): PersonalActivityCard => ({
  kind: "DIPLOMACY", id, occurredAt: at, event, counterpartyPlayerId: counterparty, counterpartyName: `${counterparty} (old name)`, ...(byPlayerId ? { byPlayerId } : {})
});

const names = (id: string): string | undefined => ({ konrad: "Konrad", maren: "Maren" })[id];
const input = (cards: PersonalActivityCard[], extra: Partial<AwayDiplomacyInput> = {}): AwayDiplomacyInput =>
  ({ me: "me", cards, awaySince: 500, awayUntil: 900, nameOf: names, ...extra });

const timeline = (cards: PersonalActivityCard[]): PersonalActivityTimeline => ({
  playerId: "me", from: 0, to: 1_000,
  summary: { tilesClaimed: 0, tilesLost: 0, waystationsActivated: 0, townsCaptured: 0, townsLost: 0, buildingsCompleted: 0 },
  goldPlundered: 0, goldRaidedFromYou: 0, manpowerSpentAttacking: 0, cards, truncated: false
});

const yours = (cards: PersonalActivityCard[]): string => chronicleHtml({
  me: "me", timeline: timeline(cards), loading: false, error: undefined, rivalFilter: "", selectedId: undefined,
  nameOf: names, colorOf: () => undefined, techName: () => undefined, nowMs: 1_000, awaySince: 500, awayUntil: 900
});

describe("While you were away: lapsed diplomacy", () => {
  it("lists an offer that expired before load, from either side", () => {
    const html = yours([diplomacy("e1", 700, "TRUCE_OFFER_EXPIRED", "maren", "maren"), diplomacy("e2", 650, "TRUCE_OFFER_EXPIRED", "konrad", "me")]);
    expect(html).toContain(AWAY_DIPLOMACY_HEADING);
    expect(html).toContain("Maren's truce offer expired.");
    expect(html).toContain("Your truce offer to Konrad expired.");
  });

  it("lists a truce that ended before load, above the rows", () => {
    const html = yours([diplomacy("t1", 700, "TRUCE_ENDED", "maren")]);
    expect(html).toContain("Truce with Maren ended.");
    expect(html.indexOf(AWAY_DIPLOMACY_HEADING)).toBeLessThan(html.indexOf("v2c-summary"));
  });

  it("names a rival who broke the truce, but not the player's own break", () => {
    expect(awayDiplomacyLines(input([diplomacy("b1", 700, "TRUCE_BROKEN", "konrad", "konrad"), diplomacy("b2", 710, "TRUCE_BROKEN", "maren", "me")])))
      .toEqual(["Konrad broke your truce."]);
  });

  it("leaves out what the player already saw or saw happen this session", () => {
    const cards = [diplomacy("seen", 400, "TRUCE_ENDED", "maren"), diplomacy("here", 950, "TRUCE_ENDED", "konrad"), diplomacy("o", 700, "TRUCE_OFFERED", "konrad", "konrad")];
    expect(awayDiplomacyLines(input(cards))).toEqual([]);
    expect(yours(cards)).not.toContain(AWAY_DIPLOMACY_HEADING);
  });

  it("doesn't call a truce that gave way to fealty an ending", () => {
    expect(awayDiplomacyLines(input([diplomacy("f", 700, "ALLIANCE_FORMED", "maren", "maren"), diplomacy("t", 700, "TRUCE_ENDED", "maren"), diplomacy("k", 700, "TRUCE_ENDED", "konrad")])))
      .toEqual(["Truce with Konrad ended."]);
  });

  it("says each lapse once and folds a long list", () => {
    const cards = ["a", "b", "c", "d", "e", "f"].map((id, i) => diplomacy(id, 600 + i, "TRUCE_ENDED", id));
    cards.push(diplomacy("dup", 610, "TRUCE_ENDED", "a"));
    const lines = awayDiplomacyLines(input(cards));
    expect(lines).toHaveLength(5);
    expect(lines.at(-1)).toBe("+2 more below.");
  });
});
