import type { VisibilityTransitionCallbacks } from "../visibility-coverage-cache.js";
import type { VisibilityCoverageCache } from "../visibility-coverage-raster.js";

/**
 * Reveal Empire's sight: while a House is revealed, its viewers see every tile
 * it owns, frontier included, and nothing beyond its border (not what that
 * House itself can see). One refcounted cell per owned tile, so it stacks with
 * the viewer's own vision and follows the border as tiles change hands.
 */
export class EmpireRevealCoverage {
  private readonly viewersByTarget = new Map<string, Set<string>>();

  constructor(
    private readonly cache: Pick<VisibilityCoverageCache, "addCells" | "removeCells">,
    private readonly ownedTileKeys: (playerId: string) => string[]
  ) {}

  /** Starts or stops one viewer's sight of one House. Repeating the current state does nothing. */
  set(viewerId: string, targetId: string, revealed: boolean, callbacks?: VisibilityTransitionCallbacks): void {
    const viewers = this.viewersByTarget.get(targetId);
    if ((viewers?.has(viewerId) ?? false) === revealed) return;
    const reason = this.reason(targetId);
    if (revealed) {
      if (viewers) viewers.add(viewerId);
      else this.viewersByTarget.set(targetId, new Set([viewerId]));
      this.cache.addCells(viewerId, this.ownedTileKeys(targetId), callbacks?.onEnter, reason);
      return;
    }
    viewers?.delete(viewerId);
    if (viewers?.size === 0) this.viewersByTarget.delete(targetId);
    this.cache.removeCells(viewerId, this.ownedTileKeys(targetId), callbacks?.onLeave, reason);
  }

  /** A tile changed hands: its old owner's viewers lose it, its new owner's viewers gain it. */
  tileOwnerChanged(previousOwnerId: string | undefined, nextOwnerId: string | undefined, tileKey: string, callbacks?: VisibilityTransitionCallbacks): void {
    if (this.viewersByTarget.size === 0 || previousOwnerId === nextOwnerId) return;
    for (const viewerId of (previousOwnerId && this.viewersByTarget.get(previousOwnerId)) || []) {
      this.cache.removeCells(viewerId, [tileKey], callbacks?.onLeave, this.reason(previousOwnerId!));
    }
    for (const viewerId of (nextOwnerId && this.viewersByTarget.get(nextOwnerId)) || []) {
      this.cache.addCells(viewerId, [tileKey], callbacks?.onEnter, this.reason(nextOwnerId!));
    }
  }

  private reason(targetId: string): string {
    return `reveal-empire:${targetId}`;
  }
}

/** Boot: gives back the sight of every reveal held when the snapshot was taken. Run once all tiles are owned and summarised. */
export const restoreEmpireReveals = (
  players: Iterable<{ id: string; revealedEmpireId?: string }>,
  coverage: { setEmpireReveal: (viewerId: string, targetId: string, revealed: boolean) => void }
): void => {
  for (const player of players) if (player.revealedEmpireId) coverage.setEmpireReveal(player.id, player.revealedEmpireId, true);
};
