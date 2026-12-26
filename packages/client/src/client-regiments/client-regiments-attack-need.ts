// The regiment Attack sheet's spend line for one target: what a battle needs and what the paying flag holds, once
// the preview says the target is a battle; else the plain "Sends 1 regiment at open land…" line.
import { findClosestOwnedMusterTile } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { regimentAttackNeedLine, regimentAttackSpendLine } from "./client-regiments-attack-sheet.js";
import { regimentBattleOddsFor } from "./client-regiments-battle-odds.js";

export const regimentSheetSpendLine = (
  state: Pick<ClientState, "tiles" | "me" | "musterTransitByCommand" | "dockPairs">,
  origin: Tile | undefined,
  target: Tile,
  ratio: number,
  keyFor: (x: number, y: number) => string
): string => {
  // The flag the sim would draw from: the closest of yours to the launch tile (resolveMusterSource).
  const flag = origin ? findClosestOwnedMusterTile(state, origin.x, origin.y, target.x, target.y)?.tile : undefined;
  return regimentAttackNeedLine(regimentBattleOddsFor(keyFor(target.x, target.y)), ratio, flag) ?? regimentAttackSpendLine(ratio);
};
