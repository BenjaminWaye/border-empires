// @vitest-environment happy-dom
// Attacker playtest, 2026-12-27: a war fought through the real UI. Every screen that quoted odds read the single
// roll (37%) for battles at 85-100%, the flag's Attack… sheet still talked manpower, Light was sent as Normal, and a
// won battle left nothing on screen.
import { noteFightOdds } from "../client-battle-banner/client-battle-banner.js";
import { REGIMENTS_MESSAGE_TYPE, type FlagRegiment, type RegimentBattleReport } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { showArrowGestureConfirmSheet } from "../client-arrow-gesture-confirm-sheet.js";
import { attackCommitForTarget } from "../client-attack-commit/client-attack-commit.js";
import { attackOddsAtCommit } from "../client-attack-odds/client-attack-odds.js";
import { hideEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";
import { battlePreviewHtml } from "../client-hud-v2/client-hud-v2-battle.js";
import { sheetEfforts } from "../client-hud-v2/client-hud-v2-battle-sheet.js";
import { tileFactsFor } from "../client-hud-v2/client-hud-v2-tile-facts.js";
import { launchAttacksWithEffort, type AttackLaunchDeps } from "../client-launch-attack-effort/client-launch-attack-effort.js";
import { orderPreview } from "../client-muster-orders/client-muster-order-preview.js";
import { stageMusterConsequences } from "../client-muster-stage-confirm/client-muster-stage-confirm.js";
import { musterStatusText } from "../client-side-panel-html/client-side-panel-html.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile, TileCombatBreakdown } from "../client-types.js";
import { notifyCombatResult } from "../client-network/client-combat-result-notifications.js";
import { announceRegimentBattles, recentBattleMarkerLabel } from "./client-regiments-battle-alerts.js";
import { rememberRegimentBattleOdds, resetRegimentBattleOdds } from "./client-regiments-battle-odds.js";
import { createEmptyFlagAnnouncer } from "./client-regiments-empty-flag.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const regiments = (count: number): FlagRegiment[] => Array.from({ length: count }, (_, i) => ({ id: `r${i}`, homeX: 0, homeY: 0, size: 100 }));
const flagTile = (x: number, y: number, count: number): Tile =>
  ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: count * 100, mode: "HOLD", updatedAt: Date.now(), regiments: regiments(count) } }) as Tile;

/** Militia and one regiment on (2,0): the single roll says 37%, the battle 5 / 88 / 90 / 91%. */
const BATTLE = { units: 2, odds: [{ ratio: 1, regiments: 2, winChance: 0.05 }, { ratio: 2, regiments: 4, winChance: 0.88 }, { ratio: 3, regiments: 6, winChance: 0.9 }, { ratio: 4, regiments: 8, winChance: 0.91 }] };

const setup = (battle: unknown = BATTLE) => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 1_700;
  state.manpowerCap = 1_700;
  state.tiles.set("1,0", { x: 1, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);
  state.tiles.set("2,0", { x: 2, y: 0, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED" } as Tile);
  state.tiles.set("1,1", flagTile(1, 1, 1));
  state.tiles.set("1,4", flagTile(1, 4, 6));
  for (const from of ["1,0", "1,4"]) state.attackPreviewCacheByKey.set(`${from}->2,0`, { fromKey: from, toKey: "2,0", valid: true, winChance: 0.37, receivedAt: Date.now() });
  if (battle) rememberRegimentBattleOdds("2,0", battle);
  const deps: AttackLaunchDeps = {
    keyFor, pickOriginForTarget: () => state.tiles.get("1,0"), isTileOwnedByAlly: () => false,
    queueSpecificTargets: vi.fn((keys: string[]) => ({ queued: keys.length, skipped: 0, queuedKeys: keys })),
    processActionQueue: vi.fn(() => true), attackQueueFailureReason: () => "", pushFeed: vi.fn(), showCaptureAlert: vi.fn(), hideTileActionMenu: vi.fn()
  };
  return { state, deps, target: state.tiles.get("2,0")! };
};
const info = (): string => document.querySelector("[data-effort-info]")?.textContent ?? "";
const notes = (): string => document.querySelector("[data-effort-fill]")?.textContent ?? "";
const details = (): string => document.querySelector("[data-effort-details-lines]")?.textContent ?? "";
const pick = (preset: string): void => document.querySelector<HTMLButtonElement>(`[data-effort-preset="${preset}"]`)?.click();
const go = (): void => document.querySelector<HTMLButtonElement>("[data-effort-go]")?.click();

beforeEach(() => {
  window.localStorage.clear();
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] }, 1_000);
});
afterEach(() => {
  hideEffortConfirmSheet();
  resetClientRegiments();
  resetRegimentBattleOdds();
  resetActionMarkers();
});

describe("the odds a player attacks on", () => {
  it("are the battle's at each effort on the Attack sheet", () => {
    const { state, deps, target } = setup();
    launchAttacksWithEffort(state, { targetKeys: ["2,0"], scope: "single", selected: target }, deps);
    expect(info()).toContain("Win 88%");
    pick("light");
    expect(info()).toContain("Win 5%");
    pick("double");
    expect(info()).toContain("Win 91%");
  });

  it("are the battle's on the tile, with the effort they are for", () => {
    const { state, target } = setup();
    const side = { base: 10, infrastructure: [], infrastructureMult: 1, effectiveBase: 10, battle: [], battleMult: 1, effective: 10 };
    const view = { combatBreakdown: { winChance: 0.37, attacker: side, defender: side } as TileCombatBreakdown, overviewLines: [] };
    expect(tileFactsFor(target, view, state.me)).toContainEqual({ label: "Odds", value: "88% at 2:1", tone: "good" });
  });

  // Six-player playtest 2027-01-01 (pt-predator): "Odds 70%" on the tile while the army attacked it at 92%.
  it("are the fight's own on the tile while it is fought", () => {
    const { state, target } = setup();
    const view = { overviewLines: [] };
    noteFightOdds(target, 0.92, 10_000);
    expect(tileFactsFor(target, view, state.me, 9_000)).toContainEqual({ label: "Odds", value: "92% in this fight", tone: "good" });
    expect(tileFactsFor(target, view, state.me, 10_001).some((f) => f.label === "Odds")).toBe(false);
  });

  // The same player: the camp's tile gave the odds of 60 manpower, 70%; two regiments have 89%.
  it("are a camp's at the effort an attack opens with, not at the least it may be attacked with", () => {
    const { state } = setup();
    const camp = { x: 3, y: 0, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as Tile;
    const side = { base: 10, infrastructure: [], infrastructureMult: 1, effectiveBase: 10, battle: [], battleMult: 1, effective: 10 };
    const view = { combatBreakdown: { winChance: 0.7, attacker: side, defender: side } as TileCombatBreakdown, overviewLines: [] };
    expect(tileFactsFor(camp, view, state.me)).toContainEqual({ label: "Odds", value: "89% at 2:1", tone: "good" });
  });

  // Owner 2026-12-27, "Battles everywhere": garrisoned land is always a battle, so the single roll is never shown for it.
  it("stay blank until the battle's own arrive, never the single roll", () => {
    const { state, deps, target } = setup(null);
    const at = (commit: number) => attackOddsAtCommit(state, target, commit, deps);
    expect(at(30)).toBeUndefined();
    expect(at(120)).toBeUndefined();
  });

  it("are the single roll's at an Insurgent camp, which fights no battle, and rise with each regiment the effort sends", () => {
    const { state, deps, target } = setup(null);
    const camp = { ...target, ownerId: "barbarian-1" };
    const at = (commit: number) => attackOddsAtCommit(state, camp, commit, deps);
    expect(at(30)).toBeGreaterThan(0.37);
    // 1 regiment against 2 and 4 (six-player playtest 2026-12-29: more effort did nothing at a camp).
    expect(at(60) ?? 0).toBeGreaterThan(at(30) ?? 1);
    expect(at(120) ?? 0).toBeGreaterThan(at(60) ?? 1);
  });

  it("show as ratios on the battle screen, not manpower", () => {
    const { state, deps, target } = setup();
    launchAttacksWithEffort(state, { targetKeys: ["2,0"], scope: "single", selected: target }, deps);
    const efforts = sheetEfforts();
    expect(efforts.map((e) => e.note)).toEqual(["1:1", "2:1", "3:1", "4:1"]);
    const side = { id: "me", name: "Me", color: undefined, role: "", sub: "" };
    const html = battlePreviewHtml({ title: "Jungle", coords: { x: 2, y: 0 }, you: side, them: side, breakdown: undefined, winPct: 88, efforts, commit: undefined });
    expect(html).toContain("<span>2:1</span>");
    expect(html).not.toContain(" MP</span>");
  });
});

describe("the Attack sheet", () => {
  it("sends Light as Light: it was dropped and fought at Normal", () => {
    const { state, deps, target } = setup();
    launchAttacksWithEffort(state, { targetKeys: ["2,0"], scope: "single", selected: target }, deps);
    pick("light");
    go();
    expect(attackCommitForTarget(state, 2, 0)).toBe(30);
  });

  // Owner 2026-12-27: "Remove all that text! … this is a game not a book".
  it("says only what it takes and what the paying flag has: the nearest holding enough, not the nearest", () => {
    const { state, deps, target } = setup();
    launchAttacksWithEffort(state, { targetKeys: ["2,0"], scope: "single", selected: target }, deps);
    expect(notes()).toBe("4 of 6 regiments fight\nNo flank · a second flag on another side: +25%");
  });
});

describe("a flag's Attack… sheet", () => {
  const open = (change: (state: ReturnType<typeof setup>["state"]) => void = () => {}) => {
    const { state } = setup();
    change(state);
    const sendGameMessage = vi.fn((_payload: unknown) => true);
    const pushFeed = vi.fn();
    state.tiles.set("2,1", { x: 2, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);
    showArrowGestureConfirmSheet(state, { x: 1, y: 4 }, { x: 2, y: 0 }, keyFor, { sendGameMessage, pushFeed, renderHud: vi.fn() });
    return { state, sendGameMessage, pushFeed };
  };

  it("offers the four ratios with the battle's odds and what the flag needs", () => {
    const { state } = open();
    expect(Array.from(document.querySelectorAll(".effort-confirm-preset small"), (el) => el.textContent)).toEqual(["1:1", "2:1", "3:1", "4:1"]);
    expect(info()).toContain("Win chance 88%");
    expect(info()).not.toContain("commits");
    expect(notes().split("\n")).toEqual(["4 of 6 regiments fight", expect.stringMatching(/^Reaches \(2, 0\) in ~\d+s · unexplored land on the way$/), expect.stringMatching(/^Claims on the way \d+ MP$/)]);
    // Eight lines of small print (six-player playtest 2027-01-01, pt-oldphone): what any march does waits behind Details.
    const lines = document.querySelector<HTMLElement>("[data-effort-details-lines]")!;
    expect(lines.hidden).toBe(true);
    document.querySelector<HTMLButtonElement>("[data-effort-details]")!.click();
    expect(lines.hidden).toBe(false);
    expect(details().split("\n")).toEqual(["No flank · a second flag on another side: +25%", "Lost regiments are replaced · 100 MP each", "The army moves to each tile it wins and regroups 1 min"]);
    // The label on the arrow agrees with the sheet.
    expect(state.winChancePaint?.entries.find((entry) => entry.x === 2 && entry.y === 0)?.winChance).toBeCloseTo(0.88, 6);
  });

  // Round 20 (pt-oldphone): "Claims on the way 150 MP" and nothing else; the town went unfed and Integrity fell.
  it("with no fight, says what taking the town does to food", () => {
    open((state) => {
      state.tiles.set("2,0", { x: 2, y: 0, terrain: "LAND", town: { name: "Aetherwick", type: "MARKET", populationTier: "TOWN" } } as unknown as Tile);
      Object.assign(state, { resourceSlots: { supply: { FOOD: 1 }, demand: { FOOD: 1 } } });
    });
    expect(document.querySelector(".effort-confirm-title")?.textContent).toBe("March: Aetherwick · unclaimed");
    expect(info()).toContain("No enemy seen on the way");
    expect(notes()).toMatch(/\d+ food short once garrisoned/);
  });

  // Round 19: "Against you" stood on a 96% march, and the card for "Dock · House Brassmoor" was titled "(349, 204)".
  it("is titled with the place, and keeps what is against you behind Details when a win is likely", () => {
    const side = { base: 10, infrastructure: [], infrastructureMult: 1, effectiveBase: 10, battle: [], battleMult: 1, effective: 10 };
    open((state) => {
      state.playerNames.set(state.tiles.get("2,0")!.ownerId!, "House Brassmoor");
      state.tiles.set("2,0", { ...state.tiles.get("2,0")!, town: undefined, fort: undefined, dockId: "d1" } as unknown as Tile);
      state.attackPreviewCacheByKey.set("1,4->2,0", { fromKey: "1,4", toKey: "2,0", valid: true, winChance: 0.3, receivedAt: Date.now(), defender: { ...side, infrastructure: [{ label: "Garrisoned tile", mult: 1.3 }] } });
    });
    expect(document.querySelector(".effort-confirm-title")?.textContent).toBe("March: Dock · House Brassmoor");
    expect(notes()).not.toContain("Against you");
    expect(details()).toContain("Against you: Garrisoned tile");
  });

  // Six-player playtest 2026-12-31 (pt-warlord): the plan said 110 MP and the regiments lost 180 more on a rival's open land.
  it("says how much a rival's open land on the way can wear off the regiments", () => {
    expect((open(), details())).not.toContain("wears your regiments");
    document.body.innerHTML = "";
    open((state) => {
      // A band across the way: an army fights only the tile its route crosses, none beside it.
      for (const [x, y] of [0, 1, 2, 3, 4, 5].map((x) => [x, 2] as const)) state.tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ownerId: "them", ownershipState: "FRONTIER" } as Tile);
    });
    expect(details()).toContain("Rival land on the way wears your regiments by up to 15");
  });

  // Six-player playtest 2027-01-01 (pt-grandparent): "Win chance 100%, reaches in ~5s", from a flag nobody stood on.
  it("says an empty flag needs a regiment for open hostile land too", () => {
    const hostile = { x: 2, y: 0, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "FRONTIER" } as Tile;
    open((state) => { state.tiles.set("2,0", hostile); state.tiles.set("1,4", flagTile(1, 4, 0)); });
    expect(document.body.textContent).toContain("Needs 1 regiment. You can raise 0");
    document.body.innerHTML = "";
    open((state) => state.tiles.set("2,0", hostile));
    expect(document.body.textContent).not.toContain("Needs 1 regiment");
  });

  // Six-player playtest 2027-01-01 (pt-predator): 43% for six regiments with three to send, and the reason for the bad
  // odds only on the Assault screen, at the walls.
  it("gives the odds of the regiments that can be had, and names what counts most against them", () => {
    rememberRegimentBattleOdds("2,0", { ...BATTLE, between: [{ regiments: 3, winChance: 0.3 }] });
    const side = { base: 10, infrastructure: [], infrastructureMult: 1, effectiveBase: 10, battle: [], battleMult: 1, effective: 10 };
    open((state) => {
      state.manpower = 0;
      state.tiles.set("1,4", flagTile(1, 4, 3));
      rememberRegimentBattleOdds("2,0", { ...BATTLE, between: [{ regiments: 3, winChance: 0.3 }] });
      state.attackPreviewCacheByKey.set("1,4->2,0", { fromKey: "1,4", toKey: "2,0", valid: true, winChance: 0.37, receivedAt: Date.now(), defender: { ...side, infrastructure: [{ label: "Attacker missing Umbrite Weapons Factory", mult: 2 }] } });
    });
    pick("extra");
    expect(info()).toContain("Win chance 30% with the 3 you can raise · 90% with 6");
    expect(document.body.textContent).toContain("Send 3");
    expect(notes()).toContain("They have an Umbrite Weapons Factory: ×2 defence until you build one");
  });

  // Six-player playtest 2026-12-31 (pt-predator): "~6 min of marching" for a march that had hours to wait.
  it("says when a march that waits for manpower lands", () => {
    open((state) => Object.assign(state, { manpower: 4, manpowerCap: 5_000, manpowerRegenPerMinute: 1, nextManpowerBatchAmount: 0, nextManpowerBatchAmountAt: Date.now() }));
    expect(notes()).toMatch(/Stops on the way for manpower · reaches \(\d+, \d+\) in ~\d+ h/);
  });

  // Six-player playtest 2026-12-29: nothing said a march cost more than the player had, or could ever have.
  it("says when the land on the way is out of reach, and still lets you send", () => {
    const { sendGameMessage } = open((state) => { state.manpower = 4; state.manpowerCap = 5; });
    expect(notes()).toMatch(/Claims on the way \d+ MP · you have 4/);
    // It promised an arrival all the same (seen in play 2026-12-29).
    expect(notes()).toContain("Stops on the way until your manpower covers it");
    expect(notes()).not.toContain("Reaches");
    expect(document.querySelector("[data-effort-gate]")?.textContent).toMatch(/^Land on the way costs \d+ manpower\. You can hold 5\.$/);
    go();
    expect(sendGameMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER" }));
    document.querySelector<HTMLButtonElement>("[data-effort-override]")?.click();
    go();
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", mode: "MARCH" }));
  });

  it("sends the chosen ratio", () => {
    const { sendGameMessage, pushFeed } = open();
    pick("light");
    go();
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", mode: "MARCH", commitManpower: 30 }));
    expect(pushFeed).toHaveBeenCalledWith("March sent: 1:1 from (1, 4) to (2, 0)", "combat", "info");
  });
});

describe("what the player is told", () => {
  const battle = (overrides: Partial<RegimentBattleReport> = {}): RegimentBattleReport => ({
    id: "battle:2,0:1", at: 1_000, x: 2, y: 0, side: "ATTACKER", won: true, rounds: 8,
    attackerStart: 400, attackerLoss: 78.2, defenderStart: 136, defenderLoss: 136, militia: 36, regiments: 1, regimentsLost: 1, ...overrides
  });

  it("marks a battle's result and losses on its tile, once", () => {
    const { state } = setup();
    announceRegimentBattles(state, [battle(), battle({ id: "b2", x: 3, side: "DEFENDER", won: false })], 2_000);
    expect(pendingActionMarkers().map((m) => [m.x, m.label])).toEqual([[3, "Lost · lost 136 of 136"], [2, "Victory · lost 78 of 400"]]);
    expect(recentBattleMarkerLabel(2, 0)).toBe("Victory · lost 78 of 400");
    resetActionMarkers();
    announceRegimentBattles(state, [battle()], 2_000);
    expect(pendingActionMarkers()).toEqual([]);
  });

  describe("the coin a battle won", () => {
    const at = (x: number) => ({ x, y: 0 });
    const result = (state: ReturnType<typeof setup>["state"], x: number): void => {
      notifyCombatResult(
        state,
        { attackType: "ATTACK", attackerWon: true, defenderOwnerId: "enemy", pillagedGold: 35, target: at(x) },
        { targetTileBefore: undefined, originTileBefore: undefined }, undefined,
        { keyFor, combatResolutionAlert: () => ({ title: "Victory", detail: "", tone: "success" }), wasPredictedCombatAlreadyShown: () => false, appendFeedEntry: vi.fn(), showCaptureAlert: vi.fn() }
      );
    };
    const labels = (): string[] => pendingActionMarkers().map((m) => m.label);

    // 2026-12-29: the server sends the result first, so the battle's marker replaced "Victory · +1 coin" and dropped the coin.
    it("stays on the marker when the battle's report follows the fight's result", () => {
      const { state } = setup();
      result(state, 11);
      expect(labels()).toEqual(["Victory · +35 coin"]);
      announceRegimentBattles(state, [battle({ id: "c1", ...at(11) })], 2_000);
      expect(labels()).toEqual(["Victory · lost 78 of 400 · +35 coin"]);
      // Said once: the next battle there won nothing.
      announceRegimentBattles(state, [battle({ id: "c2", ...at(11) })], 2_000);
      expect(labels()).toEqual(["Victory · lost 78 of 400"]);
    });

    it("stays on the marker when the result comes second", () => {
      const { state } = setup();
      announceRegimentBattles(state, [battle({ id: "c3", ...at(12) })], 2_000);
      result(state, 12);
      expect(labels()).toEqual(["Victory · lost 78 of 400 · +35 coin"]);
    });

    it("isn't added to a battle this House defended", () => {
      const { state } = setup();
      result(state, 13);
      announceRegimentBattles(state, [battle({ id: "c4", ...at(13), side: "DEFENDER", won: false })], 2_000);
      expect(labels()).toEqual(["Lost · lost 136 of 136"]);
    });
  });

  it("doesn't mark an old battle resent after a reload", () => {
    const { state } = setup();
    announceRegimentBattles(state, [battle({ id: "b3" })], 600_000);
    expect(pendingActionMarkers()).toEqual([]);
  });

  it("raises no warning over a flag just raised, only one that runs out", () => {
    const announce = createEmptyFlagAnnouncer();
    expect(announce([{ x: 9, y: 9, amount: 0 }], true, 0)).toBeUndefined();
    announce([{ x: 9, y: 9, amount: 100 }], true, 1_000);
    announce([{ x: 9, y: 9, amount: 0 }], true, 2_000);
    expect(announce([{ x: 9, y: 9, amount: 0 }], true, 6_000)?.title).toBe("Flag has no regiments");
  });

  it("never blames manpower for a flag short of regiments", () => {
    const flag = { x: 1, y: 1, amount: 0, mode: "ADVANCE" as const, nextActionAt: 10_000, insufficientManpower: true };
    expect(musterStatusText(flag, 1_000)).toBe("Too few regiments for the nearest target — call or train more.");
  });

  it("explains Stage Muster without a pool draw", () => {
    expect(stageMusterConsequences(150).join(" ")).not.toMatch(/manpower|returns it to your pool/);
  });

  // Owner 2026-12-27: "waaay too much text". The map marks the targets, so the panel only says what it can't show.
  it("keeps a flag's Orders note to what the map doesn't mark", () => {
    const state = createInitialState();
    state.me = "me";
    const put = (x: number, y: number, extra: Partial<Tile>): void => { state.tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ...extra } as Tile); };
    put(50, 50, { ownerId: "me", ownershipState: "SETTLED" });
    const line = (order: "hold" | "advance" | "towns" | "losses", house?: string): string => orderPreview(state, 50, 50, order, house, (id) => `House ${id}`).line;
    for (const order of ["hold", "advance", "towns"] as const) expect(line(order)).toBe("Nothing in reach yet.");
    expect(line("losses", "rival")).toBe("Nothing in reach yet.");
    expect(line("losses")).toBe("Pick a House.");
    put(51, 50, { ownerId: "rival", ownershipState: "FRONTIER" });
    for (const order of ["hold", "advance"] as const) expect(line(order)).toBe("");
    expect(line("losses", "rival")).toBe("");
    // Which House it will fight is news, so that stays.
    expect(line("towns")).toBe("No town in sight. Attacks House rival.");
    put(51, 50, { ownerId: "rival", ownershipState: "SETTLED", town: {} as NonNullable<Tile["town"]> });
    expect(line("towns")).toBe("");
  });
});
