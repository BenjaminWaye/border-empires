// Every treaty is fealty with one liege (owner, 2026-11-29). Alliances and
// pending offers stored before then may have no liege (no record, or
// liegePlayerId null). They are given one ONCE, from the lookup the gateway
// wires (sizes when the season leaderboard has them, so the larger House is
// liege), and the choice is persisted. After that the stored liege is read
// everywhere and never re-derived: an oath doesn't flip when sizes change
// (owner, 2026-11-29).
import { hasLiege, type AllianceFealty } from "@border-empires/shared";

import { orderedPair, pairKey } from "../social-store/social-store.js";
import type { SocialAllianceRequest, SocialFealtyLookup, SocialPlayerRecord, SocialStateSink } from "./social-state-types.js";

export const settleLegacyLieges = (
  sources: {
    playersById: ReadonlyMap<string, SocialPlayerRecord>;
    allianceFealtyByPair: Map<string, AllianceFealty>;
    allianceRequests: ReadonlyMap<string, SocialAllianceRequest>;
    sink: SocialStateSink | undefined;
  },
  lookup: SocialFealtyLookup
): { alliances: number; requests: number } => {
  let alliances = 0;
  for (const player of sources.playersById.values()) {
    for (const allyId of player.allies) {
      const [aId, bId] = orderedPair(player.id, allyId);
      const key = pairKey(aId, bId);
      if (hasLiege(sources.allianceFealtyByPair.get(key))) continue;
      const fealty = lookup(aId, bId);
      sources.allianceFealtyByPair.set(key, fealty);
      sources.sink?.setAllianceFealty?.(aId, bId, fealty);
      alliances += 1;
    }
  }
  let requests = 0;
  for (const request of sources.allianceRequests.values()) {
    if (hasLiege(request.fealty)) continue;
    request.fealty = lookup(request.fromPlayerId, request.toPlayerId);
    sources.sink?.saveAllianceRequest(request);
    requests += 1;
  }
  return { alliances, requests };
};
