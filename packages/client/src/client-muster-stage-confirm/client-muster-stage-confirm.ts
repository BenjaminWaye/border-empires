// "Stage Muster" used to send SET_MUSTER the moment it was tapped. Its
// description lives in the button's tooltip, which a phone never shows, so a
// player tapping it to find out what it does found out by staging manpower
// (2026-11-12 playtest, pt-optimiser). The first time an account stages a
// flag it now gets a short confirm saying what happens and how to undo it;
// after that the button acts at once, so a player who knows mustering isn't
// slowed down. Remembered per account in localStorage only: a fresh browser
// shows the sheet once more, which costs one extra tap.
import { showBreakPactSheet, type BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import { EXPOSED_FLAG_NOTE } from "../client-regiments/client-regiments-flag-exposed.js";
import { raiseFlagLabel, flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { debugAuthIdentityKeyForEmail } from "../client-debug/client-debug.js";

const MUSTER_STAGE_EXPLAINED_STORAGE_KEY = "be-muster-stage-explained";

const scopedKey = (authEmail?: string | null): string => `${MUSTER_STAGE_EXPLAINED_STORAGE_KEY}:${debugAuthIdentityKeyForEmail(authEmail)}`;

export const isMusterStageExplained = (authEmail: string | null | undefined): boolean => {
  try {
    return window.localStorage.getItem(scopedKey(authEmail)) === "1";
  } catch {
    return false;
  }
};

const markMusterStageExplained = (authEmail: string | null | undefined): void => {
  try {
    window.localStorage.setItem(scopedKey(authEmail), "1");
  } catch {
    // Restricted storage: the sheet just shows again next time.
  }
};

/** What staging a flag does, one short line each. */
export const stageMusterConsequences = (flagCap: number): string[] => flagsFillFromRegimentsOnly() ? [
  "Holds the regiments you call or train for it. Takes nothing from your pool.",
  "Send All Home walks them back and takes the flag down.",
  "Tap the flag, then Attack… or Orders to fight with them."
] : [
  `Moves up to ${flagCap} manpower from your pool onto this tile over time.`,
  "Disband Flag returns it to your pool.",
  "Tap the flag, then Attack… or Orders to fight with it."
];

/**
 * Runs `proceed` straight away once the account has staged a flag before;
 * otherwise asks first. Also proceeds when no sheet can be shown (no DOM), so
 * the button never silently does nothing.
 */
export const confirmFirstMusterStage = (input: {
  authEmail: string | null | undefined;
  flagCap: number;
  x: number;
  y: number;
  /** An enemy stands beside the tile and no garrison does (client-regiments-flag-exposed.ts). */
  exposed?: boolean;
  proceed: () => void;
  show?: (options: BreakPactSheetOptions) => boolean;
}): void => {
  const { authEmail, proceed } = input;
  if (isMusterStageExplained(authEmail)) return proceed();
  const confirm = (): void => {
    markMusterStageExplained(authEmail);
    proceed();
  };
  const shown = (input.show ?? showBreakPactSheet)({
    title: `${raiseFlagLabel()}?`,
    subtitle: `Raises a muster flag on (${input.x}, ${input.y}).`,
    consequences: [...stageMusterConsequences(input.flagCap), ...(input.exposed ? [`${EXPOSED_FLAG_NOTE} A tile further back is safer.`] : [])],
    confirmLabel: raiseFlagLabel(),
    onConfirm: confirm,
    sheetId: "stage-muster"
  });
  if (!shown) proceed();
};
