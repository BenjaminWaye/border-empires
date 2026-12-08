// What Set orders on the Orders sheet sends: one SET_MUSTER carrying the mode, the order's focus
// (NONE for plain Clear nearby, so a flag that was on Take towns drops it), the House for Inflict
// losses, and the spending limit (0 clears it). Orders that attack confirm ending supply trades first.
import type { MusterOrderChoiceMade } from "./client-muster-orders-sheet.js";
import type { OrderHouse } from "./client-muster-order-houses.js";

export type SendOrdersDeps = {
  sendGameMessage: (payload: unknown) => boolean;
  pushFeed: (message: string, type?: string, severity?: string) => void;
  /** Runs `proceed` once the player accepts ending supply trades the attack would end (or at once when none). */
  confirmAttack: (proceed: () => void) => void;
  onAttackOrderSent: () => void;
};

const FOCUS: Record<MusterOrderChoiceMade["order"], "BORDER" | "NONE" | "TOWNS" | "LOSSES"> = { stay: "NONE", hold: "BORDER", advance: "NONE", towns: "TOWNS", losses: "LOSSES" };

const feedLine = (choice: MusterOrderChoiceMade, x: number, y: number, houses: readonly OrderHouse[]): string => {
  const flag = `Flag (${x}, ${y})`;
  if (choice.order === "stay") return `${flag} stays put`;
  if (choice.order === "hold") return `${flag} now holds the border`;
  if (choice.order === "towns") return `${flag} is taking towns`;
  if (choice.order === "losses") return `${flag} is hitting ${houses.find((h) => h.id === choice.houseId)?.name ?? "that House"}`;
  return `${flag} is clearing nearby`;
};

export const sendMusterOrders = (choice: MusterOrderChoiceMade, x: number, y: number, houses: readonly OrderHouse[], deps: SendOrdersDeps): void => {
  const send = (): void => {
    deps.sendGameMessage({
      type: "SET_MUSTER",
      x,
      y,
      mode: choice.order === "hold" || choice.order === "stay" ? "HOLD" : "ADVANCE",
      focus: FOCUS[choice.order],
      ...(choice.order === "losses" && choice.houseId ? { focusOwnerId: choice.houseId } : {}),
      ...(choice.order === "stay" ? {} : { commitManpower: choice.commitManpower }),
      spendCap: choice.spendCap
    });
    deps.pushFeed(feedLine(choice, x, y, houses), "combat", "info");
  };
  if (choice.order === "stay") return send();
  deps.confirmAttack(() => {
    send();
    deps.onAttackOrderSent();
  });
};
