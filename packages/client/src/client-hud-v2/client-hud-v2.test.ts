import { describe, expect, it } from "vitest";
import type { ActiveTruceView, TileActionDef, TileMenuView } from "../client-types.js";
import { actionBarHtml, moreActions, selectBarButtons } from "./client-hud-v2-action-bar.js";
import { waystationFacts } from "./client-hud-v2-tile-facts.js";
import { orbFill, orbHtml } from "./client-hud-v2-orb.js";
import { resourceBarHtml, slotChipState } from "./client-hud-v2-resource-bar.js";
import { RIVAL_STRIP_CAP, rivalTokens, rivalsHtml } from "./client-hud-v2-rivals.js";
import { TRACKER_GROUP_CAP, trackerHtml, trackerNeeds } from "./client-hud-v2-tracker.js";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";

const truce = (otherPlayerId: string, endsAt: number): ActiveTruceView => ({ otherPlayerId, otherPlayerName: otherPlayerId, startedAt: 0, endsAt, createdByPlayerId: "me" });

const act = (id: TileActionDef["id"], extra: Partial<TileActionDef> = {}): TileActionDef => ({ id, label: id, ...extra });

describe("resource bar", () => {
  it("warns only when a slot is over capacity, not when full", () => {
    expect(slotChipState(2, 2)).toBe("normal");
    expect(slotChipState(3, 2)).toBe("over");
  });

  it("shows a shortfall in amber with a minus only when over", () => {
    const slots = { FOOD: 2, TITANIUM: 2, CRYSTAL: 0, UMBRITE: 0 };
    const html = resourceBarHtml({ gold: 1200, netPerMinute: 2, slotSupply: slots, slotDemand: { ...slots, TITANIUM: 3 }, integrityPct: 62 });
    // Playtest 2026-11-12: the phone chip showed "4" for both a shortfall (orange) and free slots (green); a shortfall now reads "−1".
    expect(html).toContain('<span class="hud-v2-chip-summary hud-v2-over">−1<span class="hud-v2-chip-unit"> short</span>');
    expect(html).toContain('<span class="hud-v2-chip-summary hud-v2-chip-zero">0<span class="hud-v2-chip-unit"> free</span>');
    // Regression: the coin chip said /h while Economy and the tile panel say /day.
    expect(html).toContain("+2880.0/day");
    // Review: the chip showed gross income; it is net of coin upkeep, like Economy, and a loss reads red.
    const loss = resourceBarHtml({ gold: 0, netPerMinute: -0.5, slotSupply: slots, slotDemand: slots, integrityPct: undefined });
    expect(loss).toContain('hud-v2-chip-rate hud-v2-chip-rate-loss" title="Net coin per day: income less coin upkeep">−720.0/day');
    expect(html).toContain('data-hud-v2-open="settings"');
  });

  it("shows free slots, not used / total, on every screen", () => {
    const slots = { FOOD: 437, TITANIUM: 1_250_000, CRYSTAL: 0, UMBRITE: 0 };
    const html = resourceBarHtml({ gold: 12_981_234, netPerMinute: 0, slotSupply: slots, slotDemand: { ...slots, FOOD: 378, TITANIUM: 0 }, integrityPct: 100 });
    // Owner 2026-11-17: desktop showed used / total; players only care what they can still use.
    expect(html).not.toContain("hud-v2-chip-slot");
    expect(html).not.toContain("hud-v2-chip-of");
    // Review: a bare green number didn't say what it counts; hover names it and keeps the totals.
    expect(html).toContain('data-hud-v2-chip="food" title="Food: 59 free slots (378 / 437 used)"');
    expect(html).not.toContain('class="hud-v2-chip-status"');
    expect(html).toContain('<span class="hud-v2-chip-summary hud-v2-chip-available">59<span class="hud-v2-chip-unit"> free</span>');
    expect(html).toContain('<span class="hud-v2-chip-exact">1,250,000</span><span class="hud-v2-chip-short" aria-hidden="true">1.25M</span>');
    expect(html).toContain('<span class="hud-v2-chip-exact">12,981,234</span><span class="hud-v2-chip-short" aria-hidden="true">12.9M</span>');
  });

  // Regression: Crystal showed as 0/0 on the bar before it was researched.
  it("leaves unresearched resources off the bar", () => {
    const slots = { FOOD: 2, TITANIUM: 2, CRYSTAL: 0, UMBRITE: 0 };
    const html = resourceBarHtml({ gold: 0, netPerMinute: 0, slotSupply: slots, slotDemand: slots, integrityPct: undefined, isRevealed: (r) => r !== "CRYSTAL" });
    expect(html).not.toContain('data-hud-v2-chip="crystal"');
    expect(html).toContain('data-hud-v2-chip="titanium"');
    const inUse = resourceBarHtml({ gold: 0, netPerMinute: 0, slotSupply: slots, slotDemand: { ...slots, CRYSTAL: 1 }, integrityPct: undefined, isRevealed: () => false });
    expect(inUse).toContain('data-hud-v2-chip="crystal"');
    expect(inUse).toContain('data-hud-v2-chip="food"');
  });
});

describe("tracker", () => {
  const base = { buildSlots: { busy: 0, limit: 3 }, afcReady: 0, flags: [], flagCap: 100, manpowerCap: 1000, building: [], queue: [], waypoints: [], slotsOpen: true, nowMs: 0 };

  it("lists free build slots, AFC upgrades and stalled flags as needs", () => {
    const needs = trackerNeeds({
      ...base,
      afcReady: 1,
      flags: [
        { x: 4, y: 5, amount: 10, mode: "ADVANCE", noTargetInRange: true },
        { x: 6, y: 7, amount: 50, mode: "HOLD" }
      ]
    });
    expect(needs.map((n) => n.kind)).toEqual(["afc", "flag"]);
    expect(needs[1]).toMatchObject({ x: 4, y: 5, sub: "No target in range" });
  });

  // Regression: an Advance flag saving up for its next target (37/207, still fighting) was listed as "stalled".
  // Flags drain the pool as they fill, so the pool sits near 0 while saving up: an empty pool is not a stall either.
  it("does not list a flag that is only saving up or still fighting", () => {
    const flags = [
      { x: 464, y: 17, amount: 37, mode: "ADVANCE" as const, insufficientManpower: true, inFlight: true },
      { x: 465, y: 17, amount: 37, mode: "ADVANCE" as const, insufficientManpower: true },
      { x: 466, y: 17, amount: 37, mode: "MARCH" as const, insufficientManpower: true },
      { x: 467, y: 17, amount: 20, mode: "ADVANCE" as const, inFlight: true, unfundableTarget: { x: 1, y: 1, required: 900 } },
      { x: 468, y: 17, amount: 20, mode: "HOLD" as const, noTargetInRange: true }
    ];
    expect(trackerNeeds({ ...base, flags })).toEqual([]);
    expect(trackerHtml({ ...base, flags })).not.toContain("Needs you");
  });

  // UI review of the flag-orders PR: a Take towns flag's row read "Advance".
  it("names each flag's order in its row", () => {
    const html = trackerHtml({ ...base, flags: [
      { x: 1, y: 1, amount: 30, mode: "ADVANCE" as const, focus: "TOWNS" as const },
      { x: 2, y: 2, amount: 30, mode: "HOLD" as const, focus: "BORDER" as const },
      { x: 3, y: 3, amount: 30, mode: "HOLD" as const }
    ] });
    expect(html).toContain("<b>Take towns</b>");
    expect(html).toContain("<b>Hold border</b>");
    expect(html).toContain("<b>Stay</b>");
  });

  // Regression (round 2, pt-oldphone): a march with no land route fell back to Hold and nothing said so.
  it("lists a flag whose march stopped for want of a route", () => {
    const needs = trackerNeeds({ ...base, flags: [{ x: 407, y: 307, amount: 519, mode: "HOLD", marchStopped: { x: 410, y: 300, at: 0 } }] });
    expect(needs).toEqual([{ kind: "flag", title: "Flag (407, 307) march stopped", sub: "No land route to (410, 300)", x: 407, y: 307 }]);
  });

  // Owner 2026-12-09 (pt-predator, pt-warlord): a flag that took its target dropped back to Hold and kept drawing
  // manpower with no word. It now waits for new orders or Clear, and the tracker says so.
  it("lists a flag that finished its orders and awaits new ones", () => {
    const needs = trackerNeeds({
      ...base,
      flags: [
        { x: 5, y: 6, amount: 80, mode: "HOLD", awaitingOrders: { at: 0, x: 7, y: 6 } },
        { x: 8, y: 9, amount: 40, mode: "HOLD", awaitingOrders: { at: 0 } }
      ]
    });
    expect(needs).toEqual([
      { kind: "flag", title: "Flag (5, 6) awaiting orders", sub: "Took (7, 6) · New orders or Clear", x: 5, y: 6 },
      { kind: "flag", title: "Flag (8, 9) awaiting orders", sub: "New orders or Clear", x: 8, y: 9 }
    ]);
  });

  it("sends an idle army to the page that lists its next targets", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    try {
      const army = { x: 5, y: 6, amount: 80, mode: "HOLD" as const, awaitingOrders: { at: 0, x: 7, y: 6 }, regiments: [{ id: "a", homeX: 1, homeY: 1, size: 80 }] };
      const needs = (flags: object[]) => trackerNeeds({ afcReady: 0, manpowerCap: 1_000, flags: flags as never });
      expect(needs([army])).toMatchObject([{ sub: "Took (7, 6) · Pick the next target", opens: "regiments" }]);
      expect(needs([{ ...army, noTargets: true }])).toMatchObject([{ sub: "Took (7, 6) · No enemy in reach. Scout, or send them home", opens: "regiments" }]);
      expect(needs([army, { ...army, x: 9 }]).every((need) => need.opens === undefined)).toBe(true);
    } finally {
      resetClientRegiments();
    }
  });

  it("lists flags awaiting orders after a stalled flag, so the cap never hides the stall", () => {
    const needs = trackerNeeds({
      ...base,
      flags: [
        { x: 5, y: 6, amount: 80, mode: "HOLD", awaitingOrders: { at: 0 } },
        { x: 1, y: 1, amount: 10, mode: "ADVANCE", noTargetInRange: true }
      ]
    });
    expect(needs.map((need) => need.title)).toEqual(["Flag (1, 1) stalled", "Flag (5, 6) awaiting orders"]);
  });

  it("lists idle flags with no target, or a target beyond what the flag can hold", () => {
    const needs = trackerNeeds({
      ...base,
      manpowerCap: 600,
      flags: [
        { x: 1, y: 1, amount: 10, mode: "ADVANCE", noTargetInRange: true },
        { x: 2, y: 2, amount: 150, mode: "ADVANCE", insufficientManpower: true, unfundableTarget: { x: 3, y: 3, required: 300 } },
        { x: 4, y: 4, amount: 150, mode: "MARCH", insufficientManpower: true, unfundableTarget: { x: 5, y: 5, required: 900 } },
        { x: 6, y: 6, amount: 150, mode: "ADVANCE", focus: "TOWNS", insufficientManpower: true, unfundableTarget: { x: 7, y: 7, required: 300 } },
        // Review of the flag-orders PR: a quiet Hold the border flag is on watch, not stalled; a plain HOLD never is.
        { x: 8, y: 8, amount: 10, mode: "HOLD", focus: "BORDER", noTargetInRange: true },
        { x: 9, y: 9, amount: 10, mode: "HOLD", noTargetInRange: true },
        // Review of the flag-orders PR: a Clear nearby flag held back by its spending limit gains nothing from Grow Flag.
        { x: 10, y: 10, amount: 100, mode: "ADVANCE", spendCap: 100, insufficientManpower: true, unfundableTarget: { x: 11, y: 11, required: 140 } }
      ]
    });
    expect(needs.map((n) => n.title)).toEqual([
      "Flag (1, 1) stalled",
      "Flag (2, 2) needs higher capacity",
      "Flag (4, 4) stalled",
      "Flag (6, 6) over its spending limit",
      "Flag (10, 10) over its spending limit"
    ]);
    expect(needs.map((n) => n.sub)).toEqual([
      "No target in range",
      "Target needs 300 · Grow Flag",
      "Target needs 900, over manpower cap",
      "Target needs 300 · raise it in Orders",
      "Target needs 140 · raise it in Orders"
    ]);
  });

  it("caps the waiting list and shows the overflow count", () => {
    const queue = Array.from({ length: TRACKER_GROUP_CAP + 2 }, (_, i) => ({ label: "Settle", x: i, y: 0 }));
    const html = trackerHtml({ ...base, queue });
    expect(html.match(/hud-v2-slot-waiting/g)).toHaveLength(TRACKER_GROUP_CAP);
    expect(html).toContain("+2 waiting");
    expect(html).toContain('data-hud-v2-focus-x="0" data-hud-v2-focus-y="0"');
  });

  // Regression: the dev-slot row opened the Development side panel across the screen; the slots now unfold under the pips.
  it("unfolds what fills each slot and what waits, under the pips", () => {
    const building = [{ tileKey: "4,5", x: 4, y: 5, label: "Mine", remainingMs: 15_000, totalMs: 60_000 }];
    const open = trackerHtml({ ...base, buildSlots: { busy: 1, limit: 3 }, building, queue: [{ label: "Settle", x: 7, y: 8 }] });
    expect(open).toContain('aria-expanded="true"');
    expect(open).not.toContain("data-hud-v2-chip");
    expect(open.indexOf("hud-v2-slot-list")).toBeGreaterThan(open.indexOf("hud-v2-slots"));
    expect(open).toContain('data-hud-v2-focus-x="4" data-hud-v2-focus-y="5"');
    expect(open).toContain('style="width:75%"');
    expect(open).toContain("Next · Settle");
    // Builds live under Dev slots only, not again under In progress.
    expect(open).not.toContain("In progress");
    // Review: an unfolded list sat above Needs you and pushed it below the tracker's scroll fold.
    const withNeeds = trackerHtml({ ...base, afcReady: 1, building });
    expect(withNeeds.indexOf("Needs you")).toBeLessThan(withNeeds.indexOf("hud-v2-slots"));
    const folded = trackerHtml({ ...base, buildSlots: { busy: 1, limit: 3 }, building, slotsOpen: false });
    expect(folded).toContain('aria-expanded="false"');
    expect(folded).not.toContain("hud-v2-slot-list");
  });

  // 2026-11-14 playtest: Expand To marches queued hours earlier kept spending manpower with nothing on the HUD.
  it("lists queued expansions with a Cancel all, and says when one is waiting on manpower", () => {
    expect(trackerHtml(base)).not.toContain("Queued expansions");
    const html = trackerHtml({ ...base, waypoints: [{ x: 4, y: 9, status: "Claiming · spends manpower per tile", waiting: false }, { x: 7, y: 2, status: "Paused · needs manpower", waiting: true }] });
    expect(html).toContain("Queued expansions · 2");
    expect(html).toContain("data-hud-v2-cancel-waypoints");
    expect(html).toContain('data-hud-v2-focus-x="4" data-hud-v2-focus-y="9"');
    expect(html).toContain("spends manpower per tile");
    expect(html).toContain("Paused · needs manpower");
  });

  it("always shows development slots, calling out free ones", () => {
    const html = trackerHtml({ ...base, buildSlots: { busy: 2, limit: 3 } });
    expect(html.match(/hud-v2-slot-busy/g)).toHaveLength(2);
    expect(html).toContain("2/3 · 1 free");
    expect(trackerHtml({ ...base, buildSlots: { busy: 3, limit: 3 } })).toContain(">3/3<");
  });

  // Regression: a frontier expansion was listed as "Battle at".
  it("labels a frontier expansion as expanding, and only a battle opens the battle screen", () => {
    const expanding = trackerHtml({ ...base, capture: { x: 2, y: 3, resolvesAt: 60_000, battle: false } });
    expect(expanding).toContain("Expanding to (2, 3)");
    expect(expanding).not.toContain('data-hud-v2-open="battle"');
    const battle = trackerHtml({ ...base, capture: { x: 2, y: 3, resolvesAt: 60_000, battle: true } });
    expect(battle).toContain("Battle at (2, 3)");
    expect(battle).toContain('data-hud-v2-open="battle"');
  });
});

describe("rivals strip", () => {
  it("puts truces first (soonest first), then allies, then everyone else met", () => {
    const { shown, hidden } = rivalTokens({
      me: "me",
      metPlayerIds: new Set(["a", "b", "c", "d"]),
      allies: ["c"],
      activeTruces: [
        truce("b", 10 * 3_600_000),
        truce("a", 2 * 3_600_000)
      ],
      nameOf: (id) => `Empire ${id}`,
      colorOf: () => "#123456",
      nowMs: 0
    });
    expect(shown.map((t) => [t.id, t.stance])).toEqual([["a", "truce"], ["b", "truce"], ["c", "ally"], ["d", "met"]]);
    expect(shown[0]?.label).toBe("TRUCE 2h");
    expect(hidden).toBe(0);
  });

  it("shows minutes left on a truce in its last hour", () => {
    const { shown } = rivalTokens({
      me: "me",
      metPlayerIds: new Set(["h"]),
      allies: [],
      activeTruces: [truce("h", 37 * 60_000)],
      nameOf: () => "Hugo",
      colorOf: () => "#123456",
      nowMs: 0
    });
    expect(shown[0]?.label).toBe("TRUCE 37m");
  });

  // Regression: "TRUCE 1h 23m" wrapped mid-time in the 58px token.
  it("keeps a truce's hours and minutes together on one line", () => {
    const html = rivalsHtml({ me: "me", metPlayerIds: new Set(["h"]), allies: [], activeTruces: [truce("h", 83 * 60_000)], nameOf: () => "Hugo", colorOf: () => "#123456", nowMs: 0 });
    expect(html).toContain('<span class="hud-v2-rival-stance">TRUCE <span class="hud-v2-rival-time">1h 23m</span></span>');
    expect(html).toContain('aria-label="Hugo, truce 1h 23m"');
  });

  // Regression: meeting one empire showed "+1" instead of its name and colour.
  it("shows a single met empire by name, not as an overflow count", () => {
    const { shown, hidden } = rivalTokens({ me: "me", metPlayerIds: new Set(["me", "p2"]), allies: [], activeTruces: [], nameOf: () => "Vasker", colorOf: () => "#c33", nowMs: 0 });
    expect(shown).toEqual([{ id: "p2", name: "Vasker", initial: "V", color: "#c33", stance: "met", label: "NO PACT" }]);
    expect(hidden).toBe(0);
  });

  it("caps the strip", () => {
    const allies = Array.from({ length: RIVAL_STRIP_CAP + 3 }, (_, i) => `p${i}`);
    const { shown, hidden } = rivalTokens({ me: "me", metPlayerIds: new Set(allies), allies, activeTruces: [], nameOf: (id) => id, colorOf: () => undefined, nowMs: 0 });
    expect(shown).toHaveLength(RIVAL_STRIP_CAP);
    expect(hidden).toBe(3);
  });
});

describe("action bar", () => {
  const view = (over: Partial<TileMenuView>): TileMenuView => ({ title: "Sand (1, 1)", subtitle: "", tabs: ["actions"], overviewLines: [], actions: [], buildings: [], crystal: [], ...over });

  it("makes attack the main action with Raise flag next, and keeps Garrison off the main row", () => {
    const buttons = selectBarButtons(view({ actions: [act("settle_land", { label: "Garrison" }), act("launch_attack"), act("diplomacy"), act("muster_hold")] }));
    expect(buttons.map((b) => (b.kind === "action" ? b.action.id : b.kind === "panel" ? b.panel : b.kind))).toEqual(["launch_attack", "muster_hold", "diplomacy"]);
  });

  // The order asked for on your own tiles: Relay Beacon, Raise flag, Build, then Garrison (and Garrison many) below.
  it("orders your own tile Relay Beacon, Raise flag, Build, with Garrison in the minor row", () => {
    const v = view({
      actions: [act("settle_land", { label: "Garrison" }), act("settle_many", { label: "Garrison many…" }), act("muster_hold", { label: "Raise flag" })],
      buildings: [act("build_relay_beacon", { label: "Relay Beacon" }), act("build_fortification", { label: "Fort" })],
      tabs: ["actions", "buildings"]
    });
    const buttons = selectBarButtons(v);
    expect(buttons.map((b) => (b.kind === "action" ? b.action.id : b.kind === "panel" ? b.panel : b.kind))).toEqual(["build_relay_beacon", "muster_hold", "build"]);
    expect(moreActions(v, buttons).map((a) => a.id)).toEqual(["settle_land", "settle_many"]);
    const html = actionBarHtml(v);
    expect(html).toContain('class="hud-v2-minor-row"');
    expect(html).not.toContain("⋯");
  });

  // 2026-11-14 playtest: "Beyond your reach" was a dead badge; its explainer only existed in the legacy menu.
  // 2026-11-16 playtest: the badge opened all of Details, so "Inside X Reach" also showed unrelated hill modifiers.
  it("makes a status with an explainer open only that explainer, not Details", () => {
    const v = view({
      statusText: "Beyond your reach", statusTone: "warning", statusHelpText: "Your reach is the land within 3 tiles of your towns.",
      overviewLines: [{ html: "Modifiers", kind: "section" }, { html: "Hills: vision +1", kind: "effect" }]
    });
    const closed = actionBarHtml(v);
    expect(closed).toMatch(/<button[^>]*class="hud-v2-tile-status[^"]*"[^>]*data-hud-v2-panel="status"[^>]*>Beyond your reach ⓘ<\/button>/);
    expect(closed).toContain('data-hud-v2-panel="details" aria-expanded="false">Details ▾');
    const open = actionBarHtml(v, "status");
    expect(open).toContain("<strong>Beyond your reach:</strong> Your reach is the land within 3 tiles of your towns.");
    expect(open).not.toContain("Hills: vision +1");
    expect(open).not.toContain('aria-label="Tile details"');
    const details = actionBarHtml(v, "details");
    expect(details).toContain("Hills: vision +1");
    expect(details).not.toContain("<strong>Beyond your reach:</strong>");
    expect(actionBarHtml(view({ statusText: "Recently captured 2m", statusTone: "warning" }))).toContain('<span class="hud-v2-tile-status hud-v2-tile-status-warning">Recently captured 2m</span>');
  });

  it("makes garrison the main action only when the tile is worth it", () => {
    const plain = selectBarButtons(view({ actions: [act("settle_land", { label: "Garrison" })] }));
    expect(plain).toEqual([]);
    const worth = selectBarButtons(view({ actions: [act("settle_land", { label: "Garrison", recommended: true })] }));
    expect(worth[0]).toMatchObject({ primary: true, action: { id: "settle_land" } });
  });

  // Regression: a resource tile led with Relay Beacon; garrisoning the resource is what the player wants there.
  it("leads with Garrison over Relay Beacon on a resource, town or dock tile", () => {
    const v = view({
      actions: [act("settle_land", { label: "Garrison", recommended: true }), act("muster_hold", { label: "Raise flag" })],
      buildings: [act("build_relay_beacon", { label: "Relay Beacon" })],
      tabs: ["actions", "buildings"]
    });
    const buttons = selectBarButtons(v);
    expect(buttons[0]).toMatchObject({ primary: true, action: { id: "settle_land" } });
    expect(buttons.some((b) => b.kind === "panel" && b.panel === "build")).toBe(true);
  });

  // Regression: a Relay Beacon you couldn't build yet (no slot, short manpower) left the main row and only
  // sat in the Build list, so frontier land looked like it had no beacon at all.
  const frontierBeacon = (over: Partial<TileActionDef> = {}): TileActionDef =>
    act("build_relay_beacon", { label: "Build Relay Beacon", detail: "Builds a beacon • garrisons this tile first", disabled: true, disabledReason: "Need 50 manpower", cost: "50 m.p.", ...over });

  it("keeps a blocked Relay Beacon on your frontier as the main action, greyed with its reason", () => {
    const v = view({
      actions: [act("settle_land", { label: "Garrison", disabled: true, disabledReason: "Need 10 manpower" }), act("muster_hold", { label: "Raise flag" })],
      buildings: [frontierBeacon()],
      tabs: ["actions", "buildings"]
    });
    expect(selectBarButtons(v)[0]).toMatchObject({ primary: true, action: { id: "build_relay_beacon" } });
    const html = actionBarHtml(v);
    expect(html).toContain('<span class="hud-v2-act-cost" data-first-sight="manpower">Need 50 manpower</span>');
    expect(html).toContain('class="hud-v2-act hud-v2-act-primary hud-v2-act-disabled" data-hud-v2-action="build_relay_beacon" disabled');
  });

  it("keeps a blocked neutral-land beacon only when Expand To isn't there to lead", () => {
    const beacon = act("build_relay_beacon_frontier", { label: "Build Relay Beacon", disabled: true, disabledReason: "Need 80 manpower" });
    expect(selectBarButtons(view({ actions: [beacon] }))[0]).toMatchObject({ primary: true, action: { id: "build_relay_beacon_frontier" } });
    const expand = act("settle_land", { label: "Expand To", disabled: true, disabledReason: "Need 10 coin" });
    expect(selectBarButtons(view({ actions: [expand, beacon] }))[0]).toMatchObject({ primary: true, action: { label: "Expand To" } });
  });

  // Review: an interior settled tile also offers a beacon; a blocked one there must not become a dead main button.
  it("does not lead an interior tile with a blocked Relay Beacon", () => {
    const interior = act("build_relay_beacon", { label: "Build Relay Beacon", disabled: true, disabledReason: "Need a free FOOD slot" });
    const buttons = selectBarButtons(view({ actions: [act("muster_hold", { label: "Raise flag" })], buildings: [interior], tabs: ["actions", "buildings"] }));
    expect(buttons.some((b) => b.kind === "action" && b.primary)).toBe(false);
  });

  // Review: a Garrison you can do beats a blocked beacon you can't.
  it("leaves a doable Garrison in charge over a blocked beacon", () => {
    const buttons = selectBarButtons(view({ actions: [act("settle_land", { label: "Garrison" })], buildings: [frontierBeacon()], tabs: ["actions", "buildings"] }));
    expect(buttons.some((b) => b.kind === "action" && b.primary)).toBe(false);
  });

  it("keeps a blocked Garrison on a resource as the main action", () => {
    const buttons = selectBarButtons(view({ actions: [act("settle_land", { label: "Garrison", recommended: true, disabled: true, disabledReason: "Need 30 coin" })] }));
    expect(buttons[0]).toMatchObject({ primary: true, action: { id: "settle_land" } });
  });

  it("makes Expand To (settle_land on neutral land) the main action", () => {
    const buttons = selectBarButtons(view({ actions: [act("settle_land", { label: "Expand To" })] }));
    expect(buttons[0]).toMatchObject({ primary: true, action: { label: "Expand To" } });
  });

  it("makes Cancel Waypoint the main (gold) action on a waypoint's target tile", () => {
    const v = view({ actions: [act("cancel_waypoint", { label: "Cancel Waypoint" }), act("cancel_all_waypoints")] });
    expect(selectBarButtons(v)[0]).toMatchObject({ primary: true, action: { id: "cancel_waypoint" } });
    expect(actionBarHtml(v)).toContain('class="hud-v2-act hud-v2-act-primary" data-hud-v2-action="cancel_waypoint"');
  });

  it("keeps attack and march actions ahead of Cancel Waypoint, and Cancel ahead of fallback suggestions", () => {
    const cancel = act("cancel_waypoint", { label: "Cancel Waypoint" });
    for (const id of ["launch_attack", "march_attack_flag", "march_to_pick_origin"] as const) {
      expect(selectBarButtons(view({ actions: [cancel, act(id)] }))[0]).toMatchObject({ primary: true, action: { id } });
    }
    const beacon = act("build_relay_beacon_frontier", { label: "Relay Beacon" });
    expect(selectBarButtons(view({ actions: [cancel], buildings: [beacon], tabs: ["actions", "buildings"] }))[0]).toMatchObject({ primary: true, action: { id: "cancel_waypoint" } });
  });

  it("makes the new-flag march the gold Attack on a tile with no other way in, and still offers Build and Aether", () => {
    const buttons = selectBarButtons(view({ actions: [act("march_attack_new_flag")], buildings: [act("build_hydrogarden")], crystal: [act("aether_lance")], tabs: ["actions", "buildings", "crystal"] }));
    expect(buttons[0]).toMatchObject({ kind: "action", primary: true, action: { id: "march_attack_new_flag" } });
    expect(buttons.flatMap((b) => (b.kind === "panel" ? [b.panel] : []))).toEqual(["build", "aether"]);
  });

  it("shows what a waystation gives, straight away", () => {
    const lines = [
      { html: "Waystation", kind: "section" as const },
      { html: '<span class="tile-overview-effect-name">Status:</span><span class="tile-overview-effect-mod is-positive">Active</span>', kind: "effect" as const },
      { html: '<span class="tile-overview-effect-name">Granted:</span><span class="tile-overview-effect-mod is-positive">+2,000 Coin</span>', kind: "effect" as const }
    ];
    expect(waystationFacts({ overviewLines: lines })).toEqual([{ label: "Waystation", value: "Active" }, { label: "Granted", value: "+2,000 Coin" }]);
    expect(waystationFacts({ overviewLines: lines.slice(0, 2).map((l, i) => (i === 1 ? { ...l, html: l.html.replace("Active", "Dormant") } : l)) })).toEqual([{ label: "Waystation", value: "Dormant" }, { label: "When claimed", value: "One random bonus" }]);
  });
});

describe("manpower orb", () => {
  it("clamps the fill and counts down to the next batch only while below cap", () => {
    expect(orbFill(150, 100)).toBe(1);
    expect(orbFill(-5, 100)).toBe(0);
    expect(orbHtml({ manpower: 40, manpowerCap: 100, nextRefillAt: 30 * 60_000, nowMs: 0 })).toContain(">next batch 30m<");
    expect(orbHtml({ manpower: 100, manpowerCap: 100, nextRefillAt: 30 * 60_000, nowMs: 0 })).not.toContain(">next batch");
  });

  it("draws the meter in your empire colour, lifted when dark, and keeps gold for anything that is not a plain colour", () => {
    expect(orbHtml({ manpower: 40, manpowerCap: 100, nextRefillAt: undefined, nowMs: 0, color: "#3f7fd0" })).toContain('style="stroke: #3f7fd0"');
    expect(orbHtml({ manpower: 40, manpowerCap: 100, nextRefillAt: undefined, nowMs: 0, color: 'red" onload="x' })).not.toContain("style=");
    expect(orbHtml({ manpower: 40, manpowerCap: 100, nextRefillAt: undefined, nowMs: 0 })).not.toContain("style=");
    // Near-black would vanish into the dark track.
    expect(orbHtml({ manpower: 40, manpowerCap: 100, nextRefillAt: undefined, nowMs: 0, color: "#141414" })).toContain("#141414 50%, #fff");
    expect(orbHtml({ manpower: 40, manpowerCap: 100, nextRefillAt: undefined, nowMs: 0, color: "#ffff66" })).toContain('style="stroke: #ffff66"');
  });
});
