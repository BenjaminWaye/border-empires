// Remove <structure> from the tile menu and town screen. It used to send REMOVE_STRUCTURE on a single tap;
// a strategist playtester tore down their capital's palisade with "Remove Palisade (town)" by mistake
// (Run 6, 2026-12-07). It now asks first, like Abandon Territory (client-abandon-territory-confirm.ts).
import { showBreakPactSheet, type BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import { structureLabelForRemoval } from "../client-structure-time-labels/client-structure-time-labels.js";
import { buildTimeLabel } from "../client-relay-beacon-build-time/client-relay-beacon-build-time.js";
import type { Tile } from "../client-types.js";

type RemovalKind = "FORT" | "OBSERVATORY" | "SIEGE_BATTERY" | NonNullable<Tile["economicStructure"]>["type"];
export type RemovalTarget = { kind: RemovalKind; label: string; durationMs: number };

/**
 * The structure REMOVE_STRUCTURE on this tile acts on, picked as the server does
 * (runtime-structure-lifecycle-command-handlers.ts): the first one `me` owns of fort, Aether Tower (not a
 * Watchtower Engine's, which isn't built), Siege Battery, economic structure. Undefined when there is none.
 */
export const removalTarget = (tile: Tile, me: string): RemovalTarget | undefined => {
  // structureLabelForRemoval on a tile holding only the picked structure gives its label and duration.
  const pick = (kind: RemovalKind, part: Partial<Tile>): RemovalTarget | undefined => {
    const removal = structureLabelForRemoval({ x: tile.x, y: tile.y, terrain: tile.terrain, ...part } as Tile);
    return removal ? { kind, ...removal } : undefined;
  };
  if (tile.fort?.ownerId === me) return pick("FORT", { fort: tile.fort });
  if (tile.observatory?.ownerId === me && tile.naturalWonder?.type !== "WATCHTOWER_ENGINE") return pick("OBSERVATORY", { observatory: tile.observatory });
  if (tile.siegeBattery?.ownerId === me) return pick("SIEGE_BATTERY", { siegeBattery: tile.siegeBattery });
  if (tile.economicStructure?.ownerId === me) return pick(tile.economicStructure.type, { economicStructure: tile.economicStructure });
  return undefined;
};

/** What removing it costs, one short line each. Never hide a penalty: a stripped salvage field and a beacon's reach go too. */
export const removalConsequences = (tile: Tile, target: RemovalTarget): string[] => [
  `It stops working when removal starts and is gone ${buildTimeLabel(target.durationMs)} later; with your build slots full, it waits in the queue.`,
  ...(target.kind === "RECLAMATION_WORKS" && (tile.economicStructure?.salvageLoadsShipped ?? 0) > 0
    ? ["The salvage field is partly stripped, so removing it ruins the field for good."]
    : []),
  ...(target.kind === "RELAY_BEACON" ? ["Its reach goes with it."] : []),
  "Building it again costs the full price."
];

/**
 * Asks before sending REMOVE_STRUCTURE, then sends only if the tile still holds the same structure: the sheet can
 * stay open while the tile is captured or changes. Sends nothing when no sheet can be shown.
 */
export const confirmRemoveStructure = (input: {
  tile: Tile;
  me: string;
  currentTile: () => Tile | undefined;
  send: (target: RemovalTarget) => void;
  show?: (options: BreakPactSheetOptions) => boolean;
}): boolean => {
  const target = removalTarget(input.tile, input.me);
  if (!target) return false;
  return (input.show ?? showBreakPactSheet)({
    title: `Remove ${target.label}?`,
    subtitle: `At (${input.tile.x}, ${input.tile.y}).`,
    consequences: removalConsequences(input.tile, target),
    confirmLabel: "Remove",
    onConfirm: () => {
      const now = input.currentTile();
      const still = now ? removalTarget(now, input.me) : undefined;
      if (still && still.kind === target.kind) input.send(still);
    }
  });
};
