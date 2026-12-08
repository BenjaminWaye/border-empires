// The order a flag is following, as the Flag button, the Orders row and the HUD tracker name it
// (MusterState.mode + focus; packages/shared/src/muster-orders/muster-orders.ts).
type Mode = "HOLD" | "ADVANCE" | "MARCH";
type Focus = "BORDER" | "TOWNS" | "LOSSES";

export const musterOrderName = (mode: Mode, focus?: Focus): string =>
  mode === "MARCH" ? "March"
    : mode === "HOLD" ? (focus === "BORDER" ? "Hold border" : "Stay")
    : focus === "TOWNS" ? "Take towns" : focus === "LOSSES" ? "Inflict losses" : "Advance";
