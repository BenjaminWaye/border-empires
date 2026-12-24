// The regiments standing on one of your flags, each with its health (owner 2026-12-23: "I want to see the health of
// each regiment on the flag"). The server keeps them on the flag (MusterState.regiments, shared
// regiments/flag-regiments.ts): an attack's losses come off the ones it sent, and Disband walks them home.
import { REGIMENT_SIZE, flagRegimentsTotal, type FlagRegiment } from "@border-empires/shared";

/** How many regiments the line names before "+N more". */
const SHOWN = 8;

const health = (regiment: FlagRegiment): string => {
  const size = Math.round(regiment.size);
  return size >= REGIMENT_SIZE ? `${REGIMENT_SIZE}` : `${size} (lost ${REGIMENT_SIZE - size})`;
};

/** "3 regiments here: 100 · 64 (lost 36) · 100"; "" when the flag has none. */
export const flagRegimentsLine = (regiments: readonly FlagRegiment[] | undefined): string => {
  if (!regiments?.length) return "";
  const named = regiments.slice(0, SHOWN).map(health).join(" · ");
  const more = regiments.length > SHOWN ? ` · +${regiments.length - SHOWN} more` : "";
  return `${regiments.length} regiment${regiments.length === 1 ? "" : "s"} here: ${named}${more}`;
};

/** Disband's row while the flag has regiments: they walk home, only the rest returns to the pool. */
export const flagRegimentsDisband = (regiments: readonly FlagRegiment[] | undefined, amount: number): { cost: string; detail: string } | undefined => {
  if (!regiments?.length) return undefined;
  const count = regiments.length;
  const loose = Math.max(0, Math.floor(amount - flagRegimentsTotal(regiments)));
  return {
    cost: `${count} regiment${count === 1 ? "" : "s"} go home`,
    detail: `Remove the flag. Its ${count} regiment${count === 1 ? " walks" : "s walk"} home at the strength ${count === 1 ? "it has" : "they have"} left${loose > 0 ? `, and ${loose} manpower returns to your pool` : ""}.`
  };
};
