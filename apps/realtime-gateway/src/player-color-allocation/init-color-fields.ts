import { normalizeHex, pickSuggestedPalette, suggestAlternative } from "./player-color-allocation.js";
import { colorPickRejection } from "./color-pick-rejection.js";
import { colorsInUseOf } from "./taken-color-set.js";

/**
 * The colour fields of INIT's player: six swatches the player may pick, and
 * the colours in use that SET_PROFILE checks against, so the client's inline
 * check (shared empireColorRejection) agrees with the submit check.
 *
 * A player still on the colour step with no stored colour is sent a
 * provisional tileColor (a hash of their id). SET_PROFILE checks that like any
 * pick, since nothing is stored to call it unchanged, so a provisional colour
 * too close to another House is swapped for the first free swatch here: new
 * players opened "Found your first standard" on a colour Enter the map then
 * refused (UI review 2026-11-30). A stored colour (`storedTileColor`) is left
 * alone: SET_PROFILE accepts it unchanged.
 */
export const applyInitColorFields = (player: Record<string, unknown>, taken: ReadonlySet<string>, storedTileColor?: string): void => {
  const suggested = pickSuggestedPalette(6, taken);
  player.suggestedColors = suggested;
  player.colorsInUse = colorsInUseOf(taken);
  const provisional = typeof player.tileColor === "string" ? normalizeHex(player.tileColor) : null;
  if (player.profileNeedsSetup !== true || storedTileColor || !provisional) return;
  if (colorPickRejection(provisional, taken)) player.tileColor = suggested[0] ?? suggestAlternative(provisional, taken);
};
