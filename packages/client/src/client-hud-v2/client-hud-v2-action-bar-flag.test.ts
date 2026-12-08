import { describe, expect, it } from "vitest";
import type { TileActionDef, TileMenuView } from "../client-types.js";
import { actionBarHtml, moreActions, selectBarButtons } from "./client-hud-v2-action-bar.js";

const flagAct = (id: TileActionDef["id"], label: string, extra: Partial<TileActionDef> = {}): TileActionDef => ({ id, label, flagMenu: true, ...extra });
const flagTile = (over: Partial<TileMenuView> = {}): TileMenuView => ({
  title: "Plains (4, 4)", subtitle: "Your garrisoned land", tabs: ["actions", "commit", "reports"],
  overviewLines: [], buildings: [], crystal: [],
  actions: [
    flagAct("muster_march", "Attack…"),
    flagAct("muster_orders", "Orders", { cost: "Hold", detail: "Holding (620/900 staged)" }),
    flagAct("muster_clear", "Disband Flag", { cost: "Returns 620 MP" }),
    { id: "abandon_territory" as TileActionDef["id"], label: "Abandon Territory" }
  ],
  ...over
});

describe("action bar on your own muster flag", () => {
  it("gathers the flag's controls behind one gold Flag button showing its order", () => {
    const buttons = selectBarButtons(flagTile());
    expect(buttons[0]).toEqual({ kind: "panel", panel: "flag", label: "Flag", primary: true, note: "Hold" });
    expect(buttons.some((b) => b.kind === "action" && b.action.flagMenu)).toBe(false);
  });

  it("keeps the flag's controls out of the minor row, but not the tile's own actions", () => {
    const view = flagTile();
    const rest = moreActions(view, selectBarButtons(view)).map((a) => a.id);
    expect(rest).toEqual(["abandon_territory"]);
  });

  it("drops the Attack commitment and Combat reports links from the minor row", () => {
    const html = actionBarHtml(flagTile());
    expect(html).not.toContain("Attack commitment ▸");
    expect(html).not.toContain('hud-v2-minor-link" data-hud-v2-panel="reports"');
  });

  it("opens a menu with the flag's status, each control as a row, and its combat reports", () => {
    const html = actionBarHtml(flagTile(), "flag");
    expect(html).toContain('class="hud-v2-flag-status">Holding (620/900 staged)</div>');
    expect(html).toContain('data-hud-v2-action="muster_march"');
    expect(html).toContain('data-hud-v2-action="muster_orders"');
    expect(html).toMatch(/hud-v2-flag-row-danger[^>]*data-hud-v2-action="muster_clear"/);
    expect(html).toContain("Returns 620 MP");
    expect(html).toContain('data-hud-v2-panel="reports"');
    expect(html).toContain('aria-expanded="true"><span class="hud-v2-act-label">Flag ▾</span>');
  });

  it("lets an urgent main action keep gold, with Flag beside it", () => {
    const view = flagTile({ actions: [...flagTile().actions, { id: "launch_attack", label: "Launch Attack" }] });
    const buttons = selectBarButtons(view);
    expect(buttons[0]).toMatchObject({ kind: "action", primary: true, action: { id: "launch_attack" } });
    expect(buttons[1]).toMatchObject({ kind: "panel", panel: "flag", primary: false });
  });

  it("shows no Flag button on a tile without your flag", () => {
    const view = flagTile({ actions: [{ id: "muster_hold", label: "Stage Muster" }] });
    expect(selectBarButtons(view).some((b) => b.kind === "panel" && b.panel === "flag")).toBe(false);
    expect(selectBarButtons(view)).toContainEqual({ kind: "action", action: { id: "muster_hold", label: "Stage Muster" }, primary: false });
  });
});
