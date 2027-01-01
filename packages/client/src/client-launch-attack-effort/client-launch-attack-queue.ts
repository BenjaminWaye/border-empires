// Sends a confirmed attack's targets off and says what came of it. Split out of client-launch-attack-effort.ts.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { followRegionAttack } from "../client-region-attack/client-region-attack.js";
import { regimentSizedAttackTarget } from "../client-regiments/client-regiments-attack-sheet.js";
import type { AttackLaunchDeps, AttackLaunchScope } from "./client-launch-attack-effort.js";

export const queueAndReport = (
  state: ClientState,
  enemyKeys: string[],
  request: { scope: AttackLaunchScope; selected: Tile | undefined },
  deps: AttackLaunchDeps,
  effort: number
): void => {
  // Battles first: open land would wear down the regiments they need.
  const isBattle = (key: string): boolean => { const tile = state.tiles.get(key); return tile !== undefined && regimentSizedAttackTarget(state.me, tile); };
  const out = deps.queueSpecificTargets([...enemyKeys.filter(isBattle), ...enemyKeys.filter((key) => !isBattle(key))]);
  if (out.queued > 0) {
    deps.processActionQueue();
    followRegionAttack(state, { targetKeys: enemyKeys, queuedKeys: out.queuedKeys, effort }, deps);
    const where = request.scope === "region" ? " across the connected region" : "";
    deps.pushFeed(`Queued ${out.queued} attacks${where}${out.skipped > 0 ? ` (${out.skipped} more once you reach them)` : ""}.`, "combat", "info");
    return;
  }
  const failureMessage =
    request.scope !== "bulk" && request.selected
      ? deps.attackQueueFailureReason(request.selected)
      : request.scope === "region"
        ? "Cannot attack this connected region right now."
        : "Cannot launch attack for one or more selected tiles.";
  deps.showCaptureAlert(request.scope === "region" ? "Connected region attack failed" : "Attack failed", failureMessage, "warn");
  deps.pushFeed(failureMessage, "combat", "error");
};
