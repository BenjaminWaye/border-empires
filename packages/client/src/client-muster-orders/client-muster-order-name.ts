// The order a flag is following, by the name it was picked under ("Clear nearby" turned into "Advance" once it was
// given: six-player playtest 2026-12-29), as the Flag button, the Orders row and the HUD tracker name it
// (MusterState.mode + focus; packages/shared/src/muster-orders/muster-orders.ts).
import type { LaunchFlagOrdersEntry } from "../client-launch-attack-effort/client-launch-flag-orders.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";

type Mode = "HOLD" | "ADVANCE" | "MARCH";
type Focus = "BORDER" | "TOWNS" | "LOSSES";

export const musterOrderName = (mode: Mode, focus?: Focus | undefined): string =>
  mode === "MARCH" ? "March"
    : mode === "HOLD" ? (focus === "BORDER" ? "Hold border" : "Stay")
    : focus === "TOWNS" ? "Take towns" : focus === "LOSSES" ? "Inflict losses" : "Clear nearby";

type FlagWithOrder = { x: number; y: number; muster?: { mode: Mode; focus?: Focus | undefined } | undefined };
const LAUNCH_ORDER: Record<LaunchFlagOrdersEntry["order"], string> = { stay: "", hold: "Hold border", advance: "Clear nearby", towns: "Take towns", losses: "Inflict losses" };

type OrderNameState = {
  launchFlagOrders?: ReadonlyMap<string, Pick<LaunchFlagOrdersEntry, "order">> | undefined;
  pendingMusterAttacks?: ReadonlyArray<{ musterTileKey: string }> | undefined;
};

/**
 * The flag's order, with the one its launch gave it while that waits for the first attacks to go out: "Take towns" read
 * "Stay" for 17 seconds, and its player gave the order again by hand (six-player playtest 2027-01-07, pt-warlord).
 * An attack that waits for its regiments says so: the flag read "Stay", and it went off by itself three minutes later
 * (round 19, pt-predator).
 */
export const flagOrderName = (state: OrderNameState, flag: FlagWithOrder): string => {
  const now = flag.muster ? musterOrderName(flag.muster.mode, flag.muster.focus) : "";
  const next = LAUNCH_ORDER[state.launchFlagOrders?.get(`flag:${flag.x},${flag.y}`)?.order ?? "stay"];
  if (flag.muster?.mode !== "HOLD") return now;
  if (next && next !== now) return `${next} after this attack`;
  const waits = flagsFillFromRegimentsOnly() && state.pendingMusterAttacks?.some((attack) => attack.musterTileKey === `${flag.x},${flag.y}`);
  return waits ? "Attacks when regiments arrive" : now;
};
