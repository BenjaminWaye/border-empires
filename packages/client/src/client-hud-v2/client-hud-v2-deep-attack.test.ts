import { describe, expect, it } from "vitest";
import type { TileActionDef, TileMenuView } from "../client-types.js";
import { actionBarHtml, selectBarButtons } from "./client-hud-v2-action-bar.js";

const deepTile = (actions: TileActionDef[]): TileMenuView => ({
  title: "Plains (9, 9)", subtitle: "Enemy land", tabs: ["actions"], overviewLines: [], buildings: [], crystal: [], actions
});

describe("HUD v2 bar on a deep enemy tile", () => {
  it("shows one gold Attack naming the nearest flag, and other flags in the minor row", () => {
    const html = actionBarHtml(deepTile([
      { id: "march_attack_flag", label: "March Attack from Flag (3, 4)", originKey: "3,4" },
      { id: "march_attack_flag_2", label: "March Attack from Flag (-2, 7)", originKey: "-2,7" },
      { id: "march_attack_new_flag", label: "March Attack from New Flag", originKey: "5,5" }
    ]));
    expect(html).toMatch(/hud-v2-act-primary" data-hud-v2-action="march_attack_flag" data-origin-key="3,4"[^>]*><span class="hud-v2-act-label"[^>]*>Attack<\/span><span class="hud-v2-act-cost"[^>]*>From flag \(3, 4\)</);
    expect(html).toContain(">Attack from flag (-2, 7)<");
    expect(html).toContain(">Attack from a new flag<");
    expect(html).not.toContain("March Attack from");
  });

  // Review of #3231: with the nearest flag's row disabled, the gold Attack raised a new flag past a working one.
  it("prefers another existing flag over a new one when the nearest can't go", () => {
    const view = deepTile([
      { id: "march_attack_flag", label: "March Attack from Flag (3, 4)", disabled: true, disabledReason: "Under siege" },
      { id: "march_attack_flag_2", label: "March Attack from Flag (6, 6)" },
      { id: "march_attack_new_flag", label: "March Attack from New Flag" }
    ]);
    expect(selectBarButtons(view)[0]).toMatchObject({ kind: "action", primary: true, action: { id: "march_attack_flag_2" } });
  });

  it("makes raising a new flag the gold Attack when no flag is near", () => {
    const view = deepTile([{ id: "march_attack_new_flag", label: "March Attack from New Flag", originKey: "5,5" }]);
    expect(selectBarButtons(view)[0]).toMatchObject({ kind: "action", primary: true, action: { id: "march_attack_new_flag" } });
    expect(actionBarHtml(view)).toContain("From a new flag");
  });

  // Six-player playtest 2026-12-30 (pt-warlord): the flag with four regiments was missing, and nothing said why.
  it("says when the player's own flags can't reach the target", () => {
    const view = deepTile([{ id: "march_attack_new_flag", label: "March Attack from New Flag", originKey: "5,5", cost: "yours can't reach" }]);
    expect(actionBarHtml(view)).toMatch(/From a new flag · yours can(&#39;|'|&#039;)t reach/);
  });

  it("leaves out Attack Connected Region when the Attack sheet offers it", () => {
    const html = actionBarHtml(deepTile([
      { id: "launch_attack", label: "Launch Attack" },
      { id: "attack_connected_region", label: "Attack Connected Region (3)", inAttackSheet: true }
    ]));
    expect(html).not.toContain("Attack Connected Region");
    const plain = actionBarHtml(deepTile([
      { id: "launch_attack", label: "Launch Attack" },
      { id: "attack_connected_region", label: "Attack Connected Region (3)" }
    ]));
    expect(plain).toContain("Attack Connected Region (3)");
  });
});
