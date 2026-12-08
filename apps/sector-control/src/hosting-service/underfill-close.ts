// Five players in three days (docs/hosting-subscriptions-plan.md §2): with
// subscriptions on, an open sector that has fewer than
// config.underfillMinMembers human members, its host included, once
// config.underfillCloseAfterMs has passed since it opened is closed. The
// reconciler (hosting-reconciler.ts) emails the members and deletes the server.
import type { HostingStore, SectorRecord } from "../hosting-store/hosting-store.js";
import type { HostingConfig } from "./hosting-config.js";

/**
 * The member count of a sector that must close now, or undefined while it may
 * stay. Members are accounts in the members table: AI Houses are never there.
 */
export const underfilledMemberCount = (
  store: Pick<HostingStore, "countMembers">,
  config: Pick<HostingConfig, "subscriptionsEnabled" | "underfillCloseAfterMs" | "underfillMinMembers">,
  sector: SectorRecord,
  now: number
): number | undefined => {
  if (!config.subscriptionsEnabled || sector.state !== "open" || sector.openedAt === undefined) return undefined;
  if (now - sector.openedAt < config.underfillCloseAfterMs) return undefined;
  const members = store.countMembers(sector.sectorId);
  return members < config.underfillMinMembers ? members : undefined;
};
