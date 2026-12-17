// The AI defence threat (ai/ai-defence-threat.ts): whether each AI House sees
// a stronger or attacking hostile, and the size and evictions of the
// recent-attack tracker behind "is attacking" (a bounded map; see
// docs/agents/state-and-persistence-discipline.md).
export const createAiDefenceMetrics = () => {
  const simAiDefenceThreatened = new Map<string, number>();
  let simAiRecentAttackTrackerSize = 0;
  let simAiRecentAttackTrackerEvictedTotal = 0;
  let simAiBorderScanTruncatedTotal = 0;
  return {
    snapshot: () => ({
      simAiDefenceThreatened: Object.fromEntries(simAiDefenceThreatened),
      simAiRecentAttackTrackerSize,
      simAiRecentAttackTrackerEvictedTotal,
      simAiBorderScanTruncatedTotal
    }),
    setSimAiDefenceThreatened(playerId: string, threatened: boolean): void {
      simAiDefenceThreatened.set(playerId, threatened ? 1 : 0);
    },
    setSimAiRecentAttackTracker(size: number, evictions: number, borderScanTruncated = 0): void {
      simAiRecentAttackTrackerSize = size;
      simAiRecentAttackTrackerEvictedTotal = evictions;
      simAiBorderScanTruncatedTotal = borderScanTruncated;
    }
  };
};
