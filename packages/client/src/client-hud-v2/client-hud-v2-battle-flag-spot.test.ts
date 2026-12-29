// @vitest-environment happy-dom
// Regression: Launch Attack from the HUD v2 bar wraps the effort sheet in the battle screen and hides the
// sheet itself (opacity 0), so the sheet's Flag distance switch -- where a new muster flag goes -- could
// never be seen or changed, and preset efforts showed no cost.
import { describe, expect, it } from "vitest";
import { battlePreviewHtml, sheetNotes, type BattlePreviewInput } from "./client-hud-v2-battle.js";
import { sheetFlagOrders, sheetFlagSpots } from "./client-hud-v2-battle-runtime.js";

const side = { id: "me", name: "Me", color: undefined, role: "YOU", sub: "" };
const input = (extra: Partial<BattlePreviewInput>): BattlePreviewInput => ({
  title: "Plains",
  coords: { x: 7, y: 4 },
  you: side,
  them: { ...side, id: "them", name: "Them" },
  breakdown: undefined,
  winPct: 52,
  efforts: [
    { key: "normal", label: "Normal", amount: 150, active: false },
    { key: "extra", label: "Extra", amount: 225, active: true }
  ],
  commit: undefined,
  ...extra
});

describe("battle preview flag distance", () => {
  it("shows the flag spots the sheet offers, with the selected one marked", () => {
    const html = battlePreviewHtml(input({
      flagSpots: [
        { index: "0", label: "Safe", detail: "3+ tiles", tone: "safe", hint: "(3, 4)", active: true },
        { index: "1", label: "Border", detail: "1 tile", tone: "border", hint: "(6, 4)", active: false }
      ]
    }));
    expect(html).toContain("Flag distance");
    expect(html).toContain('data-v2-battle-flag-spot="0"');
    expect(html).toMatch(/aria-checked="true"[^>]*data-tone="safe"/);
    expect(html).toContain('data-v2-battle-flag-spot="1"');
  });

  it("shows no flag section when an existing flag pays", () => {
    expect(battlePreviewHtml(input({}))).not.toContain("Flag distance");
  });

  it("shows the chosen preset's cost when the sheet has no slider", () => {
    expect(battlePreviewHtml(input({}))).toContain("Cost <b>225 MP</b>");
  });

  // Playtest Run 6: the battle screen hides the sheet, so its notes (cost, growth, launch tile) show here, one per line.
  it("shows the sheet's notes line by line in place of the bare cost", () => {
    const html = battlePreviewHtml(input({ notes: sheetNotes("Spends 225 MP win or lose\nIf beaten back, you lose (6, 4) · a fort there prevents it") }));
    expect(html).toContain('<span class="v2b-note">Spends 225 MP win or lose</span><span class="v2b-note">If beaten back, you lose (6, 4) · a fort there prevents it</span>');
    expect(html).not.toContain("Cost <b>");
  });

  it("reads the spots from the open effort sheet", () => {
    document.body.innerHTML = `<div class="effort-confirm-overlay"><button data-flag-spot="0" data-tone="safe" title="(3, 4) · 3+ tiles from the enemy" class="is-active"><span class="effort-seg-name"><i></i>Safe</span><small>3+ tiles</small></button><button data-flag-spot="1" data-tone="border" title="(6, 4)"><span class="effort-seg-name">Border</span><small>1 tile</small></button></div>`;
    expect(sheetFlagSpots()).toEqual([
      { index: "0", label: "Safe", detail: "3+ tiles", tone: "safe", hint: "(3, 4) · 3+ tiles from the enemy", active: true },
      { index: "1", label: "Border", detail: "1 tile", tone: "border", hint: "(6, 4)", active: false }
    ]);
  });
});

// Owner feedback 2026-12-08: a launch raising a flag offers its orders; the battle screen hides the sheet,
// so it must show (and forward) the "Then the flag" row too.
describe("battle preview flag orders", () => {
  it("shows the orders the sheet offers, with the picked one marked", () => {
    const html = battlePreviewHtml(input({
      flagOrders: [
        { index: "0", label: "Stay", hint: "Stages", active: false },
        { index: "3", label: "Take towns", hint: "Digs in", active: true }
      ]
    }));
    expect(html).toContain("Then the flag");
    // A phone has no tooltips: the picked order says what it does (fast playtest run 10, pt-grandparent).
    expect(html).toContain(`<p class="v2b-flag-hint">Digs in</p>`);
    expect(html).not.toContain(`<p class="v2b-flag-hint">Stages`);
    expect(html).toMatch(/aria-checked="true"[^>]*data-v2-battle-flag-order="3"/);
  });

  it("reads the orders from the open effort sheet", () => {
    document.body.innerHTML = `<div class="effort-confirm-overlay"><button data-flag-order="0" title="Stages"><span class="effort-seg-name">Stay</span></button><button data-flag-order="1" title="Retakes" class="is-active"><span class="effort-seg-name">Hold border</span></button></div>`;
    expect(sheetFlagOrders()).toEqual([
      { index: "0", label: "Stay", hint: "Stages", active: false },
      { index: "1", label: "Hold border", hint: "Retakes", active: true }
    ]);
  });
});
