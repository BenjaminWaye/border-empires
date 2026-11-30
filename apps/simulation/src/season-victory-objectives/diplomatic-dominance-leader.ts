// Who holds Diplomatic Dominance. Owner decision 2026-11-30: every bond is
// fealty, and the realm's **top liege** wins: the one House in the realm sworn
// to nobody in it. The realm is still every House joined by oaths
// (allianceBlocForPlayer), and must still hold the land target, each member's
// land weighted by its diplomatic weight (Chancery V doubles it). A sworn
// House larger than its liege does not win. A realm without exactly one top
// liege (two Houses sworn to nobody, a cycle of oaths, or a bond whose liege
// the simulation hasn't been told) has no leader.
import { allianceBlocForPlayer, type VictoryMetrics } from "./season-victory-objectives.js";

export type DiplomaticDominanceResult = { leaderPlayerId?: string; blocControlledTiles: number; leaderControlledTiles: number; blocMemberCount: number };

/** The one member sworn to nobody inside the realm, or undefined when there isn't exactly one. */
export const realmTopLiege = (members: ReadonlySet<string>, liegesById: ReadonlyMap<string, ReadonlySet<string>>): string | undefined => {
  const tops = [...members].filter((memberId) => ![...(liegesById.get(memberId) ?? [])].some((liegeId) => members.has(liegeId)));
  return tops.length === 1 ? tops[0] : undefined;
};

export const diplomaticDominanceLeader = (
  metricsByPlayerId: ReadonlyMap<string, VictoryMetrics>,
  playerAlliesById: ReadonlyMap<string, ReadonlySet<string>>,
  liegesById: ReadonlyMap<string, ReadonlySet<string>>,
  competitivePlayerIds: ReadonlySet<string>
): DiplomaticDominanceResult => {
  let best: DiplomaticDominanceResult & { leaderPlayerId?: string } = { blocControlledTiles: 0, leaderControlledTiles: 0, blocMemberCount: 0 };
  const seenBlocKeys = new Set<string>();
  for (const candidatePlayerId of competitivePlayerIds) {
    const bloc = allianceBlocForPlayer(candidatePlayerId, playerAlliesById, competitivePlayerIds);
    const blocKey = [...bloc].sort().join("|");
    if (seenBlocKeys.has(blocKey)) continue;
    seenBlocKeys.add(blocKey);
    const leaderPlayerId = realmTopLiege(bloc, liegesById);
    if (!leaderPlayerId) continue;
    const metricOf = (id: string) => metricsByPlayerId.get(id);
    const blocControlledTiles = [...bloc].reduce((sum, id) => sum + (metricOf(id)?.controlledTiles ?? 0) * (metricOf(id)?.diplomaticWeight ?? 1), 0);
    const leaderControlledTiles = metricOf(leaderPlayerId)?.controlledTiles ?? 0;
    const better =
      blocControlledTiles > best.blocControlledTiles ||
      (blocControlledTiles === best.blocControlledTiles &&
        (leaderControlledTiles > best.leaderControlledTiles ||
          (leaderControlledTiles === best.leaderControlledTiles && leaderPlayerId < (best.leaderPlayerId ?? "~"))));
    if (better) best = { leaderPlayerId, blocControlledTiles, leaderControlledTiles, blocMemberCount: bloc.size };
  }
  return best;
};
