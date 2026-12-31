// @vitest-environment happy-dom
// First-15 round 4 (owner 2026-11-29): a strategist met an AI House in his first 15 minutes and never saw it act.
// The House now sends an envoy on first contact: one card per House, behind the notice gate.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_ENVOY_VOICES, type AiEnvoyAiPayload } from "@border-empires/shared";

import { activeFullscreenCard, resetFullscreenCardQueueForTests, setFullscreenCardHold } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { AI_ENVOY_LINE_MAX, AI_ENVOY_FEALTY_NOTE, AI_ENVOY_LINES, AI_ENVOY_OATH_CONFIRM, aiEnvoyLine } from "./client-ai-envoy-copy.js";
import { aiEnvoyProposal, envoyPriceNote, termsForPrice } from "./client-ai-envoy-proposal.js";
import { crestFor, emblemFaceHtml, emblemInitial } from "../client-house-crest/client-house-crest.js";
import { createIdentityOwnerColor } from "../client-owner-colors/client-identity-owner-color.js";
import { AI_ENVOY_CARD_CLASS, AI_ENVOY_FIGHT_HOLD_MS, AI_ENVOY_FIGHT_RECHECK_MS, AI_ENVOY_GAP_MS, AI_ENVOY_SETTLE_MS, pendingAiEnvoyCardCount, resetAiEnvoyCardsForTests, setAiEnvoyCardDeps, type AiEnvoyCardDeps } from "./client-ai-envoy-card.js";
import {
  AI_ENVOY_REPLY_TIMEOUT_MS,
  noteInitialMapLoaded,
  noteRivalTileSeen,
  resetAiEnvoyContactForTests,
  setAiEnvoyRequestSender,
  type AiEnvoyClientPayload,
  aiEnvoyReplyReceived,
  aiEnvoySeedAnswered,
  noteSeenByHouses
} from "./client-ai-envoy-contact.js";
import { installAiEnvoy, receiveAiEnvoyMessage } from "./client-ai-envoy.js";
import { createInitialState } from "../client-state/client-state.js";

const envoy = (overrides: Partial<AiEnvoyAiPayload> = {}): AiEnvoyAiPayload => ({
  type: "AI_ENVOY",
  kind: "AI",
  targetPlayerId: "ai-3",
  houseName: "House Coppergate",
  noble: { name: "Milo Coppergate", title: "Head of House Coppergate" },
  voice: "TRUCE",
  temperament: "Measured",
  attitude: "Cautious",
  anchor: { x: 40, y: 12 },
  prices: { truce12: 14, alliance: 40 },
  ...overrides
});

describe("envoy copy", () => {
  it("keeps every line terse and in each voice's pool", () => {
    for (const voice of AI_ENVOY_VOICES) {
      expect(AI_ENVOY_LINES[voice].length).toBeGreaterThanOrEqual(3);
      for (const line of AI_ENVOY_LINES[voice]) expect(line.length, line).toBeLessThanOrEqual(AI_ENVOY_LINE_MAX);
    }
  });

  it("picks the same line for the same House every time, and varies across Houses", () => {
    expect(aiEnvoyLine("DEMAND", "ai-3")).toBe(aiEnvoyLine("DEMAND", "ai-3"));
    const lines = new Set(Array.from({ length: 20 }, (_, index) => aiEnvoyLine("TRUCE", `ai-${index + 1}`)));
    expect(lines.size).toBeGreaterThan(1);
  });
});

describe("envoy proposal", () => {
  it("offers a truce at the quoted price, through the existing truce request", () => {
    const proposal = aiEnvoyProposal(envoy(), 100);
    expect(proposal).toMatchObject({ kind: "truce", label: "Accept 12h truce", cost: "14 coin", price: 14 });
    expect(proposal.kind === "truce" && proposal.payload).toEqual({
      type: "TRUCE_REQUEST", targetPlayerName: "House Coppergate", targetPlayerId: "ai-3", durationHours: 12, terms: termsForPrice(14)
    });
  });

  it("says what the price leaves once it takes the next Manifest out of reach", () => {
    const note = (price: number, gold: number, manifest: number | undefined) => envoyPriceNote(aiEnvoyProposal(envoy({ prices: { truce12: price, alliance: 40 } }), gold), gold, manifest);
    expect(note(1, 10, 10)).toBe("Leaves 9 coin · next Manifest 10 coin");
    expect(note(1, 50, 10)).toBeUndefined(); // still covered
    expect(note(1, 9, 10)).toBeUndefined(); // was not covered before either
    expect(note(1, 10, undefined)).toBeUndefined();
    expect(note(-5, 10, 10)).toBeUndefined();
  });

  it("says so when the player can't afford it", () => {
    expect(aiEnvoyProposal(envoy(), 9.7)).toMatchObject({ kind: "truce", blocked: "Needs 14 coin · you have 9 coin" });
  });

  it("a demand asks for sworn fealty at the AI's alliance price", () => {
    const proposal = aiEnvoyProposal(envoy({ voice: "DEMAND" }), 100);
    expect(proposal).toMatchObject({ kind: "fealty", label: "Support their claim", cost: "40 coin" });
    expect(proposal.kind === "fealty" && proposal.payload).toMatchObject({ type: "ALLIANCE_REQUEST", fealtyStanding: "SWEAR", terms: { give: { gold: 40 } } });
  });

  it("a demand the AI won't take as fealty falls back to a truce, or to its refusal", () => {
    expect(aiEnvoyProposal(envoy({ voice: "DEMAND", allianceRefusal: "Not yet." }), 100)).toMatchObject({ kind: "truce" });
    expect(aiEnvoyProposal(envoy({ voice: "DEMAND", allianceRefusal: "Not yet.", truceRefusal: "No peace." }), 100)).toEqual({ kind: "none", reason: "Not yet." });
  });

  it("a truce the AI pays for, or gives free, reads that way", () => {
    expect(aiEnvoyProposal(envoy({ prices: { truce12: -6, alliance: null } }), 0)).toMatchObject({ cost: "They pay 6 coin" });
    expect(aiEnvoyProposal(envoy({ prices: { truce12: 0, alliance: null } }), 0)).toMatchObject({ cost: "Free" });
    expect(termsForPrice(-6)).toMatchObject({ give: { gold: 0 }, ask: { gold: 6 } });
  });

  it("a Merchant offers trade on the deal screen; an unread AI offers talks", () => {
    expect(aiEnvoyProposal(envoy({ voice: "TRADE" }), 0)).toMatchObject({ kind: "trade", label: "Open trade" });
    const { prices: _prices, ...unpriced } = envoy();
    expect(aiEnvoyProposal(unpriced, 0)).toMatchObject({ kind: "talks" });
  });
});

describe("first-contact sightings", () => {
  afterEach(() => {
    resetAiEnvoyContactForTests();
    resetAiEnvoyCardsForTests();
    resetFullscreenCardQueueForTests();
    document.body.innerHTML = "";
    vi.useRealTimers();
  });
  const label = (payload: AiEnvoyClientPayload): string =>
    payload.type === "AI_ENVOY_SEED" ? `seed:${payload.targetPlayerIds.join(",")}` : payload.targetPlayerId;
  const live = (sent: string[]) => {
    setAiEnvoyRequestSender((payload) => { sent.push(label(payload)); return true; });
    noteInitialMapLoaded();
    receiveAiEnvoyMessage({ type: "AI_ENVOY_SEED_DONE" });
  };

  it("asks about each rival House once, one at a time, and skips you, allies and the Insurgents", () => {
    const sent: string[] = [];
    live(sent);
    noteRivalTileSeen({ ownerId: "me", x: 1, y: 1 }, "me");
    noteRivalTileSeen({ ownerId: "barbarian-1", x: 1, y: 1 }, "me");
    noteRivalTileSeen({ ownerId: "friend", x: 1, y: 1 }, "me", ["friend"]);
    noteRivalTileSeen({ ownerId: "ai-1", x: 1, y: 1 }, "me");
    noteRivalTileSeen({ ownerId: "ai-1", x: 2, y: 1 }, "me");
    noteRivalTileSeen({ ownerId: "human-2", x: 3, y: 1 }, "me");
    expect(sent).toEqual(["seed:", "ai-1"]);
    receiveAiEnvoyMessage({ type: "AI_ENVOY_NONE", targetPlayerId: "ai-1" });
    expect(sent).toEqual(["seed:", "ai-1", "human-2"]);
  });

  it("no backfill: Houses in the first map load go in the seed, and nothing is asked until it is answered", () => {
    const sent: string[] = [];
    setAiEnvoyRequestSender((payload) => { sent.push(label(payload)); return true; });
    noteRivalTileSeen({ ownerId: "ai-1", x: 1, y: 1 }, "me", [], { initial: true });
    noteRivalTileSeen({ ownerId: "human-2", x: 1, y: 1 }, "me", [], { initial: true });
    expect(sent).toEqual([]);
    noteInitialMapLoaded();
    expect(sent).toEqual(["seed:ai-1,human-2"]);
    // A later load (a reconnect) doesn't seed again.
    noteRivalTileSeen({ ownerId: "ai-9", x: 1, y: 1 }, "me", [], { initial: true });
    receiveAiEnvoyMessage({ type: "AI_ENVOY_SEED_DONE" });
    expect(sent).toEqual(["seed:ai-1,human-2", "ai-1"]);
    noteInitialMapLoaded();
    receiveAiEnvoyMessage({ type: "AI_ENVOY_NONE", targetPlayerId: "ai-1" });
    receiveAiEnvoyMessage({ type: "AI_ENVOY_NONE", targetPlayerId: "human-2" });
    expect(sent).toEqual(["seed:ai-1,human-2", "ai-1", "human-2", "ai-9"]);
  });

  // Owner decision 2026-12-27: a House that sees you first sends its envoy too.
  it("asks about a House that saw you first after the seed, with no tile", () => {
    const sent: AiEnvoyClientPayload[] = [];
    const state = createInitialState();
    state.me = "me";
    state.allies = ["friend"];
    state.bridgeDebugSeasonId = "s1";
    installAiEnvoy({ state, sendGameMessage: () => true, renderHud: () => undefined });
    setAiEnvoyRequestSender((payload) => { sent.push(payload); return true; });
    receiveAiEnvoyMessage({ type: "HOUSES_SAW_YOU", houseIds: ["ai-1", "friend", "me", "ai-2"] });
    noteRivalTileSeen({ ownerId: "ai-2", x: 7, y: 8 }, "me", [], { initial: true });
    noteInitialMapLoaded();
    receiveAiEnvoyMessage({ type: "AI_ENVOY_SEED_DONE" });
    receiveAiEnvoyMessage({ type: "AI_ENVOY_NONE", targetPlayerId: "ai-1" });
    expect(sent).toEqual([
      { type: "AI_ENVOY_SEED", targetPlayerIds: ["ai-2"] },
      { type: "AI_ENVOY_REQUEST", targetPlayerId: "ai-1" },
      { type: "AI_ENVOY_REQUEST", targetPlayerId: "ai-2", x: 7, y: 8 }
    ]);
    // Its card makes it a House you have met, so Diplomacy lists it.
    receiveAiEnvoyMessage({ type: "AI_ENVOY", kind: "HOUSE", targetPlayerId: "ai-1", houseName: "N", title: "Head of House N" });
    expect(state.metPlayerIds.has("ai-1")).toBe(true);
  });

  it("shows at most three cards a session from Houses that saw you first, but still any House you see yourself", () => {
    const sent: AiEnvoyClientPayload[] = [];
    setAiEnvoyRequestSender((payload) => { sent.push(payload); return true; });
    noteInitialMapLoaded();
    aiEnvoySeedAnswered();
    noteSeenByHouses(["ai-0", "ai-1", "ai-2", "ai-3", "ai-4", "ai-5"], "me");
    aiEnvoyReplyReceived("ai-0"); // no card due: doesn't count
    for (const id of ["ai-1", "ai-2", "ai-3"]) aiEnvoyReplyReceived(id, true);
    const asked = (): string[] => sent.flatMap((payload) => (payload.type === "AI_ENVOY_REQUEST" ? [payload.targetPlayerId] : []));
    expect(asked()).toEqual(["ai-0", "ai-1", "ai-2", "ai-3"]);
    noteRivalTileSeen({ ownerId: "ai-5", x: 7, y: 8 }, "me");
    expect(asked().at(-1)).toBe("ai-5");
    expect(sent.at(-1)).toMatchObject({ x: 7, y: 8 });
  });

  it("waits for the socket, and moves on when a reply never comes", () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    noteInitialMapLoaded();
    noteRivalTileSeen({ ownerId: "ai-1", x: 1, y: 1 }, "me");
    noteRivalTileSeen({ ownerId: "ai-2", x: 1, y: 1 }, "me");
    setAiEnvoyRequestSender((payload) => { sent.push(label(payload)); return true; });
    expect(sent).toEqual(["seed:"]);
    vi.advanceTimersByTime(AI_ENVOY_REPLY_TIMEOUT_MS);
    expect(sent).toEqual(["seed:", "ai-1"]);
    vi.advanceTimersByTime(AI_ENVOY_REPLY_TIMEOUT_MS);
    expect(sent).toEqual(["seed:", "ai-1", "ai-2"]);
  });
});

describe("envoy card", () => {
  const sent: unknown[] = [];
  const opened: string[] = [];
  const written: string[] = [];
  const centred: Array<[number, number]> = [];
  const cardDeps = (gold = 100): AiEnvoyCardDeps => ({
    state: { gold, playerColors: new Map([["ai-3", "#336699"]]), playerCosmetics: new Map(), incomingTruceRequests: [], incomingAllianceRequests: [] } as unknown as AiEnvoyCardDeps["state"],
    sendGameMessage: (payload) => { sent.push(payload); return true; },
    openDeal: (_envoy, kind) => { opened.push(kind); },
    writeTo: (house) => { written.push(house.targetPlayerId); },
    showOnMap: (x, y) => { centred.push([x, y]); },
    settleMs: 0
  });
  const card = (): HTMLElement | null => document.querySelector(`.${AI_ENVOY_CARD_CLASS}`);
  const press = (selector: string): void => card()?.querySelector<HTMLButtonElement>(selector)?.click();

  beforeEach(() => {
    sent.length = 0;
    opened.length = 0;
    written.length = 0;
    centred.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    resetAiEnvoyCardsForTests();
    resetAiEnvoyContactForTests();
    resetFullscreenCardQueueForTests();
    document.body.innerHTML = "";
  });

  it("shows the House, its head, temperament and line, and sends the truce at its price", () => {
    setAiEnvoyCardDeps(cardDeps());
    receiveAiEnvoyMessage({ ...envoy() });
    expect(activeFullscreenCard()).toBe("ai-envoy");
    const text = card()?.textContent ?? "";
    for (const part of ["House Coppergate", "Milo Coppergate", "Head of House Coppergate", "Measured", "Cautious", aiEnvoyLine("TRUCE", "ai-3"), "14 coin"]) {
      expect(text).toContain(part);
    }
    press("[data-ae-accept]");
    expect(sent).toEqual([
      expect.objectContaining({ type: "TRUCE_REQUEST", targetPlayerId: "ai-3" }),
      { type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-3", answer: "ACCEPTED" }
    ]);
    expect(card()).toBeNull();
  });

  // Regression (fast playtest run 5, pt-explorer): the House's shorter offer was still waiting, and Accept was refused.
  it("replaces that House's waiting truce offer when its terms are accepted", () => {
    const deps = cardDeps();
    deps.state.incomingTruceRequests = [{ id: "t-other", fromPlayerId: "ai-9" }, { id: "t-1", fromPlayerId: "ai-3" }] as AiEnvoyCardDeps["state"]["incomingTruceRequests"];
    setAiEnvoyCardDeps(deps);
    receiveAiEnvoyMessage({ ...envoy() });
    press("[data-ae-accept]");
    expect(sent[0]).toMatchObject({ type: "TRUCE_REQUEST", counters: { kind: "truce", requestId: "t-1" } });
  });

  // Regression (fast playtest run 6, pt-explorer): the open tile sheet stayed over the place shown.
  it("Show on map puts away an open tile sheet", () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="tile-action-menu">Forest</div>';
    const state = createInitialState();
    state.selected = { x: 1, y: 1 };
    state.tileActionMenu.visible = true;
    installAiEnvoy({ state, sendGameMessage: () => true, renderHud: () => undefined });
    receiveAiEnvoyMessage({ ...envoy() });
    vi.advanceTimersByTime(AI_ENVOY_SETTLE_MS);
    press("[data-ae-map]");
    expect(state.tileActionMenu.visible).toBe(false);
    expect(state.selected).toBeUndefined();
    expect(document.getElementById("tile-action-menu")?.style.display).toBe("none");
  });

  // Regression (fast playtest run 5, pt-grandparent): the card opened under a finger and the tap offered a truce.
  it("ignores a tap that lands as the card opens", () => {
    vi.useFakeTimers();
    const { settleMs: _settleMs, ...real } = cardDeps();
    setAiEnvoyCardDeps(real);
    receiveAiEnvoyMessage({ ...envoy() });
    press("[data-ae-accept]");
    expect(sent).toEqual([]);
    expect(card()).not.toBeNull();
    vi.advanceTimersByTime(AI_ENVOY_SETTLE_MS);
    press("[data-ae-accept]");
    expect(sent).toHaveLength(2);
  });

  // Regression (fast playtest run 5, pt-oldphone): a rival close to your own colour was yellow here, red elsewhere.
  it("shows the House in the colour the map and Diplomacy use", () => {
    const deps = cardDeps();
    const state = { ...deps.state, me: "me", playerColors: new Map([["me", "#ffd54a"], ["ai-3", "#ffd24f"]]) };
    setAiEnvoyCardDeps({ ...deps, state });
    receiveAiEnvoyMessage({ ...envoy() });
    const elsewhere = createIdentityOwnerColor(state)("ai-3");
    expect(elsewhere).not.toBe("#ffd24f");
    const expected = document.createElement("span");
    expected.innerHTML = emblemFaceHtml(emblemInitial("House Coppergate"), crestFor(state, "ai-3"), elsewhere);
    expect(card()?.querySelector(".ae-crest")?.innerHTML).toBe(expected.innerHTML);
  });

  // Regression (fast playtest run 9, pt-explorer): a tap meant for the drone report swore fealty, unread.
  it("asks again before an oath, and a double tap is not two answers", () => {
    vi.useFakeTimers();
    const { settleMs: _settleMs, ...real } = cardDeps();
    setAiEnvoyCardDeps(real);
    receiveAiEnvoyMessage({ ...envoy({ voice: "DEMAND" }) });
    vi.advanceTimersByTime(AI_ENVOY_SETTLE_MS);
    press("[data-ae-accept]");
    press("[data-ae-accept]");
    expect(sent).toEqual([]);
    expect(card()?.querySelector("[data-ae-accept]")?.textContent).toBe(`${AI_ENVOY_OATH_CONFIRM}40 coin`);
    vi.advanceTimersByTime(AI_ENVOY_SETTLE_MS);
    press("[data-ae-accept]");
    expect(sent[0]).toMatchObject({ type: "ALLIANCE_REQUEST" });
  });

  it("a demand says in plain words what supporting the claim means", () => {
    setAiEnvoyCardDeps(cardDeps());
    receiveAiEnvoyMessage({ ...envoy({ voice: "DEMAND" }) });
    expect(card()?.querySelector(".ae-speech")?.textContent).toContain(aiEnvoyLine("DEMAND", "ai-3"));
    expect(card()?.querySelector("[data-ae-terms]")?.textContent).toBe(AI_ENVOY_FEALTY_NOTE);
    expect(card()?.querySelector("[data-ae-accept]")?.textContent).toBe("Support their claim40 coin");
  });

  it("a demanding House that would only take a truce speaks of a truce", () => {
    setAiEnvoyCardDeps(cardDeps());
    receiveAiEnvoyMessage({ ...envoy({ voice: "DEMAND", allianceRefusal: "Not yet." }) });
    expect(card()?.querySelector(".ae-speech")?.textContent).toContain(aiEnvoyLine("TRUCE", "ai-3"));
    expect(card()?.querySelector("[data-ae-terms]")).toBeNull();
  });

  it("waits behind the notice gate", () => {
    let held = true;
    setFullscreenCardHold(() => held);
    setAiEnvoyCardDeps(cardDeps());
    receiveAiEnvoyMessage({ ...envoy() });
    expect(card()).toBeNull();
    expect(pendingAiEnvoyCardCount()).toBe(1);
    held = false;
    setAiEnvoyCardDeps(cardDeps());
    expect(card()).not.toBeNull();
  });

  it("can't send a deal the player can't afford, and says why", () => {
    setAiEnvoyCardDeps(cardDeps(3));
    receiveAiEnvoyMessage({ ...envoy() });
    expect(card()?.querySelector<HTMLButtonElement>("[data-ae-accept]")?.disabled).toBe(true);
    expect(card()?.querySelector("[data-ae-note]")?.textContent).toBe("Needs 14 coin · you have 3 coin");
    press("[data-ae-accept]");
    expect(sent).toEqual([]);
  });

  // Fast playtest run 7, pt-warlord: the assault he had waited for was won under a fourth House's card.
  it("waits for the player's own fight, but never longer than its limit", () => {
    vi.useFakeTimers();
    let fighting = true;
    setAiEnvoyCardDeps({ ...cardDeps(), fighting: () => fighting });
    receiveAiEnvoyMessage({ ...envoy({ targetPlayerId: "ai-1" }) });
    vi.advanceTimersByTime(AI_ENVOY_FIGHT_RECHECK_MS);
    expect(card()).toBeNull();
    fighting = false;
    vi.advanceTimersByTime(AI_ENVOY_FIGHT_RECHECK_MS);
    expect(card()).not.toBeNull();
    press("[data-ae-later]");
    fighting = true;
    receiveAiEnvoyMessage({ ...envoy({ targetPlayerId: "ai-2" }) });
    vi.advanceTimersByTime(AI_ENVOY_GAP_MS + AI_ENVOY_FIGHT_HOLD_MS - AI_ENVOY_FIGHT_RECHECK_MS);
    expect(card()).toBeNull();
    vi.advanceTimersByTime(AI_ENVOY_FIGHT_RECHECK_MS * 2);
    expect(card()).not.toBeNull();
  });

  it("Refuse, Decide later and Show on map close it and report the answer; Show on map moves the camera", () => {
    vi.useFakeTimers();
    setAiEnvoyCardDeps(cardDeps());
    receiveAiEnvoyMessage({ ...envoy({ targetPlayerId: "ai-1" }) });
    receiveAiEnvoyMessage({ ...envoy({ targetPlayerId: "ai-2" }) });
    receiveAiEnvoyMessage({ ...envoy({ targetPlayerId: "ai-4" }) });
    press("[data-ae-refuse]");
    // Two in a row stood between the player and their map (fast playtest run 2): the next one waits.
    expect(card()).toBeNull();
    vi.advanceTimersByTime(AI_ENVOY_GAP_MS - 1);
    expect(card()).toBeNull();
    vi.advanceTimersByTime(1);
    press("[data-ae-later]");
    vi.advanceTimersByTime(AI_ENVOY_GAP_MS);
    press("[data-ae-map]");
    expect(sent).toEqual([
      { type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-1", answer: "REFUSED" },
      { type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-2", answer: "LATER" },
      { type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-4", answer: "LATER" }
    ]);
    expect(centred).toEqual([[40, 12]]);
    expect(card()).toBeNull();
  });

  it.each([["a truce", { allianceRefusal: "Not yet." }, true], ["no deal", { allianceRefusal: "Not yet.", truceRefusal: "No peace." }, false]])(
    "a demanding House that offers %s demands nothing, and refusing it is free", (_name, refusals, speaks) => {
      setAiEnvoyCardDeps(cardDeps());
      receiveAiEnvoyMessage({ ...envoy({ voice: "DEMAND", ...refusals }) });
      expect(card()?.textContent).not.toContain("Support our claim");
      expect(Boolean(card()?.querySelector(".ae-speech"))).toBe(speaks);
      press("[data-ae-refuse]");
      expect(sent).toEqual([{ type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-3", answer: "REFUSED", demanded: false }]);
    });

  it("a Merchant's Open trade opens the deal screen", () => {
    setAiEnvoyCardDeps(cardDeps());
    receiveAiEnvoyMessage({ ...envoy({ voice: "TRADE" }) });
    press("[data-ae-accept]");
    expect(opened).toEqual(["trade"]);
    expect(sent).toEqual([{ type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-3", answer: "ACCEPTED" }]);
  });

  it("a human House gets the same card, with its title and Write to them instead of a speech", () => {
    setAiEnvoyCardDeps(cardDeps());
    receiveAiEnvoyMessage({ type: "AI_ENVOY", kind: "HOUSE", targetPlayerId: "h-2", houseName: "Nauticus", title: "Count, Head of House Nauticus", anchor: { x: 3, y: 4 } });
    expect(card()?.querySelector(".ae-eyebrow")?.textContent).toBe("First contact");
    expect(card()?.textContent).toContain("Count, Head of House Nauticus");
    expect(card()?.querySelector(".ae-speech")).toBeNull();
    expect(card()?.querySelector("[data-ae-refuse]")).toBeNull();
    press("[data-ae-write]");
    expect(written).toEqual(["h-2"]);
    expect(sent).toEqual([{ type: "AI_ENVOY_ANSWER", targetPlayerId: "h-2", answer: "ACCEPTED" }]);
    expect(card()).toBeNull();
  });

  it("Write to them opens that House's deal in Diplomacy on its Messages tab", () => {
    vi.useFakeTimers();
    const renderHud = vi.fn();
    const state = createInitialState();
    installAiEnvoy({ state, sendGameMessage: () => true, renderHud });
    receiveAiEnvoyMessage({ type: "AI_ENVOY", kind: "HOUSE", targetPlayerId: "h-2", houseName: "Nauticus", title: "Head of House Nauticus", anchor: { x: 3, y: 4 } });
    vi.advanceTimersByTime(AI_ENVOY_SETTLE_MS);
    press("[data-ae-write]");
    expect(state.requestedDiplomacyTargetId).toBe("h-2");
    expect(renderHud).toHaveBeenCalled();
  });

  it("a House that saw you first says who it is, and offers no place on the map", () => {
    setAiEnvoyCardDeps(cardDeps());
    const { anchor: _anchor, ...unplaced } = envoy();
    receiveAiEnvoyMessage({ ...unplaced });
    expect(card()?.textContent).toContain("House Coppergate");
    expect(card()?.querySelector("[data-ae-accept]")).not.toBeNull();
    expect(card()?.querySelector("[data-ae-map]")).toBeNull();
    expect(card()?.querySelector(".ae-where")).toBeNull();
  });

  it("gives such a House's rough direction, but not one whose land is in sight, and nothing it doesn't know", () => {
    const where = (extra: Record<string, unknown>, direction: unknown): string | null | undefined => {
      resetAiEnvoyCardsForTests();
      resetAiEnvoyContactForTests();
      resetFullscreenCardQueueForTests();
      document.body.innerHTML = "";
      setAiEnvoyCardDeps(cardDeps());
      const { anchor: _anchor, ...unplaced } = envoy();
      receiveAiEnvoyMessage({ type: "HOUSES_SAW_YOU", houseIds: [unplaced.targetPlayerId], directions: { [unplaced.targetPlayerId]: direction } });
      receiveAiEnvoyMessage({ ...unplaced, ...extra });
      return card()?.querySelector(".ae-where")?.textContent;
    };
    expect(where({}, "northeast")).toBe("Somewhere to the northeast");
    expect(where({ anchor: { x: 1, y: 1 } }, "northeast")).toBeUndefined();
    expect(where({}, "<b>up</b>")).toBeUndefined();
  });

  it("ignores a malformed envoy", () => {
    setAiEnvoyCardDeps(cardDeps());
    expect(receiveAiEnvoyMessage({ type: "AI_ENVOY", targetPlayerId: "ai-3" })).toBe(true);
    expect(receiveAiEnvoyMessage({ type: "AI_ENVOY", kind: "HOUSE", targetPlayerId: "h-2", houseName: "N", anchor: { x: 1, y: 1 } })).toBe(true);
    expect(card()).toBeNull();
  });
});
