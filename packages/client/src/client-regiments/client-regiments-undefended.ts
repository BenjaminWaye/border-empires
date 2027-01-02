// Land nobody stood on falls without a fight for a small fixed wear, yet it was reported as a "Victory" like a battle:
// pt-predator counted three won fights on a march with one, and couldn't tell where 30 strength went (six-player
// playtest 2026-12-31).
import { FRONTIER_ATTACK_MUSTER_COST } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";

/** A won attack on a rival's land that no garrison or regiment held. */
export const tookUndefendedLand = (msg: Record<string, unknown>, before: Tile | undefined): boolean =>
  flagsFillFromRegimentsOnly() && msg.attackType === "ATTACK" && msg.attackerWon === true && before?.ownershipState === "FRONTIER" && msg.manpowerDelta === -FRONTIER_ATTACK_MUSTER_COST;
