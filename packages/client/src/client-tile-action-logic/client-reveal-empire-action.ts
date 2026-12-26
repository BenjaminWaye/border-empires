import type { TileActionDef } from "../client-types.js";
import { tileActionAvailability } from "./client-tile-action-availability.js";

/** The Reveal Empire row on a rival House's tile. One House at a time: picking another switches to it (server: empire-reveal-command.ts). */
export const revealEmpireAction = (revealingThis: boolean, hasCapability: boolean, revealingAny: boolean, truced = false): TileActionDef => ({
  id: "reveal_empire",
  label: revealingThis ? "Cancel Reveal Empire" : "Reveal Empire",
  ...tileActionAvailability(
    revealingThis || (hasCapability && !truced),
    revealingThis ? "" : hasCapability ? "Truce active with this empire" : "Requires Augury Office",
    revealingThis ? "Stop seeing this empire's land" : revealingAny ? "Free • see all its land instead of the empire you reveal now" : "Free • see all its land until you cancel"
  )
});
