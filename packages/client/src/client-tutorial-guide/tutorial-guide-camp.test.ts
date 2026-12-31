// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { guideRegimentsOf } from "./tutorial-guide-regiments-input.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { evaluateGuide, GUIDE_STEPS, type GuideInput } from "./tutorial-guide-steps.js";
import { flagMarchingOn, guideCampOf, resetGuideCampForTests, type GuideCamp } from "./tutorial-guide-camp-input.js";
import { CAMP_TOO_DEAR_NOTE, NO_LAND_ROUTE_NOTE } from "./tutorial-guide-camp-steps.js";
import { EMPTY_GUIDE_GROW } from "./tutorial-guide-grow-input.js";
import { guideAllianceSeen, guideAllianceStanding } from "./tutorial-guide-contest-input.js";

// Owner decision 2026-11-28, after the first-15-minutes playtest (minutes 8-15 dead: Explore spent, Coin at 0,
// no one to fight): the guide's last chapter sends the drone to the nearest Insurgent camp and walks the player
// through taking it, and the Diplomacy chapter teaches fealty: Swear (be sworn) or Demand (be liege).

const tile = (t: Partial<Tile> & { x: number; y: number }): Tile => ({ terrain: "LAND", ...t }) as Tile;
const campTile = (x: number, y: number): Tile => tile({ x, y, ownerId: "barbarian-1", ownershipState: "SETTLED" });

const campState = (tiles: Tile[], lead?: { x: number; y: number }) => {
  const state = { ...createInitialState(), me: "me", homeTile: { x: 10, y: 10 }, tiles: new Map(tiles.map((t) => [`${t.x},${t.y}`, t])) };
  if (lead) state.guideCampLead = lead;
  return state;
};

const home = [tile({ x: 10, y: 10, ownerId: "me", ownershipState: "SETTLED" }), tile({ x: 11, y: 10, ownerId: "me", ownershipState: "FRONTIER" })];

describe("the First battle chapter's camp", () => {
  beforeEach(() => resetGuideCampForTests());

  it("points at the server's lead while it is fog, then at the camp once seen, and sees it fall", () => {
    const state = campState(home, { x: 30, y: 10 });
    expect(guideCampOf(state)).toMatchObject({ target: { x: 30, y: 10 }, inFog: true, sighted: false, won: false });

    // The guided flight shows the camp; PLAYER_UPDATE then clears the lead.
    state.tiles.set("30,10", campTile(30, 10));
    state.guideCampLead = undefined;
    state.tilesRevision += 1;
    state.selected = { x: 30, y: 10 };
    expect(guideCampOf(state)).toMatchObject({ target: { x: 30, y: 10 }, inFog: false, sighted: true, won: false, selected: true, flagTiles: [{ x: 11, y: 10 }, { x: 10, y: 10 }] });

    state.tiles.set("30,10", tile({ x: 30, y: 10, ownerId: "me", ownershipState: "FRONTIER" }));
    state.tilesRevision += 1;
    expect(guideCampOf(state)).toMatchObject({ target: { x: 30, y: 10 }, sighted: true, won: true });
  });

  // Regression (round 2, pt-oldphone): the chapter's camp was across the sea from every flag, so "March Attack
  // from your flag" stopped short three times. The chapter prefers a known camp the player can march to by land
  // (judged on what the player knows), and leaves a camp a march has stopped short on for one that has a route.
  const seaRing = (cx: number, cy: number): Tile[] =>
    [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([dx, dy]) => tile({ x: cx + dx!, y: cy + dy!, terrain: "SEA" }));

  it("prefers a camp the player can march to over a nearer one ringed by known sea", () => {
    const state = campState([...home, campTile(20, 10), ...seaRing(20, 10), campTile(30, 10)]);
    expect(guideCampOf(state)).toMatchObject({ target: { x: 30, y: 10 }, landRoute: true });
  });

  it("moves on from a camp a march stopped short on to one with a land route", () => {
    const state = campState([...home, campTile(20, 10), campTile(30, 10)]);
    expect(guideCampOf(state)).toMatchObject({ target: { x: 20, y: 10 }, landRoute: true });
    state.tiles.set("11,10", tile({ x: 11, y: 10, ownerId: "me", ownershipState: "FRONTIER", muster: { ownerId: "me", amount: 519, mode: "HOLD", updatedAt: 0, marchStopped: { x: 20, y: 10, at: Date.now() } } }));
    state.tilesRevision += 1;
    expect(guideCampOf(state)).toMatchObject({ target: { x: 30, y: 10 }, landRoute: true });
  });

  it("with only a cut-off camp, says it has no land route", () => {
    const state = campState([...home, campTile(20, 10), ...seaRing(20, 10)]);
    expect(guideCampOf(state)).toMatchObject({ target: { x: 20, y: 10 }, sighted: true, landRoute: false });
  });

  // Six-player playtest 2026-12-29 (pt-warlord): the guide marked a camp whose land cost 1,865 manpower; he could hold 1,230.
  it("with regiments on, passes over a camp the player could never pay to reach, or waits when it is the only one", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    try {
      // 14 tiles of open land the short way; the farther camp has the player's own land up to its door.
      const own = Array.from({ length: 24 }, (_, i) => tile({ x: 10, y: 11 + i, ownerId: "me", ownershipState: "FRONTIER" }));
      const state = campState([...home, ...own, campTile(26, 10), campTile(10, 36)]);
      state.manpowerCap = 300;
      state.expandPriceAnchors = [{ x: 10, y: 10 }];
      expect(guideCampOf(state)).toMatchObject({ target: { x: 10, y: 36 }, landRoute: true });
      expect(guideCampOf(state).tooDear).toBeUndefined();
      resetGuideCampForTests();
      const only = campState([...home, campTile(26, 10)]);
      only.manpowerCap = 300;
      only.expandPriceAnchors = [{ x: 10, y: 10 }];
      const camp = guideCampOf(only);
      expect(camp).toMatchObject({ target: { x: 26, y: 10 }, tooDear: true });
      const step = GUIDE_STEPS.find((s) => s.id === "contest-attack")!;
      const input = stepInput({ camp, musterUnlocked: true });
      expect(step.isAvailable?.(input)).toBe(false);
      expect(typeof step.waitingNote === "function" ? step.waitingNote(input) : step.waitingNote).toBe(CAMP_TOO_DEAR_NOTE);
      only.manpowerCap = 2_000;
      expect(guideCampOf(only).tooDear).toBeUndefined();
    } finally {
      resetClientRegiments();
    }
  });

  it("with no lead, picks the nearest live camp on the map near home, not frontier or far camps", () => {
    const state = campState([...home, tile({ x: 14, y: 10, ownerId: "barbarian-1", ownershipState: "FRONTIER" }), campTile(60, 10), campTile(25, 12)]);
    expect(guideCampOf(state)).toMatchObject({ target: { x: 25, y: 12 }, sighted: true, bordersMine: false });
    const none = guideCampOf(campState(home));
    expect(none.target).toBeUndefined();
    expect(none.sighted).toBe(false);
  });
});

const noCamp: GuideCamp = { inFog: false, sighted: false, won: false, bordersMine: false, selected: false, flagTiles: [], landRoute: false, marching: false };
const stepInput = (overrides: Partial<GuideInput> = {}): GuideInput => ({
  checklist: { step: "DONE", townFound: true, townExpanded: true, foodFound: true, foodExpanded: true, foodSlotsFound: 4, foodSlotsClaimed: 4, foodSlotsTarget: 4, highlightTiles: [] },
  footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } },
  manufactoryResearched: true,
  manufactoryUnlocked: true,
  afcUpgradeReady: false,
  afcUpgradeInstalled: true,
  foodSlotFree: true,
  rivalHouseMet: false,
  diplomacyUsed: false,
  panned: true,
  zoomed: true,
  openPanel: null,
  hudV2: true,
  activityDashboardOpen: true,
  manifestCount: 1,
  ownsBuiltStructure: true,
  ownsRelayBeacon: true,
  beaconSite: () => undefined,
  buildTargetTiles: [],
  musterUnlocked: false,
  ownsMusterFlag: false,
  musterTargetTiles: [],
  attackLaunched: false,
  attackTargetTiles: () => [],
  truceStage: "none",
  camp: noCamp,
  grow: () => EMPTY_GUIDE_GROW,
  allianceStanding: "SWEAR",
  allianceSeen: false,
  scout: "ready",
  exploreTarget: () => undefined,
  nothingToExplore: () => true,
  scoutFlights: 3,
  ...overrides
});

/** Everything before the First battle chapter done, as a player 8 minutes in. */
const beforeBattle = (): Set<string> => {
  const first = GUIDE_STEPS.findIndex((s) => s.id === "camp-scout");
  return new Set([...GUIDE_STEPS.slice(0, first).map((s) => s.id), "path-battle"]);
};

const stepId = (input: GuideInput, done = beforeBattle()): string | false => {
  const view = evaluateGuide(input, done);
  return view.kind === "step" && view.step.id;
};

describe("First battle: the guide's last chapter", () => {
  it("is one of the two endings, right before its Finish", () => {
    const battle = GUIDE_STEPS.filter((s) => s.path === "battle").map((s) => s.id);
    expect(battle).toEqual(["camp-scout", "contest-muster", "camp-regiment", "camp-odds", "contest-attack", "camp-win", "turn-finish"]);
  });

  it("walks scout -> flag -> odds -> attack -> win on the camp", () => {
    const lead = { x: 30, y: 10 };
    const scouting = evaluateGuide(stepInput({ camp: { ...noCamp, target: lead, inFog: true } }), beforeBattle());
    expect(scouting).toMatchObject({ kind: "step", step: { id: "camp-scout" }, title: "An Insurgent camp is near: tap the mark, then Go", highlightTiles: [lead], chapterTitle: "First battle" });

    const away = evaluateGuide(stepInput({ scout: "out", camp: { ...noCamp, target: lead, inFog: true } }), beforeBattle());
    expect(away).toMatchObject({ title: "Your drone is out: the Insurgent camp is next", highlightTiles: [] });

    const seen: GuideCamp = { ...noCamp, target: lead, sighted: true, flagTiles: [{ x: 11, y: 10 }], landRoute: true };
    const done = new Set([...beforeBattle(), "camp-scout"]);
    const muster = evaluateGuide(stepInput({ camp: seen, musterUnlocked: true }), done);
    expect(muster).toMatchObject({ step: { id: "contest-muster" }, title: "Tap your marked land nearest the camp, then Stage Muster", highlightTiles: [{ x: 11, y: 10 }] });

    done.add("contest-muster");
    expect(stepId(stepInput({ camp: seen, musterUnlocked: true, ownsMusterFlag: true }), done)).toBe("camp-odds");
    done.add("camp-odds");
    const attack = evaluateGuide(stepInput({ camp: { ...seen, selected: true }, musterUnlocked: true, ownsMusterFlag: true }), done);
    expect(attack).toMatchObject({ step: { id: "contest-attack" }, title: "Tap the camp, then Attack", highlightTiles: [lead] });

    done.add("contest-attack");
    const fighting = evaluateGuide(stepInput({ camp: seen, musterUnlocked: true, attackLaunched: true }), done);
    expect(fighting).toMatchObject({ step: { id: "camp-win" }, title: "Your troops are fighting their way to the camp" });
    const won = evaluateGuide(stepInput({ camp: { ...seen, won: true }, musterUnlocked: true }), done);
    expect(won.kind === "step" && won.newlyCompleted).toContain("camp-win");
    expect(won.kind === "step" && won.step.id).toBe("turn-finish");
  });

  // Fast playtest run 5 (pt-oldphone): with the march already under way the guide still asked for one.
  it("moves on once a flag is marching to the camp", () => {
    const camp: GuideCamp = { ...noCamp, target: { x: 30, y: 10 }, sighted: true, landRoute: true, marching: true };
    const view = evaluateGuide(stepInput({ camp, musterUnlocked: true, ownsMusterFlag: true }), new Set([...beforeBattle(), "camp-scout", "contest-muster", "camp-odds"]));
    expect(view).toMatchObject({ step: { id: "camp-win" }, title: "Your troops are marching to the camp" });
  });

  it("counts only the player's own flag marching on that camp", () => {
    const flag = (ownerId: string, targetX: number, mode: "MARCH" | "HOLD" = "MARCH") => ({ x: 1, y: 1, terrain: "LAND", ownerId, muster: { ownerId, mode, targetX, targetY: 10 } }) as unknown as Tile;
    expect(flagMarchingOn([flag("me", 30)], "me", { x: 30, y: 10 })).toBe(true);
    expect(flagMarchingOn([flag("rival", 30), flag("me", 31), flag("me", 30, "HOLD")], "me", { x: 30, y: 10 })).toBe(false);
  });

  it("waits on the march steps with a clear line while the camp has no land route, instead of looping or finishing", () => {
    const cutOff: GuideCamp = { ...noCamp, target: { x: 30, y: 10 }, sighted: true, flagTiles: [{ x: 11, y: 10 }], landRoute: false };
    const done = new Set([...beforeBattle(), "camp-scout", "camp-odds"]);
    const view = evaluateGuide(stepInput({ camp: cutOff, musterUnlocked: true }), done);
    expect(view).toMatchObject({ kind: "step", step: { id: "contest-muster" }, waiting: true, title: NO_LAND_ROUTE_NOTE });
    // Once a land route is known, the march steps carry on.
    expect(stepId(stepInput({ camp: { ...cutOff, landRoute: true }, musterUnlocked: true }), done)).toBe("contest-muster");
  });

  it("with no camp anywhere, waits without blocking Finish", () => {
    expect(stepId(stepInput())).toBe("turn-finish");
  });

  it("a player who raised a flag under the old Contest chapter skips the camp flight", () => {
    const view = evaluateGuide(stepInput({ camp: { ...noCamp, target: { x: 30, y: 10 }, inFog: true } }), new Set([...beforeBattle(), "contest-muster"]));
    expect(view.kind === "step" && view.newlyCompleted).toContain("camp-scout");
  });
});

describe("First battle with standing regiments", () => {
  const camp: GuideCamp = { ...noCamp, target: { x: 30, y: 10 }, sighted: true, landRoute: true };
  const flagTiles = [{ x: 11, y: 10 }];
  const regiments = { onFlags: 0, coming: 0, waiting: false, owned: 0, flagTiles };
  const flagUp = new Set([...beforeBattle(), "camp-scout", "contest-muster"]);
  const at = (overrides: Partial<GuideInput>, done = flagUp) => evaluateGuide(stepInput({ camp, musterUnlocked: true, ownsMusterFlag: true, regiments, ...overrides }), done);
  beforeEach(() => applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }));
  afterEach(() => resetClientRegiments());

  // Six-player playtest 2026-12-29: the guide ordered an attack from a flag nobody stood on.
  it("asks for a regiment after the flag, until one is on its way", () => {
    expect(at({})).toMatchObject({ step: { id: "camp-regiment" }, title: "Tap your flag, then Train Regiment", highlightTiles: flagTiles, anchor: "regiment" });
    expect(at({ regiments: { ...regiments, waiting: true } })).toMatchObject({ title: "Tap your flag, then Call Regiment" });
    expect(at({ regiments: { ...regiments, coming: 1 } })).toMatchObject({ step: { id: "camp-odds" } });
  });

  it("says it waits for them, not that they march, while none has reached the flag", () => {
    const ordered = new Set([...flagUp, "camp-regiment", "camp-odds", "contest-attack"]);
    const marching = { ...camp, marching: true };
    expect(at({ camp: marching, regiments: { ...regiments, coming: 2 } }, ordered)).toMatchObject({ step: { id: "camp-win" }, title: "Waiting for your regiments to reach the flag" });
    expect(at({ camp: marching, regiments: { ...regiments, onFlags: 2 } }, ordered)).toMatchObject({ title: "Your troops are marching to the camp" });
  });

  it("neither shows nor counts while regiments are off", () => {
    const total = (): number => { const view = at({}); return view.kind === "step" ? view.totalCount : 0; };
    const on = total();
    resetClientRegiments();
    expect(total()).toBe(on - 2); // the guard step and the flag's regiment
    expect(at({ regiments: undefined })).toMatchObject({ step: { id: "camp-odds" } });
  });

  it("reads the regiments standing on and bound for the flags", () => {
    const flag = tile({ x: 11, y: 10, ownerId: "me", muster: { ownerId: "me", amount: 100, mode: "HOLD", updatedAt: 0, regiments: [{ id: "a", homeX: 0, homeY: 0, size: 100 }] } });
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [{ id: "b", unitId: "LEVY", homeX: 0, homeY: 0, size: 100, status: "TRAINING", readyAt: 9, forFlagX: 11, forFlagY: 10 }] });
    expect(guideRegimentsOf(new Map([["11,10", flag]]), flagTiles)).toMatchObject({ onFlags: 1, coming: 1, waiting: false });
  });
});

describe("Diplomacy: fealty on its own terms", () => {
  it("names the fealty button the player will see and explains liege and sworn House without the word alliance", () => {
    const done = new Set(GUIDE_STEPS.filter((s) => s.id !== "diplomacy-alliance" && s.id !== "turn-finish").map((s) => s.id));
    const view = evaluateGuide(stepInput({ rivalHouseMet: true, allianceStanding: "SWEAR" }), done);
    expect(view).toMatchObject({ step: { id: "diplomacy-alliance" }, title: "Tap a rival House, then Swear fealty" });
    expect(view.kind === "step" && view.why).toContain("Swear fealty");
    expect(view.kind === "step" && view.why).toContain("liege");
    expect(view.kind === "step" && String(view.why)).not.toMatch(/allian|\bally\b|allies/i);
    const demand = evaluateGuide(stepInput({ rivalHouseMet: true, allianceStanding: "DEMAND" }), done);
    expect(demand).toMatchObject({ title: "Tap a rival House, then Demand fealty" });
    const seen = evaluateGuide(stepInput({ rivalHouseMet: true, allianceStanding: "SWEAR", allianceSeen: true }), done);
    expect(seen.kind === "step" && seen.newlyCompleted).toContain("diplomacy-alliance");
  });

  it("reads the side from the met Houses, and sees either of the deal screen's fealty options", () => {
    expect(guideAllianceStanding(["a", "b"], (id) => (id === "b" ? "SWEAR" : "DEMAND"))).toBe("SWEAR");
    expect(guideAllianceStanding(["a"], () => "DEMAND")).toBe("DEMAND");
    expect(guideAllianceStanding([], () => undefined)).toBe("SWEAR");
    const none = { allies: [], outgoingAllianceRequests: [], incomingAllianceRequests: [] };
    document.body.innerHTML = `<button data-trade-kind="alliance:DEMAND" aria-pressed="false">Demand fealty</button>`;
    expect(guideAllianceSeen(none, document)).toBe(false);
    document.body.querySelector("button")!.setAttribute("aria-pressed", "true");
    expect(guideAllianceSeen(none, document)).toBe(true);
    document.body.innerHTML = "";
  });
});
