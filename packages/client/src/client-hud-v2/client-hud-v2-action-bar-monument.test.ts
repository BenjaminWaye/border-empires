import { describe, expect, it } from "vitest";
import type { TileActionDef, TileMenuView } from "../client-types.js";
import { actionBarHtml, selectBarButtons } from "./client-hud-v2-action-bar.js";

const act = (id: TileActionDef["id"], extra: Partial<TileActionDef> = {}): TileActionDef => ({ id, label: id, ...extra });
const engineTile = (actions: TileActionDef[]): TileMenuView => ({
  title: "Hills (631, 291)", subtitle: "Your garrisoned land", tabs: ["actions"],
  overviewLines: [], actions, buildings: [], crystal: []
});
const strike = (extra: Partial<TileActionDef> = {}): TileActionDef => act("sovereign_siege_engine_strike", { label: "Worldbreaker Shot", ...extra });

// Playtest 2026-12-19: Worldbreaker Shot sat in the small text row beside Disable and Remove.
describe("action bar on your own monument", () => {
  it("makes the monument's ability the gold main action", () => {
    const view = engineTile([strike(), act("abandon_territory", { label: "Abandon Territory" })]);
    expect(selectBarButtons(view)[0]).toMatchObject({ kind: "action", primary: true, action: { id: "sovereign_siege_engine_strike" } });
    expect(actionBarHtml(view)).toContain('class="hud-v2-act hud-v2-act-primary" data-hud-v2-action="sovereign_siege_engine_strike"');
  });

  it("keeps it on the bar greyed with its reason when it can't fire", () => {
    const view = engineTile([strike({ disabled: true, disabledReason: "Needs an Ambaric Transformer within 30 tiles" })]);
    expect(selectBarButtons(view)[0]).toMatchObject({ kind: "action", primary: true, action: { id: "sovereign_siege_engine_strike" } });
    expect(actionBarHtml(view)).toContain("Needs an Ambaric Transformer within 30 tiles");
  });

  it("lets an attack keep gold over it", () => {
    const view = engineTile([strike(), act("launch_attack")]);
    expect(selectBarButtons(view)[0]).toMatchObject({ primary: true, action: { id: "launch_attack" } });
  });
});
