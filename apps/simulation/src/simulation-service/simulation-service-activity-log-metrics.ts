type ActivityLogGauge = { entryCount: number; capHits: number };

type ActivityLogMetricRuntime = {
  manpowerCapBootstrapRestampedTotal: () => number;
  activityLogGauges: () => {
    territory: ActivityLogGauge;
    combat: ActivityLogGauge;
    personalImpact: ActivityLogGauge;
    militaryBuild: ActivityLogGauge;
  };
};

type ActivityLogMetricSink = {
  setSimManpowerCapBootstrapRestampedTotal: (value: number) => void;
  setSimActivityLogStats: (stats: {
    territoryFlipEntries: number;
    combatManpowerEntries: number;
    personalImpactEntries: number;
    personalImpactCapHits: number;
    militaryBuildEntries: number;
    militaryBuildCapHits: number;
  }) => void;
};

export const sampleActivityLogMetrics = (runtime: ActivityLogMetricRuntime, metrics: ActivityLogMetricSink): void => {
  const gauges = runtime.activityLogGauges();
  metrics.setSimManpowerCapBootstrapRestampedTotal(runtime.manpowerCapBootstrapRestampedTotal());
  metrics.setSimActivityLogStats({
    territoryFlipEntries: gauges.territory.entryCount,
    combatManpowerEntries: gauges.combat.entryCount,
    personalImpactEntries: gauges.personalImpact.entryCount,
    personalImpactCapHits: gauges.personalImpact.capHits,
    militaryBuildEntries: gauges.militaryBuild.entryCount,
    militaryBuildCapHits: gauges.militaryBuild.capHits
  });
};
