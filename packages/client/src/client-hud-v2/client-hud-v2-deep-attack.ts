// A deep enemy tile (no border of yours touches it) is attacked by a march from a muster flag
// (client-march-attack-actions.ts): one row per nearby flag, plus one that raises a new flag. On the
// HUD v2 bar the nearest choice is one gold "Attack", its note naming the flag that pays; any other
// flags sit in the minor row as "Attack from …", so the bar reads the same as on a bordering tile.
import type { TileActionDef } from "../client-types.js";

const MARCH_ATTACK_IDS: ReadonlyArray<TileActionDef["id"]> = ["march_attack_flag", "march_attack_flag_2", "march_attack_flag_3", "march_attack_new_flag"];
const FLAG_LABEL = /^March Attack from Flag \((-?\d+), (-?\d+)\)$/;

/** "flag (3, 4)" or "a new flag" for a March Attack row; undefined for any other action. */
export const deepAttackSource = (a: Pick<TileActionDef, "id" | "label">): string | undefined => {
  if (!MARCH_ATTACK_IDS.includes(a.id)) return undefined;
  if (a.id === "march_attack_new_flag") return "a new flag";
  const match = FLAG_LABEL.exec(a.label);
  return match ? `flag (${match[1]}, ${match[2]})` : undefined;
};

/** The bar's main-button label and note for an action: "Attack" / "From flag (3, 4)" for a March Attack row. */
export const barButtonText = (a: TileActionDef): { label: string; note: string | undefined } => {
  const source = deepAttackSource(a);
  const note = a.disabled ? a.disabledReason ?? a.cost : a.cost;
  if (!source) return { label: a.label, note };
  return { label: "Attack", note: a.disabled ? note : `From ${source}${a.cost ? ` · ${a.cost}` : ""}` };
};

/** The minor-row label: "Attack from flag (3, 4)" for a March Attack row. */
export const minorButtonLabel = (a: TileActionDef): string => {
  const source = deepAttackSource(a);
  return source ? `Attack from ${source}` : a.label;
};
