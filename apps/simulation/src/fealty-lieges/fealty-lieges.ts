// Who swore fealty to whom, mirrored from the gateway (owner decision
// 2026-11-29: every alliance is fealty, one liege and one sworn House).
// SYNC_ALLIANCE carries the bond's liegePlayerId; the sworn House records its
// liege in `lieges`. The gateway fixes the liege when the bond forms and never
// moves it, so this only ever sets it, and drops it when the bond ends.
// Diplomatic Dominance goes to a realm's top liege (season-victory-objectives.ts).

type LiegeHolder = { id: string; lieges?: Set<string> };

/** Applies one SYNC_ALLIANCE to the pair's lieges. A liege who is neither House is ignored. */
export const applyAllianceLiege = (actor: LiegeHolder, target: LiegeHolder, allied: boolean, liegePlayerId: string | undefined): void => {
  const drop = (player: LiegeHolder, otherId: string): void => {
    player.lieges?.delete(otherId);
    if (player.lieges?.size === 0) delete player.lieges;
  };
  if (!allied || (liegePlayerId !== actor.id && liegePlayerId !== target.id)) {
    if (!allied) { drop(actor, target.id); drop(target, actor.id); }
    return;
  }
  const liege = liegePlayerId === actor.id ? actor : target;
  const sworn = liege === actor ? target : actor;
  drop(liege, sworn.id);
  (sworn.lieges ??= new Set()).add(liege.id);
};

/** The same for a recovered checkpoint's plain-array players (event-recovery-diplomacy.ts). */
export const applyRecoveredAllianceLiege = (
  actor: { id: string; lieges?: string[] },
  target: { id: string; lieges?: string[] },
  allied: boolean,
  liegePlayerId: string | undefined
): void => {
  const sets = [actor, target].map((player) => ({ id: player.id, ...(player.lieges?.length ? { lieges: new Set(player.lieges) } : {}) }));
  applyAllianceLiege(sets[0]!, sets[1]!, allied, liegePlayerId);
  for (const [index, player] of [actor, target].entries()) {
    const lieges = sets[index]!.lieges;
    if (lieges?.size) player.lieges = [...lieges].sort();
    else delete player.lieges;
  }
};
