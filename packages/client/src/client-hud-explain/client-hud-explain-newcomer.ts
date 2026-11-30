// Who gets explanations on first sight: a newcomer, only while their tutorial guide runs. Every player gets the
// guide at the start of every season, so the guide alone can't tell a veteran from a newcomer. The account-level
// "onboarding done" flag (the guide's foothold chapter or the old checklist, saved on the server) can: an account
// without it when the guide is running is a newcomer, and stays one on this device until the guide is finished
// or skipped, across reloads. Veterans, and anyone past their first guide, never see these unprompted; their
// taps still explain (client-hud-explain.ts).
import { debugAuthIdentityKeyForEmail } from "../client-debug/client-debug.js";
import { isOnboardingChecklistCompleted } from "../client-onboarding-checklist/client-onboarding-checklist-storage.js";
import { isGuideActive } from "../client-tutorial-guide/tutorial-guide-storage.js";

const STORAGE_KEY = "be.hudExplainNewcomer.v1";
/** One entry per account signed in on this page, while its guide runs. */
const decided = new Map<string, boolean>();
/** Accounts whose stored flag was already cleared this page (the guide is not running), so it isn't rewritten every frame. */
const cleared = new Set<string>();

const scopedKey = (identity: string): string => `${STORAGE_KEY}:${identity}`;

const readStored = (identity: string): boolean => {
  try {
    return globalThis.localStorage?.getItem(scopedKey(identity)) === "1";
  } catch {
    return false;
  }
};

const writeStored = (identity: string, newcomer: boolean): void => {
  try {
    if (newcomer) globalThis.localStorage?.setItem(scopedKey(identity), "1");
    else globalThis.localStorage?.removeItem(scopedKey(identity));
  } catch {
    // Kept in memory for this page.
  }
};

/**
 * True while explanations may show by themselves for this account. Call only after INIT, once the server's
 * onboarding flag has been reconciled into storage, or a veteran on a fresh device would count as new.
 */
export const firstSightExplainEligible = (authEmail: string | null | undefined): boolean => {
  const identity = debugAuthIdentityKeyForEmail(authEmail);
  if (!isGuideActive(authEmail)) {
    // Guide finished or skipped: the first sessions are over, and the next season's guide doesn't restart them.
    decided.delete(identity);
    if (!cleared.has(identity)) {
      cleared.add(identity);
      writeStored(identity, false);
    }
    return false;
  }
  cleared.delete(identity);
  let newcomer = decided.get(identity);
  if (newcomer === undefined) {
    newcomer = readStored(identity) || !isOnboardingChecklistCompleted(authEmail);
    if (newcomer) writeStored(identity, true);
    decided.set(identity, newcomer);
  }
  return newcomer;
};

/** Tests only: forgets every decision held in memory. */
export const resetFirstSightNewcomerForTests = (): void => {
  decided.clear();
  cleared.clear();
};
