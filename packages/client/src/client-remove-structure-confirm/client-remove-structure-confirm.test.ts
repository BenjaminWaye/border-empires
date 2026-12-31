import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import type { Tile } from "../client-types.js";
import { confirmRemoveStructure, removalConsequences, removalTarget, type RemovalTarget } from "./client-remove-structure-confirm.js";

const tileWith = (part: Partial<Tile>): Tile => ({ x: 7, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...part }) as Tile;
const palisade = { ownerId: "me", status: "active", variant: "PALISADE" } as unknown as NonNullable<Tile["fort"]>;
const economic = (type: string, extra: object = {}) => ({ ownerId: "me", status: "active", type, ...extra }) as unknown as NonNullable<Tile["economicStructure"]>;

/** Opens the confirm and returns the sheet it showed plus what was sent once it is confirmed. */
const open = (tile: Tile, current: Tile | "gone" = tile) => {
  const sent: RemovalTarget[] = [];
  let sheet: BreakPactSheetOptions | undefined;
  const shown = confirmRemoveStructure({ tile, me: "me", currentTile: () => (current === "gone" ? undefined : current), send: (target) => sent.push(target), show: (options) => { sheet = options; return true; } });
  return { shown, sheet, sent };
};

// Playtest Run 6 (2026-12-07, pt-strategist): "Remove Palisade (town)" tore the capital's palisade down on one tap.
describe("Remove structure", () => {
  it("asks before removing, names the building, and sends only on confirm", () => {
    const { sheet, sent } = open(tileWith({ fort: palisade }));
    expect(sent).toEqual([]);
    expect(sheet?.title).toBe("Remove Palisade?");
    expect(sheet?.confirmLabel).toBe("Remove");
    sheet?.onConfirm();
    expect(sent.map((target) => target.kind)).toEqual(["FORT"]);
  });

  it("sends nothing when the confirm can't be shown", () => {
    const send = vi.fn();
    confirmRemoveStructure({ tile: tileWith({ fort: palisade }), me: "me", currentTile: () => undefined, send, show: () => false });
    expect(send).not.toHaveBeenCalled();
  });

  it("picks the structure the server removes: the first one you own, never a Watchtower Engine's tower", () => {
    const manufactory = economic("MANUFACTORY");
    expect(removalTarget(tileWith({ fort: { ...palisade, ownerId: "rival" }, economicStructure: manufactory }), "me")).toMatchObject({ kind: "MANUFACTORY", label: "Manufactory" });
    const wonderTower = tileWith({ observatory: { ownerId: "me", status: "active" } as unknown as NonNullable<Tile["observatory"]>, naturalWonder: { type: "WATCHTOWER_ENGINE" } as unknown as NonNullable<Tile["naturalWonder"]>, economicStructure: manufactory });
    expect(removalTarget(wonderTower, "me")?.kind).toBe("MANUFACTORY");
    expect(removalTarget(tileWith({}), "me")).toBeUndefined();
  });

  it("does not send when the tile changed while the sheet was open", () => {
    const { sheet, sent } = open(tileWith({ fort: palisade }), tileWith({ economicStructure: economic("MANUFACTORY") }));
    sheet?.onConfirm();
    expect(sent).toEqual([]);
    const gone = open(tileWith({ fort: palisade }), "gone");
    gone.sheet?.onConfirm();
    expect(gone.sent).toEqual([]);
  });

  it("says it waits for a free slot, and names a stripped salvage field and a beacon's reach", () => {
    const fort = tileWith({ fort: palisade });
    expect(removalConsequences(fort, removalTarget(fort, "me")!).join(" ")).toMatch(/waits in the queue/);
    const stripped = tileWith({ economicStructure: economic("RECLAMATION_WORKS", { salvageLoadsShipped: 2 }) });
    expect(removalConsequences(stripped, removalTarget(stripped, "me")!).join(" ")).toMatch(/ruins the salvage field/);
    const fresh = tileWith({ economicStructure: economic("RECLAMATION_WORKS") });
    expect(removalConsequences(fresh, removalTarget(fresh, "me")!).join(" ")).not.toMatch(/ruins/);
    const beacon = tileWith({ economicStructure: economic("RELAY_BEACON") });
    expect(removalConsequences(beacon, removalTarget(beacon, "me")!).join(" ")).toMatch(/reach goes with it/);
  });

  it("is the path the tile menu and town screen take", () => {
    const source = readFileSync(fileURLToPath(new URL("../client-action-flow.ts", import.meta.url)), "utf8");
    const branch = source.slice(source.indexOf('if (actionId === "remove_structure") {'), source.indexOf("dispatchMusterTileAction(actionId, selected,"));
    expect(branch.indexOf("confirmRemoveStructure(")).toBeGreaterThanOrEqual(0);
    expect(branch.indexOf("confirmRemoveStructure(")).toBeLessThan(branch.indexOf('type: "REMOVE_STRUCTURE"'));
  });
});
