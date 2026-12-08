import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import type { Tile } from "../client-types.js";
import { confirmRemoveStructure, removalTarget } from "./client-remove-structure-confirm.js";

const palisadeTile = { x: 7, y: 9, terrain: "LAND", fort: { ownerId: "me", status: "active", variant: "PALISADE" } } as unknown as Tile;

// Playtest Run 6 (2026-12-07, pt-strategist): "Remove Palisade (town)" tore the capital's palisade down on one tap.
describe("Remove structure", () => {
  it("asks before removing, names the building, and sends only on confirm", () => {
    const send = vi.fn();
    let sheet: BreakPactSheetOptions | undefined;
    const target = removalTarget(palisadeTile)!;
    confirmRemoveStructure({ tile: palisadeTile, label: target.label, durationMs: target.durationMs, send, show: (options) => { sheet = options; return true; } });
    expect(send).not.toHaveBeenCalled();
    expect(sheet?.title).toBe("Remove Palisade?");
    expect(sheet?.confirmLabel).toBe("Remove");
    sheet?.onConfirm();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the confirm can't be shown", () => {
    const send = vi.fn();
    confirmRemoveStructure({ tile: palisadeTile, label: "Palisade", durationMs: 60_000, send, show: () => false });
    expect(send).not.toHaveBeenCalled();
  });

  it("reports the fort as the thing removed, and nothing on a bare tile", () => {
    expect(removalTarget(palisadeTile)?.kind).toBe("FORT");
    expect(removalTarget({ x: 1, y: 1, terrain: "LAND" } as Tile)).toBeUndefined();
  });

  it("is the path the tile menu and town screen take", () => {
    const source = readFileSync(fileURLToPath(new URL("../client-action-flow.ts", import.meta.url)), "utf8");
    const branch = source.slice(source.indexOf('if (actionId === "remove_structure") {'), source.indexOf("dispatchMusterTileAction(actionId, selected,"));
    expect(branch).toContain("confirmRemoveStructure(");
    expect(branch.indexOf("confirmRemoveStructure(")).toBeLessThan(branch.indexOf('type: "REMOVE_STRUCTURE"'));
  });
});
