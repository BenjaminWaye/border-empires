// Remove <structure> from the tile menu and town screen. It used to send REMOVE_STRUCTURE on a single tap;
// a strategist playtester tore down their capital's palisade with "Remove Palisade (town)" by mistake
// (Run 6, 2026-12-07). It now asks first, like Abandon Territory (client-abandon-territory-confirm.ts).
import { showBreakPactSheet, type BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import { structureLabelForRemoval } from "../client-structure-time-labels/client-structure-time-labels.js";
import { buildTimeLabel } from "../client-relay-beacon-build-time/client-relay-beacon-build-time.js";
import type { Tile } from "../client-types.js";

type RemovalKind = "FORT" | "OBSERVATORY" | "SIEGE_BATTERY" | NonNullable<Tile["economicStructure"]>["type"];

/** The structure a Remove on this tile acts on, or undefined when there is none. */
export const removalTarget = (tile: Tile): { kind: RemovalKind; label: string; durationMs: number } | undefined => {
  const removal = structureLabelForRemoval(tile);
  if (!removal) return undefined;
  const kind: RemovalKind | undefined = tile.fort ? "FORT" : tile.observatory ? "OBSERVATORY" : tile.siegeBattery ? "SIEGE_BATTERY" : tile.economicStructure?.type;
  return kind ? { kind, ...removal } : undefined;
};

/** Asks before sending REMOVE_STRUCTURE. Sends nothing when no sheet can be shown: a building must never come down unasked. */
export const confirmRemoveStructure = (input: {
  tile: Pick<Tile, "x" | "y">;
  label: string;
  durationMs: number;
  send: () => void;
  show?: (options: BreakPactSheetOptions) => boolean;
}): boolean =>
  (input.show ?? showBreakPactSheet)({
    title: `Remove ${input.label}?`,
    subtitle: `At (${input.tile.x}, ${input.tile.y}).`,
    consequences: [
      `Its effects stop now; it's gone in ${buildTimeLabel(input.durationMs)}.`,
      "Building it again costs the full price."
    ],
    confirmLabel: "Remove",
    onConfirm: input.send
  });
