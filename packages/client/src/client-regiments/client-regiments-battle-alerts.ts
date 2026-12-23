// One alert per battle between regiments this House fought (shared regiments/regiment-battle.ts), from the
// REGIMENTS push's `battles`: who won, how many rounds, and what each side lost, with Show on map. The server keeps
// the last few battles and resends them on every push, so battles already announced are remembered by id in
// localStorage (bounded) and not repeated.
import type { RegimentBattleReport } from "@border-empires/shared";
import { pushFeedEntry, type FeedMutableState } from "../client-alerts/client-alerts.js";

const STORAGE_KEY = "be.regiments.battlesSeen";
const SEEN_KEPT = 30;

const readSeen = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

const writeSeen = (ids: string[]): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids.slice(-SEEN_KEPT)));
  } catch {
    // Storage blocked: an alert may repeat after a reload, which is harmless.
  }
};

const n = (value: number): string => String(Math.round(value));

/** The alert text for one battle, from this House's side. */
export const regimentBattleAlert = (battle: RegimentBattleReport): { title: string; text: string } => {
  const where = `(${battle.x}, ${battle.y})`;
  const theirs = battle.regiments > 0 ? `militia ${n(battle.militia)}, ${battle.regiments} regiment${battle.regiments === 1 ? "" : "s"}` : `militia ${n(battle.militia)}`;
  const rounds = `${battle.rounds} round${battle.rounds === 1 ? "" : "s"}`;
  if (battle.side === "ATTACKER") {
    return {
      title: battle.won ? `Battle won at ${where}` : `Battle lost at ${where}`,
      text: `${rounds}. You lost ${n(battle.attackerLoss)} of ${n(battle.attackerStart)}. They lost ${n(battle.defenderLoss)} of ${n(battle.defenderStart)} (${theirs}).`
    };
  }
  const destroyed = battle.regimentsLost > 0 ? ` ${battle.regimentsLost} regiment${battle.regimentsLost === 1 ? "" : "s"} destroyed.` : "";
  return {
    title: battle.won ? `Held ${where}` : `Lost ${where} in battle`,
    text: `${rounds}. You lost ${n(battle.defenderLoss)} of ${n(battle.defenderStart)} (${theirs}). They lost ${n(battle.attackerLoss)} of ${n(battle.attackerStart)}.${destroyed}`
  };
};

/** Pushes an alert for each battle not announced before; returns how many. */
export const announceRegimentBattles = (state: FeedMutableState, battles: readonly RegimentBattleReport[] | undefined): number => {
  if (!battles?.length) return 0;
  const seen = readSeen();
  const known = new Set(seen);
  let announced = 0;
  // Oldest first, so the newest ends on top of the feed.
  for (const battle of [...battles].reverse()) {
    const key = `${battle.id}:${battle.side}`;
    if (known.has(key)) continue;
    known.add(key);
    seen.push(key);
    const { title, text } = regimentBattleAlert(battle);
    pushFeedEntry(state, { title, text, type: "combat", severity: battle.won ? "success" : "warn", at: battle.at, focusX: battle.x, focusY: battle.y, actionLabel: "Show on map" });
    announced += 1;
  }
  if (announced > 0) writeSeen(seen);
  return announced;
};
