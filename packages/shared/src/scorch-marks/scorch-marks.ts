// Scorch marks: the burnt ground a Sky Dock bombardment hit or a Sovereign
// Siege Engine strike leaves behind. A Worldbreaker Shot also leaves a
// "crater" mark on its target tile: the 3x3 hole it blasted, drawn centred
// there. Purely cosmetic and visible to every player. A burn lasts
// SCORCH_MARK_LIFETIME_MS; a crater lasts the rest of the season: it never
// expires, MAX_SCORCH_MARKS never evicts it and a later burn on its tile
// never replaces it (isPermanentScorchMark). The simulation announces new
// marks to everyone as a SCORCH_MARKS_MESSAGE_TYPE broadcast; the gateway
// keeps them so a player who connects later still sees them, and forgets
// them when a new season starts.

export const SCORCH_MARK_LIFETIME_MS = 24 * 60 * 60_000;
export const SCORCH_MARKS_MESSAGE_TYPE = "SCORCH_MARKS";
/** How many marks the gateway keeps and the client draws at once; the oldest go first. */
export const MAX_SCORCH_MARKS = 4000;

export type ScorchMarkSource = "bombard" | "siege_engine" | "crater";

/** Reads a stored or wire source; anything unknown is a plain bombard burn. */
export const parseScorchMarkSource = (raw: unknown): ScorchMarkSource =>
  raw === "siege_engine" || raw === "crater" ? raw : "bombard";

export type ScorchMark = {
  readonly x: number;
  readonly y: number;
  /** Epoch ms the ground was burnt. */
  readonly occurredAt: number;
  readonly source: ScorchMarkSource;
};

export type ScorchMarksMessage = {
  readonly type: typeof SCORCH_MARKS_MESSAGE_TYPE;
  /** Unique per announcement, so a replayed broadcast is stored once. */
  readonly burnId: string;
  readonly marks: readonly ScorchMark[];
};

const isFiniteInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);

/** Validates an untrusted scorch-mark entry (from the wire or a store row). */
export const parseScorchMark = (raw: unknown): ScorchMark | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const entry = raw as Record<string, unknown>;
  if (!isFiniteInt(entry.x) || !isFiniteInt(entry.y) || entry.x < 0 || entry.y < 0) return undefined;
  if (typeof entry.occurredAt !== "number" || !Number.isFinite(entry.occurredAt)) return undefined;
  const source = parseScorchMarkSource(entry.source);
  return { x: entry.x, y: entry.y, occurredAt: entry.occurredAt, source };
};

/** A Worldbreaker crater stays for the rest of the season; only a new season clears it. */
export const isPermanentScorchMark = (mark: { readonly source?: ScorchMarkSource }): boolean => mark.source === "crater";

/** True while a mark should still be shown at `nowMs`. */
export const isScorchMarkLive = (mark: Pick<ScorchMark, "occurredAt"> & { readonly source?: ScorchMarkSource }, nowMs: number): boolean =>
  isPermanentScorchMark(mark) || nowMs - mark.occurredAt < SCORCH_MARK_LIFETIME_MS;
