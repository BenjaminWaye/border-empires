// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AiDiplomacyPricing } from "@border-empires/shared";

import {
  closeDiplomacyTradeScreen,
  diplomacyTradeDepsFor,
  openDiplomacyTradeScreen,
  receiveDiplomacyStance,
  setDiplomacyOfferCooldowns,
  TRADE_HOLDINGS_CHECK_MS
} from "./client-diplomacy-trade.js";
import { createInitialState } from "../client-state/client-state.js";
import { diplomacyTermsLineHtml } from "./client-diplomacy-terms-html.js";
import { suggestedDeal, tradeVerdict, warTally, type DiplomacyStanceReply, type TradeSelection } from "./client-diplomacy-trade-view.js";

const pricing: AiDiplomacyPricing = { required: { truce12: 40, truce24: 60, alliance: null }, aiHoldings: { gold: 30 } };
const aiReply: DiplomacyStanceReply = {
  found: true,
  targetPlayerName: "Milo",
  targetPlayerId: "ai-1",
  ai: true,
  stance: { kind: "WARY", reason: "Milo is wary of you." },
  attitude: { level: "ANNOYED", score: -20, modifiers: [{ label: "You took 2 of our tiles", value: -8 }, { label: "Our borders are contested", value: -10 }] },
  war: { atWar: true, aiWinning: true, aiLosing: false, tilesTakenFromAi: 2, tilesTakenByAi: 5 },
  allianceRefusal: "Milo doesn't think well enough of you for a bond of fealty.",
  pricing
};
const selection = (giveGold = 0, kind: TradeSelection["kind"] = "truce", durationHours: 12 | 24 = 12): TradeSelection => ({
  kind,
  durationHours,
  terms: { give: { gold: giveGold }, ask: { gold: 0 } }
});
const verdict = (overrides: Partial<Parameters<typeof tradeVerdict>[0]>) =>
  tradeVerdict({ targetName: "Milo", reply: aiReply, selection: selection(), own: { gold: 100 }, cooldownRemainingMs: 0, ...overrides });

describe("temperament line", () => {
  afterEach(() => closeDiplomacyTradeScreen());
  const line = (): HTMLElement => document.querySelector<HTMLElement>("[data-trade-temperament]")!;

  it("shows an AI's temperament once the stance arrives", () => {
    openDiplomacyTradeScreen({ targetName: "Milo", kind: "truce", durationHours: 12 }, { send: vi.fn(), ownHoldings: () => ({ gold: 0 }) });
    expect(line().hidden).toBe(true);
    receiveDiplomacyStance({ ...aiReply, temperament: { label: "Merchant", traits: "Cheaper truces, gifts go further" } } as DiplomacyStanceReply);
    expect(line().hidden).toBe(false);
    expect(line().textContent).toBe("By nature: Merchant · Cheaper truces, gifts go further");
  });

  it("stays hidden for a gateway that sends none", () => {
    openDiplomacyTradeScreen({ targetName: "Milo", kind: "truce", durationHours: 12 }, { send: vi.fn(), ownHoldings: () => ({ gold: 0 }) });
    receiveDiplomacyStance(aiReply);
    expect(line().hidden).toBe(true);
  });
});

describe("tradeVerdict", () => {
  // Fast playtest run 14, pt-grandparent: "would accept" in green, then declined twice while their own attack was on the town.
  it("says a town asked back can't change hands while your attack is on it", () => {
    const back: TradeSelection = { ...selection(90), terms: { give: { gold: 90 }, ask: { gold: 0, towns: [{ x: 4, y: 4 }] } } };
    const reply = { ...aiReply, pricing: { ...pricing, aiTownValues: [{ x: 4, y: 4, value: 20 }] } };
    expect(verdict({ reply, selection: back })).toMatchObject({ tone: "good" });
    expect(verdict({ reply, selection: back, attackingTown: ({ x }) => x === 4 })).toMatchObject({ tone: "bad", canSend: true, text: "Milo would accept, but your attack on the town has to end first." });
    expect(verdict({ reply, selection: back, attackingTown: () => false }).tone).toBe("good");
    const state = createInitialState();
    const attacking = (): boolean | undefined => diplomacyTradeDepsFor(state, vi.fn()).attackingTown?.({ x: 4, y: 4 });
    expect(attacking()).toBe(false);
    state.capture = { startAt: Date.now(), resolvesAt: Date.now() + 5_000, target: { x: 4, y: 4 }, actionType: "ATTACK" };
    expect(attacking()).toBe(true);
  });

  it("blocks truce sending during a lockout even when the AI would accept the price", () => {
    const reason = "You recently broke a truce.";
    const reply = { ...aiReply, truceLockout: { until: 2_000, reason } };
    expect(verdict({ reply, selection: selection(40), nowMs: 1_999 })).toMatchObject({ canSend: false, text: reason });
    expect(verdict({ reply, selection: selection(40), nowMs: 2_000 })).toMatchObject({ canSend: true });
  });

  it("previews an AI's answer with the shared pricing rules", () => {
    expect(verdict({ selection: selection(40) })).toEqual(expect.objectContaining({ tone: "good", text: "Milo would accept a 12h truce on these terms." }));
    expect(verdict({})).toEqual(expect.objectContaining({ tone: "bad", text: "Milo would refuse: wants about 40 more coin." }));
    expect(verdict({ selection: selection(0, "alliance") }).text).toBe("Milo doesn't think well enough of you for a bond of fealty.");
    const askingForCoin = { kind: "alliance" as const, durationHours: 12 as const, terms: { give: { gold: 0 }, ask: { gold: 5 } } };
    const friendly = { ...aiReply, pricing: { ...pricing, required: { ...pricing.required, alliance: 0 } } };
    expect(verdict({ reply: friendly, selection: askingForCoin }).text).toBe("Milo won't give anything to enter a bond of fealty.");
  });

  // A player with 10 coin is told the price is out of reach, not suggested a deal they can't pay.
  it("says when the price is more than the player can offer", () => {
    expect(verdict({ own: { gold: 10 } })).toEqual(
      expect.objectContaining({ text: "Milo wants about 40 coin for this, more than you can offer.", canSend: true })
    );
    expect(suggestedDeal(aiReply, selection(), { gold: 10 })).toBeUndefined();
  });

  it("blocks sending during the re-offer cooldown and when giving more than you hold", () => {
    expect(verdict({ cooldownRemainingMs: 23 * 60_000 + 1 })).toEqual(expect.objectContaining({ canSend: false, sendLabel: "Can offer again in 24m" }));
    expect(verdict({ selection: selection(500) })).toEqual(expect.objectContaining({ canSend: false }));
  });

  it("has no prediction for human players or unreadable AIs, but still allows sending", () => {
    expect(verdict({ reply: { found: true, targetPlayerName: "Valka", targetPlayerId: "p2", ai: false }, targetName: "Valka" })).toEqual(
      expect.objectContaining({ tone: "neutral", canSend: true })
    );
    expect(verdict({ reply: { ...aiReply, pricing: undefined } } as never)).toEqual(expect.objectContaining({ tone: "neutral", canSend: true }));
  });
});

describe("suggestedDeal", () => {
  const empty = { give: { gold: 0 }, ask: { gold: 0 } };

  it("offers the least of the player's coin that meets the AI's price", () => {
    expect(suggestedDeal(aiReply, selection(), { gold: 100 })).toEqual({ ...empty, give: { gold: 40 } });
    expect(suggestedDeal(aiReply, selection(0, "truce", 24), { gold: 100 })).toEqual({ ...empty, give: { gold: 60 } });
  });

  // The loser pays: an AI that would pay for peace is asked for all it offers.
  it("asks a losing AI for the payment it would make", () => {
    const losing = { ...aiReply, pricing: { ...pricing, required: { truce12: -25, truce24: -25, alliance: null } } };
    const deal = suggestedDeal(losing, selection(), { gold: 0 });
    expect(deal).toEqual({ ...empty, ask: { gold: 25 } });
    expect(verdict({ reply: losing, selection: { ...selection(), terms: deal! } }).tone).toBe("good");
  });

  it("has nothing to suggest when the AI refuses, can't be read, or is a human", () => {
    expect(suggestedDeal(aiReply, selection(0, "alliance"), { gold: 1_000 })).toBeUndefined();
    expect(suggestedDeal({ ...aiReply, pricing: undefined } as never, selection(), { gold: 1_000 })).toBeUndefined();
    expect(suggestedDeal({ found: true, targetPlayerName: "Valka", targetPlayerId: "p2", ai: false }, selection(), { gold: 1_000 })).toBeUndefined();
  });
});

// Suggest deal had nothing to show for an AI below Pleased: it named no price for an alliance.
describe("alliance tribute", () => {
  const empty = { give: { gold: 0 }, ask: { gold: 0 } };
  // A Cautious AI (score 5) asks the 92 coin that lifts it to Pleased, plus its 2880-coin alliance price.
  const cautious: DiplomacyStanceReply = {
    found: true,
    targetPlayerName: "Milo",
    targetPlayerId: "ai-1",
    ai: true,
    attitude: { level: "CAUTIOUS", score: 5, modifiers: [{ label: "Our borders don't meet", value: 5 }] },
    pricing: { ...pricing, required: { ...pricing.required, alliance: 92 + 2880 } },
    gift: { coinPerPoint: 20, goodwillPoints: 0, maxPoints: 25 }
  };

  it("suggests the tribute and says how it splits", () => {
    const deal = suggestedDeal(cautious, selection(0, "alliance"), { gold: 5_000 });
    expect(deal).toEqual({ ...empty, give: { gold: 2972 } });
    expect(verdict({ reply: cautious, selection: { ...selection(0, "alliance"), terms: deal! }, own: { gold: 5_000 } })).toEqual(
      expect.objectContaining({
        tone: "good",
        text: "Milo would accept your fealty on these terms. Its price is tribute: about 92 coin to win it over, plus 2880 for the oath. A liege and its sworn House can't attack each other. Their land counts as one realm toward Diplomatic Dominance, won by its top liege. Breaking the oath takes 24 hours' notice."
      })
    );
    expect(verdict({ reply: cautious, selection: selection(0, "alliance"), own: { gold: 100 } }).text).toBe(
      "Milo wants about 2972 coin for this, more than you can offer. Its price is tribute: about 92 coin to win it over, plus 2880 for the oath."
    );
  });

  // Review of #2885: alliances are free at Pleased, so the note read "plus 0 for the alliance".
  it("drops the alliance part when the tribute is the whole price", () => {
    const tributeOnly = { ...cautious, pricing: { ...pricing, required: { ...pricing.required, alliance: 92 } } };
    expect(verdict({ reply: tributeOnly, selection: selection(0, "alliance"), own: { gold: 50 } }).text).toBe(
      "Milo wants about 92 coin for this, more than you can offer. Its price is tribute: about 92 coin to win it over."
    );
  });

  it("names no tribute once the AI is Pleased", () => {
    const pleased = { ...cautious, attitude: { level: "PLEASED" as const, score: 12, modifiers: [] }, pricing: { ...pricing, required: { ...pricing.required, alliance: 2880 } } };
    expect(verdict({ reply: pleased, selection: selection(2880, "alliance"), own: { gold: 5_000 } }).text).toBe("Milo would accept your fealty on these terms. A liege and its sworn House can't attack each other. Their land counts as one realm toward Diplomatic Dominance, won by its top liege. Breaking the oath takes 24 hours' notice.");
  });
});

describe("warTally", () => {
  it("shows the tiles each side took while at war, as the AI counts them", () => {
    expect(warTally(aiReply)).toEqual({ youTook: 2, theyTook: 5 });
    expect(warTally({ ...aiReply, war: { atWar: false, aiWinning: false, aiLosing: false, tilesTakenFromAi: 2, tilesTakenByAi: 5 } })).toBeUndefined();
    // An older gateway sends no counts.
    expect(warTally({ ...aiReply, war: { atWar: true, aiWinning: true, aiLosing: false } })).toBeUndefined();
  });
});

describe("diplomacy trade screen", () => {
  afterEach(() => {
    closeDiplomacyTradeScreen();
    setDiplomacyOfferCooldowns([]);
  });

  const openScreen = (gold = 100) => {
    const send = vi.fn().mockReturnValue(true);
    openDiplomacyTradeScreen({ targetName: "Milo", kind: "truce", durationHours: 12 }, { send, ownHoldings: () => ({ gold }) });
    const overlay = document.querySelector<HTMLElement>(".diplomacy-trade-overlay")!;
    return { send, overlay };
  };

  it("asks the gateway for the target's stance, then shows it with a live verdict", () => {
    const { send, overlay } = openScreen();
    expect(send).toHaveBeenCalledWith({ type: "DIPLOMACY_STANCE_REQUEST", targetPlayerName: "Milo" }, expect.any(String));
    receiveDiplomacyStance(aiReply);
    expect(overlay.querySelector("[data-trade-stance]")?.textContent).toBe("Right now: Annoyed · At war (they're winning). Milo is wary of you.");
    expect(Array.from(overlay.querySelectorAll("[data-trade-modifiers] li")).map((item) => item.textContent)).toEqual([
      "-8 You took 2 of our tiles",
      "-10 Our borders are contested"
    ]);
    const war = overlay.querySelector<HTMLElement>("[data-trade-war]")!;
    expect(war.hidden).toBe(false);
    expect(Array.from(war.querySelectorAll("li")).map((item) => item.textContent)).toEqual([
      "2 tiles you took from Milo",
      "5 tiles Milo took from you"
    ]);
    expect(overlay.querySelector("[data-trade-verdict]")?.textContent).toBe("Milo would refuse: wants about 40 more coin.");

    const suggest = overlay.querySelector<HTMLButtonElement>("[data-trade-suggest]")!;
    expect(suggest.hidden).toBe(false);
    suggest.click();
    expect(overlay.querySelector<HTMLInputElement>("[data-trade-give-gold]")!.value).toBe("40");
    expect(overlay.querySelector("[data-trade-verdict]")?.textContent).toBe("Milo would accept a 12h truce on these terms.");
    // Already on the suggested terms: nothing more to suggest.
    expect(suggest.disabled).toBe(true);
    // The alliance is refused outright, so there is no deal to suggest.
    overlay.querySelector<HTMLButtonElement>("[data-trade-kind='alliance:SWEAR']")!.click();
    expect(suggest.disabled).toBe(true);
  });

  // Playtest: the war tally said 0 tiles taken while the Chronicle said 2 for
  // the same war. With a Chronicle row for this empire the tally now shows the
  // Chronicle's own counts, and the AI's fading weighting on its own line.
  it("shows the Chronicle's tile counts in the war tally, with the AI's weighting apart", () => {
    const state = { gold: 100, activityDashboard: { timeline: { rivals: [{ playerId: "ai-1", tilesTaken: 2, tilesLost: 1, netTiles: 1, attacksRepelled: 0, attacksFailed: 0 }] } } };
    openDiplomacyTradeScreen({ targetName: "Milo", kind: "truce", durationHours: 12 }, diplomacyTradeDepsFor(state, vi.fn().mockReturnValue(true)));
    const overlay = document.querySelector<HTMLElement>(".diplomacy-trade-overlay")!;
    receiveDiplomacyStance({ ...aiReply, war: { atWar: true, aiWinning: false, aiLosing: false, tilesTakenFromAi: 0, tilesTakenByAi: 0 } });
    const war = overlay.querySelector<HTMLElement>("[data-trade-war]")!;
    expect(Array.from(war.querySelectorAll("li")).map((item) => item.textContent)).toEqual([
      "2 tiles you took from Milo",
      "1 tile Milo took from you"
    ]);
    expect(war.textContent).toContain("as in your Chronicle");
    expect(war.textContent).toContain("Milo weighs recent captures most: 0 taken by you, 0 by them.");
  });

  it("says 1 tile, not 1 tiles, in the war tally", () => {
    const { overlay } = openScreen();
    receiveDiplomacyStance({ ...aiReply, war: { atWar: true, aiWinning: false, aiLosing: false, tilesTakenFromAi: 1, tilesTakenByAi: 0 } });
    expect(Array.from(overlay.querySelectorAll("[data-trade-war] li")).map((item) => item.textContent)).toEqual([
      "1 tile you took from Milo",
      "0 tiles Milo took from you"
    ]);
  });

  // The terms are goods tiles that open a slider capped at what each side holds.
  it("opens a slider from a goods tile, capped at what each side holds", () => {
    const { overlay } = openScreen(67);
    const coinTile = overlay.querySelector<HTMLButtonElement>("[data-trade-good='give-gold']")!;
    const slider = overlay.querySelector<HTMLElement>("[data-trade-slider='give-gold']")!;
    expect(slider.hidden).toBe(true);

    coinTile.click();
    expect(slider.hidden).toBe(false);
    expect(coinTile.getAttribute("aria-expanded")).toBe("true");
    const giveGold = overlay.querySelector<HTMLInputElement>("[data-trade-give-gold]")!;
    expect(giveGold.type).toBe("range");
    expect(giveGold.max).toBe("67");
    giveGold.value = "30";
    giveGold.dispatchEvent(new Event("input"));
    expect(overlay.querySelector("[data-trade-amount='give-gold']")?.textContent).toBe("30");

    // Opening another tile closes this one; asking an AI is capped at its own holdings.
    receiveDiplomacyStance(aiReply);
    overlay.querySelector<HTMLButtonElement>("[data-trade-good='ask-gold']")!.click();
    expect(slider.hidden).toBe(true);
    expect(overlay.querySelector<HTMLInputElement>("[data-trade-ask-gold]")!.max).toBe("30");
  });

  // Regression (review): the slider's top end followed the chosen amount, so dragging a counter's 500 down shrank the scale under the pointer.
  it("keeps a slider's top end fixed while it is dragged, and lets an exact amount go past it", () => {
    const send = vi.fn().mockReturnValue(true);
    openDiplomacyTradeScreen(
      { targetName: "Valka", kind: "truce", durationHours: 12, terms: { give: { gold: 500 }, ask: { gold: 0 } } },
      { send, ownHoldings: () => ({ gold: 100 }) }
    );
    const overlay = document.querySelector<HTMLElement>(".diplomacy-trade-overlay")!;
    const giveGold = overlay.querySelector<HTMLInputElement>("[data-trade-give-gold]")!;
    expect(giveGold.max).toBe("500");
    giveGold.value = "400";
    giveGold.dispatchEvent(new Event("input"));
    expect(giveGold.max).toBe("500");

    // A human's holdings are unknown: the slider stops at 100, but a typed amount reaches further.
    overlay.querySelector<HTMLButtonElement>("[data-trade-good='ask-gold']")!.click();
    const askGold = overlay.querySelector<HTMLInputElement>("[data-trade-ask-gold]")!;
    expect(askGold.max).toBe("100");
    const exact = overlay.querySelector<HTMLInputElement>("[data-trade-exact='ask-gold']")!;
    exact.value = "2000";
    exact.dispatchEvent(new Event("input"));
    expect(askGold.max).toBe("2000");
    expect(overlay.querySelector("[data-trade-amount='ask-gold']")?.textContent).toBe("2000");
  });

  it("closes an open slider whose tile runs out of anything to trade", () => {
    const { overlay } = openScreen();
    overlay.querySelector<HTMLButtonElement>("[data-trade-good='ask-gold']")!.click();
    expect(overlay.querySelector<HTMLElement>("[data-trade-slider='ask-gold']")!.hidden).toBe(false);
    // The AI's reply says it holds no coin.
    receiveDiplomacyStance({ ...aiReply, pricing: { ...pricing, aiHoldings: { gold: 0 } } });
    expect(overlay.querySelector<HTMLElement>("[data-trade-slider='ask-gold']")!.hidden).toBe(true);
    expect(overlay.querySelector("[data-trade-good='ask-gold']")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("sends the offer with its terms and closes", () => {
    const { send, overlay } = openScreen();
    const giveGold = overlay.querySelector<HTMLInputElement>("[data-trade-give-gold]")!;
    giveGold.value = "25";
    giveGold.dispatchEvent(new Event("input"));
    overlay.querySelector<HTMLButtonElement>("[data-trade-kind='truce:24']")!.click();
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();

    expect(send).toHaveBeenLastCalledWith(
      { type: "TRUCE_REQUEST", targetPlayerName: "Milo", durationHours: 24, terms: { give: { gold: 25 }, ask: { gold: 0 } } },
      expect.any(String)
    );
    expect(document.querySelector(".diplomacy-trade-overlay")).toBeNull();
  });

  // Regression: a human who kept an AI's name got offers meant for the AI; the id travels with every request.
  it("addresses the target by id when it knows one", () => {
    const send = vi.fn().mockReturnValue(true);
    openDiplomacyTradeScreen({ targetName: "Milo", targetPlayerId: "ai-1", kind: "truce", durationHours: 12 }, { send, ownHoldings: () => ({ gold: 100 }) });
    expect(send).toHaveBeenCalledWith({ type: "DIPLOMACY_STANCE_REQUEST", targetPlayerName: "Milo", targetPlayerId: "ai-1" }, expect.any(String));
    // A reply about another empire that happens to share the name is ignored.
    receiveDiplomacyStance({ ...aiReply, targetPlayerId: "p-human" });
    const overlay = document.querySelector<HTMLElement>(".diplomacy-trade-overlay")!;
    expect(overlay.querySelector("[data-trade-verdict]")?.textContent).toBe("Reading Milo's mood…");
    receiveDiplomacyStance(aiReply);
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();
    expect(send).toHaveBeenLastCalledWith({ type: "TRUCE_REQUEST", targetPlayerName: "Milo", targetPlayerId: "ai-1", durationHours: 12 }, expect.any(String));
  });

  it("keeps independent resource trades selected during an existing truce", () => {
    openDiplomacyTradeScreen(
      { targetName: "Elin", targetPlayerId: "ai-2", kind: "trade", durationHours: 12 },
      { send: vi.fn().mockReturnValue(true), ownHoldings: () => ({ gold: 100, resources: { FOOD: 2 } }), runningTruce: () => ({ startedAt: Date.now(), endsAt: Date.now() + 3_600_000 }) }
    );
    const overlay = document.querySelector<HTMLElement>(".diplomacy-trade-overlay")!;
    // No treaty is picked: the deal is a resource trade until a truce or alliance is added.
    expect(overlay.querySelector("[data-trade-kind][aria-pressed='true']")).toBeNull();
    expect(overlay.querySelector("[data-trade-kind='truce:12']")?.textContent).toBe("Extend 12h");
  });

  it("sends a plain offer when no terms are set", () => {
    const { send, overlay } = openScreen();
    overlay.querySelector<HTMLButtonElement>("[data-trade-kind='alliance:SWEAR']")!.click();
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();
    expect(send).toHaveBeenLastCalledWith({ type: "ALLIANCE_REQUEST", targetPlayerName: "Milo", fealtyStanding: "SWEAR" }, expect.any(String));
  });

  it("shows the re-offer countdown once the target is known", () => {
    setDiplomacyOfferCooldowns([{ kind: "truce", targetPlayerId: "ai-1", until: Date.now() + 10 * 60_000 }]);
    const { overlay } = openScreen();
    receiveDiplomacyStance(aiReply);
    const sendButton = overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!;
    expect(sendButton.disabled).toBe(true);
    expect(sendButton.textContent).toBe("Can offer again in 10m");
  });

  it("lets a counter to their offer through your own re-offer cooldown (playtest run 5)", () => {
    setDiplomacyOfferCooldowns([{ kind: "truce", targetPlayerId: "ai-1", until: Date.now() + 30 * 60_000 }]);
    const send = vi.fn().mockReturnValue(true);
    openDiplomacyTradeScreen(
      { targetName: "Milo", kind: "truce", durationHours: 12, counters: { kind: "truce", requestId: "req-1" } },
      { send, ownHoldings: () => ({ gold: 100 }) }
    );
    receiveDiplomacyStance(aiReply);
    const sendButton = document.querySelector<HTMLButtonElement>(".diplomacy-trade-overlay [data-trade-send]")!;
    expect(sendButton.textContent).not.toContain("Can offer again");
  });

  it("re-enables truce offers when the lockout expires with the sheet still open", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    try {
      const { overlay } = openScreen();
      receiveDiplomacyStance({ ...aiReply, truceLockout: { until: 2_000, reason: "You recently broke a truce." } });
      const button = overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!;
      expect(button.disabled).toBe(true);
      vi.advanceTimersByTime(TRADE_HOLDINGS_CHECK_MS);
      expect(button.disabled).toBe(false);
    } finally {
      closeDiplomacyTradeScreen();
      vi.useRealTimers();
    }
  });

  // Coin keeps arriving (or being spent elsewhere) while the screen is open.
  it("re-renders when the player's coin changes, and stops watching once closed", () => {
    vi.useFakeTimers();
    try {
      const holdings = { gold: 10 };
      const ownHoldings = vi.fn(() => ({ ...holdings }));
      openDiplomacyTradeScreen({ targetName: "Milo", kind: "truce", durationHours: 12 }, { send: vi.fn().mockReturnValue(true), ownHoldings });
      const overlay = document.querySelector<HTMLElement>(".diplomacy-trade-overlay")!;
      receiveDiplomacyStance(aiReply);
      expect(overlay.querySelector("[data-trade-have='give-gold']")?.textContent).toBe("You have 10");
      expect(overlay.querySelector<HTMLButtonElement>("[data-trade-suggest]")!.disabled).toBe(true);

      holdings.gold = 400;
      vi.advanceTimersByTime(TRADE_HOLDINGS_CHECK_MS);
      expect(overlay.querySelector("[data-trade-have='give-gold']")?.textContent).toBe("You have 400");
      expect(overlay.querySelector<HTMLButtonElement>("[data-trade-suggest]")!.disabled).toBe(false);

      closeDiplomacyTradeScreen();
      const callsAtClose = ownHoldings.mock.calls.length;
      vi.advanceTimersByTime(5 * TRADE_HOLDINGS_CHECK_MS);
      expect(ownHoldings.mock.calls.length).toBe(callsAtClose);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a stance reply for a different target", () => {
    const { overlay } = openScreen();
    receiveDiplomacyStance({ ...aiReply, targetPlayerName: "Valka" });
    expect(overlay.querySelector("[data-trade-verdict]")?.textContent).toBe("Reading Milo's mood…");
  });
});

describe("diplomacyTermsLineHtml", () => {
  const terms = { give: { gold: 50 }, ask: { gold: 20 } };
  it("words terms from the viewer's side and escapes names", () => {
    expect(diplomacyTermsLineHtml(terms, "incoming", "Milo")).toContain("Milo pays 50 coin; you pay 20 coin");
    expect(diplomacyTermsLineHtml(terms, "outgoing", "<b>")).toContain("you pay 50 coin; &lt;b&gt; pays 20 coin");
    expect(diplomacyTermsLineHtml(undefined, "incoming", "Milo")).toBe("");
  });
});
