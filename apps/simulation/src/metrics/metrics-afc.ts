export interface AfcStateStats {
  aiRecoverySearches?: number; pendingDeliveries?: number; globalLosses?: number;
  wardEntries: number; wardEvictions: number; activeHijacks: number;
  callDownsLanded?: number; callDownsRejected?: number;
  aiCallDownsIssued?: number; aiCallDownScansWithoutSite?: number; aiCallDownSitesWentStale?: number; aiCallDownSearches?: number;
  /** AFC regains whose cap rise was kept out of the pool (afc-regain-manpower.ts). */
  regainManpowerHolds?: number;
}
export const createAfcStateMetrics = () => {
  let values: AfcStateStats = { wardEntries: 0, wardEvictions: 0, activeHijacks: 0 };
  return { set: (stats: AfcStateStats): void => { values = { ...stats }; }, snapshot: () => ({ simAfcState: { ...values } }) };
};
