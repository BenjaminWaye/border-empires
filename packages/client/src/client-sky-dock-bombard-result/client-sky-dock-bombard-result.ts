import type { ClientState } from "../client-state/client-state.js";

// The bomber's own SKY_DOCK_BOMBARD_RESULT: queues the impact effect for
// whichever map renderer is active and reports the hit tally in the feed.
// Moved out of client-network.ts, which is over the 500-line limit.

type PushFeed = (message: string, type?: "combat", severity?: "info" | "success" | "warn" | "error") => void;

export const applySkyDockBombardResult = (msg: Record<string, unknown>, state: Pick<ClientState, "bombardFxQueue">, pushFeed: PushFeed): void => {
  const targetableTiles = Number(msg.targetableTiles ?? 0);
  const hitTiles = Number(msg.hitTiles ?? 0);
  const missedTiles = Number(msg.missedTiles ?? 0);
  const x = Number(msg.x ?? -1);
  const y = Number(msg.y ?? -1);
  const rawTiles = Array.isArray(msg.tiles) ? (msg.tiles as Array<Record<string, unknown>>) : [];
  const tiles = rawTiles
    .map((t) => ({
      dx: Number(t.dx ?? 0),
      dy: Number(t.dy ?? 0),
      outcome: t.outcome === "hit" ? ("hit" as const) : ("miss" as const)
    }))
    .filter((t) => Number.isFinite(t.dx) && Number.isFinite(t.dy));
  if (x >= 0 && y >= 0 && tiles.length > 0) {
    state.bombardFxQueue.push({ x, y, queuedAt: Date.now(), tiles });
  }
  if (targetableTiles === 0) {
    pushFeed("Bombardment found no enemy tiles in range.", "combat", "warn");
  } else if (missedTiles === 0) {
    pushFeed(`Bombardment hit all ${hitTiles} target tile${hitTiles === 1 ? "" : "s"}.`, "combat", "success");
  } else {
    pushFeed(`Bombardment hit ${hitTiles}/${targetableTiles} tiles — ${missedTiles} missed (forts reduce hit chance).`, "combat", hitTiles > 0 ? "warn" : "error");
  }
};
