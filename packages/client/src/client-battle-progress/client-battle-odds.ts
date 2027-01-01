// Text here is plain (player names unescaped); client-tile-menu-html.ts escapes
// it when rendering the card.
// Shared "chance of winning" pieces for the tile-menu battle card, used by both
// the manual-attack card (client-battle-progress.ts) and the muster-attack card
// (client-tracked-battle-progress.ts).
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { fallbackOwnerColor, resolveOwnerColor } from "../client-owner-colors/client-owner-colors.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileMenuProgressView } from "../client-types.js";

/** Looks up the win chance (0-1) for attacking `tile` from the cached attack
 * preview, if one is currently available. */
export type LiveWinChance = (tile: Tile) => number | undefined;

export type BattleOddsState = Pick<ClientState, "me" | "meName" | "playerColors" | "playerNames" | "leaderboard">;

export const battleOddsView = (
  state: BattleOddsState,
  defenderOwnerId: string,
  winChance: number
): NonNullable<TileMenuProgressView["battle"]> => ({
  attackerColor: resolveOwnerColor(state.me, state.playerColors, fallbackOwnerColor),
  defenderColor: resolveOwnerColor(defenderOwnerId, state.playerColors, fallbackOwnerColor),
  attackerShare: Math.max(0, Math.min(1, winChance)),
  attackerLabel: "You",
  defenderLabel: playerDisplayNameForOwnerFromState(state, defenderOwnerId) ?? "Defender"
});

/** The same locked odds seen from the defender's side: the bar still runs
 * attacker -> defender, but "You" is the defender. `attackerWinChance` is the
 * attacker's chance, as the server sent it. */
export const defenderBattleOddsView = (
  state: BattleOddsState,
  attackerId: string | undefined,
  attackerName: string,
  attackerWinChance: number
): NonNullable<TileMenuProgressView["battle"]> => ({
  attackerColor: resolveOwnerColor(attackerId ?? attackerName, state.playerColors, fallbackOwnerColor),
  defenderColor: resolveOwnerColor(state.me, state.playerColors, fallbackOwnerColor),
  attackerShare: Math.max(0, Math.min(1, attackerWinChance)),
  attackerLabel: attackerName,
  defenderLabel: "You"
});

export const battleOddsDetail = (battle: NonNullable<TileMenuProgressView["battle"]>): string =>
  `Chance of winning: ${Math.round(battle.attackerShare * 100)}% you, ${100 - Math.round(battle.attackerShare * 100)}% ${battle.defenderLabel}.`;

export const defenderBattleOddsDetail = (battle: NonNullable<TileMenuProgressView["battle"]>): string =>
  `Chance of holding this tile: ${100 - Math.round(battle.attackerShare * 100)}% you, ${Math.round(battle.attackerShare * 100)}% ${battle.attackerLabel}.`;

/** Odds for the tile's current defender from the live preview, when there is
 * both a defender and a cached preview. With regiments on the preview is one regiment's single roll, not the effort
 * that was sent, so it says nothing (six-player playtest 2026-12-30, Jay: 89% on the sheet, 70% in the fight). */
export const liveBattleOdds = (
  state: BattleOddsState,
  tile: Tile,
  liveWinChance: LiveWinChance | undefined
): NonNullable<TileMenuProgressView["battle"]> | undefined => {
  if (!tile.ownerId || flagsFillFromRegimentsOnly()) return undefined;
  const winChance = liveWinChance?.(tile);
  return typeof winChance === "number" ? battleOddsView(state, tile.ownerId, winChance) : undefined;
};
