// Whether the Edit Name, Colour & Crest dialog (client-hud-profile-edit-overlay.ts) is open, and the crest it
// should open on. Its own module so the scout drone's pill can read it without importing the dialog.
import type { CrestCosmeticId } from "@border-empires/shared";

let open = false;
let wantedCrest: CrestCosmeticId | undefined;

export const isProfileEditOpen = (): boolean => open;

/** `crest`: the one to have picked when the dialog opens (a crest just found); saving stays the player's press. */
export const setProfileEditOpen = (next: boolean, crest?: CrestCosmeticId): void => {
  open = next;
  wantedCrest = next ? crest : undefined;
};

/** The crest the dialog opens on, if one was asked for. */
export const profileEditWantedCrest = (): CrestCosmeticId | undefined => wantedCrest;
