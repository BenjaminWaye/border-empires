// @vitest-environment happy-dom
// The battle screen hides the effort sheet, so its This tile / All N connected switch must show on the
// battle screen too, or the connected-region attack could not be reached from the HUD v2 bar.
import { afterEach, describe, expect, it } from "vitest";
import { battlePreviewHtml, type BattlePreviewInput } from "./client-hud-v2-battle.js";
import { sheetScopes } from "./client-hud-v2-battle-runtime.js";
import { hideEffortConfirmSheet, showEffortConfirmSheet } from "../client-effort-confirm-sheet/client-effort-confirm-sheet.js";

const side = { id: "me", name: "Me", color: undefined, role: "YOU", sub: "" };
const input = (extra: Partial<BattlePreviewInput>): BattlePreviewInput => ({
  title: "Plains", coords: { x: 7, y: 4 }, you: side, them: { ...side, id: "them", name: "Them" },
  breakdown: undefined, winPct: 52, efforts: [], commit: undefined, ...extra
});

afterEach(() => hideEffortConfirmSheet());

describe("battle preview attack scope", () => {
  it("reads the sheet's switch and shows it, the current choice checked", () => {
    showEffortConfirmSheet({
      title: "Attack (7, 4)", floor: 100, cap: 1000, mode: "presets", onConfirm: () => undefined,
      targetScope: { choices: [{ label: "This tile", detail: "(7, 4)" }, { label: "All 4 connected", detail: "4 tiles" }], selected: 0, onSelect: () => undefined }
    });
    const scopes = sheetScopes();
    expect(scopes).toEqual([
      { index: "0", label: "This tile", detail: "(7, 4)", active: true },
      { index: "1", label: "All 4 connected", detail: "4 tiles", active: false }
    ]);
    const html = battlePreviewHtml(input({ scopes }));
    expect(html).toMatch(/aria-checked="true"[^>]*data-v2-battle-scope="0"/);
    expect(html).toContain("All 4 connected");
  });

  it("shows no switch for a target without a region", () => {
    expect(battlePreviewHtml(input({}))).not.toContain("data-v2-battle-scope");
  });
});
