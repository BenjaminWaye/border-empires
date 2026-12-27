import { readyAfcUpgradeCount } from "../client-afc-upgrade-ready/client-afc-upgrade-ready.js";
import { crestFor } from "../client-house-crest/client-house-crest.js";
import { houseThreadUnreadTotal } from "../client-house-threads/client-house-thread-state.js";
import { rankNoticeText } from "../client-rank-notice/client-rank-notice.js";
import type { ClientState } from "../client-state/client-state.js";
import { screen } from "./client-hud-v2-context.js";
import { chronicleBadgeCount } from "./client-hud-v2-chronicle-runtime.js";
import type { NavInput } from "./client-hud-v2-nav.js";
import { SCREEN_TARGETS } from "./client-hud-v2-targets.js";

/** What the crest and the navigation bubbles show now. */
export const navInputForState = (state: ClientState, color: string, nowMs: number): NavInput => ({
  name: state.playerNames.get(state.me) ?? "You",
  color,
  crest: crestFor(state, state.me),
  afcReady: readyAfcUpgradeCount(state),
  diplomacyRequests: state.incomingAllianceRequests.length + state.incomingTruceRequests.length + state.resourceTradeOffers.filter(row => row.toPlayerId === state.me).length + houseThreadUnreadTotal(state),
  chronicleUnread: chronicleBadgeCount(state),
  rankChange: rankNoticeText(state, nowMs),
  active: screen.id === "profile" && state.activePlayerProfileId === state.me ? "self" : screen.id ? SCREEN_TARGETS[screen.id] : undefined
});
