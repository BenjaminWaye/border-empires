import { createRealtimeGatewayApp } from "./gateway-app/gateway-app.js";
import { assertHostedGalaxyCreditKey } from "./hosted-galaxy-credit/hosted-galaxy-credit-route.js";
import { assertHostedSectorTicketKey } from "./hosted-sector/hosted-sector-ticket.js";
import { parseRealtimeGatewayRuntimeEnv } from "./runtime-env/runtime-env.js";
import { startDailyActivityDigestPoll } from "./daily-activity-digest/daily-activity-digest-poll.js";
import { setRuntimeSqliteBusyTimeout } from "./sqlite-db.js";
import { warmGatewaySeedWorld } from "./seed-world-warmup/seed-world-warmup.js";

const runtimeEnv = parseRealtimeGatewayRuntimeEnv(process.env);
warmGatewaySeedWorld(runtimeEnv.simulationSeedProfile); // never on the first login (seed-world-warmup.ts)
await assertHostedSectorTicketKey(runtimeEnv.hostedSector);
await assertHostedGalaxyCreditKey(runtimeEnv.hostedGalaxyCreditPublicKey);
const gateway = await createRealtimeGatewayApp({
  host: runtimeEnv.host,
  port: runtimeEnv.port,
  simulationAddress: runtimeEnv.simulationAddress,
  ...(runtimeEnv.simulationWakeAddress ? { simulationWakeAddress: runtimeEnv.simulationWakeAddress } : {}),
  ...(runtimeEnv.sqlitePath ? { sqlitePath: runtimeEnv.sqlitePath } : {}),
  ...(runtimeEnv.snapshotDir ? { snapshotDir: runtimeEnv.snapshotDir } : {}),
  applySchema: runtimeEnv.applySchema,
  ...(runtimeEnv.defaultHumanPlayerId ? { defaultHumanPlayerId: runtimeEnv.defaultHumanPlayerId } : {}),
  simulationSeedProfile: runtimeEnv.simulationSeedProfile,
  allowNonAuthoritativeInitialState: runtimeEnv.allowNonAuthoritativeInitialState,
  ...(runtimeEnv.adminApiToken ? { adminApiToken: runtimeEnv.adminApiToken } : {}),
  ...(runtimeEnv.adminEmail ? { adminEmail: runtimeEnv.adminEmail } : {}),
  ...(runtimeEnv.aiPlayerCount ? { aiPlayerCount: runtimeEnv.aiPlayerCount } : {}),
  ...(runtimeEnv.hostedSector ? { hostedSector: runtimeEnv.hostedSector } : {}),
  ...(runtimeEnv.hostedGalaxyCreditPublicKey ? { hostedGalaxyCreditPublicKey: runtimeEnv.hostedGalaxyCreditPublicKey } : {}),
  emailAlerts: runtimeEnv.emailAlerts
});

setRuntimeSqliteBusyTimeout();
const started = await gateway.start();

startDailyActivityDigestPoll({
  // started.address echoes back the configured HOST, which may be 0.0.0.0 --
  // fetch()ing 0.0.0.0 as a destination from inside the same process isn't
  // reliable, so always dial loopback explicitly instead.
  getBaseUrl: () => `http://127.0.0.1:${started.port}`,
  ...(process.env.DAILY_ACTIVITY_DIGEST_SLACK_WEBHOOK ? { webhookUrl: process.env.DAILY_ACTIVITY_DIGEST_SLACK_WEBHOOK } : {}),
  log: gateway.app.log
});
