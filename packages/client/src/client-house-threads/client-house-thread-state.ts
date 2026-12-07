import {
  HOUSE_THREAD_MAX_ENTRIES,
  HouseThreadEntryPayloadSchema,
  HouseThreadPayloadSchema,
  HouseThreadRefusedPayloadSchema,
  HouseReportResultPayloadSchema,
  HouseThreadsSummaryPayloadSchema,
  isAiHouseId,
  type HouseActivity,
  type HouseThreadEntry
} from "@border-empires/shared";

// Per-House message threads on the client (house-threads.ts in shared): unread counts for the Diplomacy badge
// and cards, each House's coarse activity, and the threads opened this session. Fed by HOUSE_THREADS_SUMMARY,
// HOUSE_THREAD, HOUSE_THREAD_ENTRY and HOUSE_THREAD_REFUSED (client-map-push-messages.ts).

/** Threads kept in memory; the least recently opened go first (a thread is re-fetched when opened again). */
export const MAX_CACHED_HOUSE_THREADS = 12;

export type HouseThreadView = {
  entries: HouseThreadEntry[];
  canMessage: boolean;
  blockedReason?: string | undefined;
  /** The last send the gateway refused, and why; cleared by the next entry. */
  refusal?: string | undefined;
  /** The refused text, put back into the composer. */
  refusedText?: string | undefined;
  /** The viewer has blocked this House (the thread offers Unblock). */
  blockedByMe?: boolean | undefined;
  /** A report being made: the reason picker is open, for one message or (no entryId) the whole House. */
  reportFor?: { entryId?: number | undefined } | undefined;
  /** How the last report went. */
  notice?: string | undefined;
};

export const createInitialHouseThreadState = () => ({
  houseThreads: {
    /** When HOUSE_THREADS_SYNC was last sent (0: never). */
    syncedAt: 0,
    unread: new Map<string, number>(),
    activity: new Map<string, HouseActivity>(),
    threads: new Map<string, HouseThreadView>(),
    /** The text of the message waiting on the gateway, by House, restored if it is refused. */
    pendingText: new Map<string, string>(),
    /** A House whose thread got a new message while open: the screen tells the gateway it was read. */
    readOwed: undefined as string | undefined,
    /**
     * Houses a message went to or came from this session: they count as met (client-met-players.ts). First-15 r4,
     * pt-diplomat: messaging a House left it under "Not met yet".
     */
    messaged: new Set<string>()
  }
});

export type HouseThreadState = ReturnType<typeof createInitialHouseThreadState>["houseThreads"];
type State = { me: string; houseThreads: HouseThreadState };

/** Unread messages across every thread: added to the Diplomacy tab's badge. */
export const houseThreadUnreadTotal = (state: { houseThreads: HouseThreadState }): number => {
  let total = 0;
  for (const count of state.houseThreads.unread.values()) total += count;
  return total;
};

/** AI Houses always play, so they read as active today: the dot must not single them out. */
export const houseActivityOf = (state: { houseThreads: HouseThreadState }, playerId: string): HouseActivity | undefined =>
  isAiHouseId(playerId) ? "today" : state.houseThreads.activity.get(playerId);

/** True while this House's thread is open on screen (the Diplomacy deal's Messages tab). */
export const houseThreadOnScreen = (otherPlayerId: string): boolean => {
  if (typeof document === "undefined") return false;
  const host = document.querySelector<HTMLElement>(".v2d-thread-open #v2h-thread");
  return host?.dataset.mountedFor === otherPlayerId;
};

const remember = (threads: Map<string, HouseThreadView>, otherPlayerId: string, view: HouseThreadView): void => {
  threads.delete(otherPlayerId);
  threads.set(otherPlayerId, view);
  while (threads.size > MAX_CACHED_HOUSE_THREADS) threads.delete(threads.keys().next().value as string);
};

/** Applies a HOUSE_THREAD* payload; false for anything else. */
export const applyHouseThreadMessage = (state: State, msg: Record<string, unknown>): boolean => {
  const threads = state.houseThreads;
  if (msg.type === "HOUSE_THREADS_SUMMARY") {
    const parsed = HouseThreadsSummaryPayloadSchema.safeParse(msg);
    if (!parsed.success) return true;
    threads.unread = new Map(Object.entries(parsed.data.unread).filter(([id, n]) => n > 0 && !houseThreadOnScreen(id)));
    threads.activity = new Map(Object.entries(parsed.data.activity));
    return true;
  }
  if (msg.type === "HOUSE_THREAD") {
    const parsed = HouseThreadPayloadSchema.safeParse(msg);
    if (!parsed.success) return true;
    const { otherPlayerId, entries, canMessage, blockedReason, blockedByMe } = parsed.data;
    const notice = threads.threads.get(otherPlayerId)?.notice;
    remember(threads.threads, otherPlayerId, { entries, canMessage, blockedReason, blockedByMe, notice });
    if (entries.some((entry) => entry.kind === "message")) threads.messaged.add(otherPlayerId);
    threads.unread.delete(otherPlayerId);
    return true;
  }
  if (msg.type === "HOUSE_THREAD_ENTRY") {
    const parsed = HouseThreadEntryPayloadSchema.safeParse(msg);
    if (!parsed.success) return true;
    const { otherPlayerId, entry } = parsed.data;
    if (entry.kind === "message") threads.messaged.add(otherPlayerId);
    const view = threads.threads.get(otherPlayerId);
    if (view && !view.entries.some((existing) => existing.id === entry.id)) {
      view.entries = [...view.entries, entry].sort((a, b) => a.id - b.id).slice(-HOUSE_THREAD_MAX_ENTRIES);
    }
    if (entry.fromPlayerId === state.me) {
      threads.pendingText.delete(otherPlayerId);
      if (view) {
        view.refusal = undefined;
        view.refusedText = undefined;
      }
    }
    if (entry.kind === "message" && entry.fromPlayerId !== state.me) {
      if (houseThreadOnScreen(otherPlayerId)) threads.readOwed = otherPlayerId;
      else threads.unread.set(otherPlayerId, (threads.unread.get(otherPlayerId) ?? 0) + 1);
    }
    return true;
  }
  if (msg.type === "HOUSE_REPORT_RESULT") {
    const parsed = HouseReportResultPayloadSchema.safeParse(msg);
    if (!parsed.success) return true;
    const view = threads.threads.get(parsed.data.otherPlayerId);
    if (view) {
      view.reportFor = undefined;
      view.notice = parsed.data.message;
    }
    return true;
  }
  if (msg.type === "HOUSE_THREAD_REFUSED") {
    const parsed = HouseThreadRefusedPayloadSchema.safeParse(msg);
    if (!parsed.success) return true;
    const { otherPlayerId, message } = parsed.data;
    const view = threads.threads.get(otherPlayerId);
    if (view) {
      view.refusal = message;
      view.refusedText = threads.pendingText.get(otherPlayerId);
    }
    threads.pendingText.delete(otherPlayerId);
    return true;
  }
  return false;
};
