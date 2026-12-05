import { parseHostedSectorConfig, type HostedSectorConfig } from "../hosted-sector/hosted-sector-ticket.js";
import { parseSimulationSeedProfile, type SimulationSeedProfile } from "../seed-fallback.js";

const DEFAULT_EMAIL_ALERTS_FROM = "Border Empires <alerts@borderempires.com>";
const DEFAULT_EMAIL_ALERTS_APP_URL = "https://staging.borderempires.com";

export type RealtimeGatewayRuntimeEnv = {
  host: string;
  port: number;
  simulationAddress: string;
  simulationWakeAddress?: string;
  sqlitePath?: string;
  snapshotDir?: string;
  applySchema: boolean;
  defaultHumanPlayerId?: string;
  simulationSeedProfile: SimulationSeedProfile;
  allowNonAuthoritativeInitialState: boolean;
  adminApiToken?: string;
  adminEmail?: string;
  aiPlayerCount?: number;
  hostedSector?: HostedSectorConfig;
  /** Base64 SPKI of the hosting service's ticket key; with it, open hosted sectors' crownings are credited to this galaxy. */
  hostedGalaxyCreditPublicKey?: string;
  // Files player bug reports/suggestions as GitHub issues when both
  // GATEWAY_GITHUB_ISSUES_TOKEN and GATEWAY_GITHUB_ISSUES_REPO are set.
  playerReportGithubIssues?: { token: string; repo: string };
  emailAlerts: {
    resendApiKey?: string;
    from?: string;
    replyTo?: string;
    appUrl?: string;
    dailyLimit?: number;
    bugReportEmailTo?: string;
    appLabel?: string;
  };
};

const parsePort = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value ?? String(fallback));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`invalid realtime gateway port: ${value ?? ""}`);
  }
  return parsed;
};

const isManagedRuntimeEnv = (env: NodeJS.ProcessEnv): boolean => {
  const nodeEnv = (env.NODE_ENV ?? "").toLowerCase();
  return nodeEnv === "production" || nodeEnv === "staging";
};

const parseBinaryFlag = (value: string | undefined): boolean | undefined => {
  if (value === "1") return true;
  if (value === "0") return false;
  return undefined;
};

const parseOptionalAiPlayerCount = (value: string | undefined): number | undefined => {
  if (!value) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return parsed;
};

// Seed profile alone, readable before the rest of the env is final: the
// merged entrypoint warms the seed world (seed-world-warmup.ts) before the sim
// worker has reported SIMULATION_ADDRESS, which the full parse requires.
export const gatewaySeedProfileFromEnv = (env: NodeJS.ProcessEnv): SimulationSeedProfile =>
  parseSimulationSeedProfile(env.SIMULATION_SEED_PROFILE ?? "default");

export const parseRealtimeGatewayRuntimeEnv = (
  env: NodeJS.ProcessEnv
): RealtimeGatewayRuntimeEnv => {
  const sqlitePath = env.GATEWAY_SQLITE_PATH ?? env.SQLITE_PATH;
  const snapshotDir = env.GATEWAY_SNAPSHOT_DIR;
  const simulationAddress = env.SIMULATION_ADDRESS ?? "127.0.0.1:50051";
  const simulationWakeAddress =
    env.GATEWAY_SIMULATION_WAKE_ADDRESS ??
    (simulationAddress.includes(".internal:") ? simulationAddress.replace(".internal:", ".flycast:") : undefined);
  const isManagedRuntime = isManagedRuntimeEnv(env);
  const allowNonAuthoritativeInitialState =
    parseBinaryFlag(env.GATEWAY_ALLOW_NON_AUTHORITATIVE_INITIAL_STATE) ??
    parseBinaryFlag(env.GATEWAY_ALLOW_SEED_FALLBACK) ??
    !isManagedRuntime;
  const emailAlertsFrom = env.GATEWAY_EMAIL_ALERTS_FROM ?? DEFAULT_EMAIL_ALERTS_FROM;
  const emailAlertsAppUrl = env.GATEWAY_EMAIL_ALERTS_APP_URL ?? env.PUBLIC_APP_URL ?? DEFAULT_EMAIL_ALERTS_APP_URL;
  // No baked-in default: an open-source checkout has admin-only gateway
  // features (fog toggle, bug-report destination fallback) off until a
  // deployer sets their own address via ADMIN_EMAIL.
  const adminEmail = (env.ADMIN_EMAIL ?? "").trim().toLowerCase() || undefined;
  const bugReportEmailTo = (env.GATEWAY_BUG_REPORT_EMAIL_TO ?? adminEmail ?? "").trim();
  const githubIssuesToken = (env.GATEWAY_GITHUB_ISSUES_TOKEN ?? "").trim();
  const githubIssuesRepo = (env.GATEWAY_GITHUB_ISSUES_REPO ?? "").trim();

  // GATEWAY_DEFAULT_HUMAN_PLAYER_ID collapses every distinct authenticated Firebase
  // uid without an explicit binding onto a single shared playerId. That is only ever
  // safe for local single-player dev, where there is one real user. In a managed
  // runtime (staging/production) with multiple real accounts, honoring a stray/leaked
  // secret here silently merges unrelated users' identities onto the same player.
  // Require a second, explicit opt-in flag before this can take effect in a managed
  // runtime, so a lone misconfigured secret can never reproduce that collision again.
  const allowDefaultHumanPlayerIdInManagedRuntime =
    parseBinaryFlag(env.GATEWAY_ALLOW_DEFAULT_HUMAN_PLAYER_ID_IN_MANAGED_RUNTIME) === true;
  if (isManagedRuntime && env.GATEWAY_DEFAULT_HUMAN_PLAYER_ID && !allowDefaultHumanPlayerIdInManagedRuntime) {
    console.warn(
      "[runtime-env] ignoring GATEWAY_DEFAULT_HUMAN_PLAYER_ID in managed runtime: set " +
        "GATEWAY_ALLOW_DEFAULT_HUMAN_PLAYER_ID_IN_MANAGED_RUNTIME=1 if this is intentional"
    );
  }

  if (isManagedRuntime && !sqlitePath) {
    throw new Error("realtime gateway requires GATEWAY_SQLITE_PATH/SQLITE_PATH in managed runtime");
  }
  if (isManagedRuntime && !env.SIMULATION_ADDRESS) {
    throw new Error("realtime gateway requires SIMULATION_ADDRESS in managed runtime");
  }
  if (isManagedRuntime && !env.SIMULATION_SEED_PROFILE && !env.SIMULATION_RULESET_ID) {
    throw new Error("realtime gateway requires SIMULATION_SEED_PROFILE or SIMULATION_RULESET_ID in managed runtime");
  }
  // DEFAULT_EMAIL_ALERTS_APP_URL points at staging. In a managed runtime an
  // unset GATEWAY_EMAIL_ALERTS_APP_URL/PUBLIC_APP_URL must never silently fall
  // through to that default -- that's exactly how production alert emails
  // ended up linking players to staging.borderempires.com.
  if (isManagedRuntime && !env.GATEWAY_EMAIL_ALERTS_APP_URL && !env.PUBLIC_APP_URL) {
    throw new Error(
      "realtime gateway requires GATEWAY_EMAIL_ALERTS_APP_URL or PUBLIC_APP_URL in managed runtime"
    );
  }

  const hostedSector = parseHostedSectorConfig(env);

  return {
    host: env.HOST ?? "127.0.0.1",
    port: parsePort(env.PORT, 3101),
    simulationAddress,
    ...(simulationWakeAddress ? { simulationWakeAddress } : {}),
    ...(sqlitePath ? { sqlitePath } : {}),
    ...(snapshotDir ? { snapshotDir } : {}),
    applySchema: env.GATEWAY_DB_APPLY_SCHEMA === "1",
    ...(env.GATEWAY_DEFAULT_HUMAN_PLAYER_ID && (!isManagedRuntime || allowDefaultHumanPlayerIdInManagedRuntime)
      ? { defaultHumanPlayerId: env.GATEWAY_DEFAULT_HUMAN_PLAYER_ID }
      : !isManagedRuntime
        ? { defaultHumanPlayerId: "player-1" }
        : {}),
    simulationSeedProfile: gatewaySeedProfileFromEnv(env),
    allowNonAuthoritativeInitialState,
    ...(env.ADMIN_API_TOKEN ? { adminApiToken: env.ADMIN_API_TOKEN } : {}),
    ...(adminEmail ? { adminEmail } : {}),
    ...(githubIssuesToken && githubIssuesRepo
      ? { playerReportGithubIssues: { token: githubIssuesToken, repo: githubIssuesRepo } }
      : {}),
    ...(() => {
      const count = parseOptionalAiPlayerCount(env.SIMULATION_AI_PLAYER_COUNT);
      return count !== undefined ? { aiPlayerCount: count } : {};
    })(),
    ...(hostedSector ? { hostedSector } : {}),
    // A hosted sector has no galaxy of its own: only the main gateway takes credits.
    ...(env.HOSTED_GALAXY_CREDIT_PUBLIC_KEY?.trim() && !hostedSector ? { hostedGalaxyCreditPublicKey: env.HOSTED_GALAXY_CREDIT_PUBLIC_KEY.trim() } : {}),
    emailAlerts: {
      ...(env.GATEWAY_EMAIL_ALERTS_RESEND_API_KEY ? { resendApiKey: env.GATEWAY_EMAIL_ALERTS_RESEND_API_KEY } : {}),
      ...(env.GATEWAY_EMAIL_UNSUBSCRIBE_SECRET ? { unsubscribeSecret: env.GATEWAY_EMAIL_UNSUBSCRIBE_SECRET } : {}),
      from: emailAlertsFrom,
      ...(env.GATEWAY_EMAIL_ALERTS_REPLY_TO ? { replyTo: env.GATEWAY_EMAIL_ALERTS_REPLY_TO } : {}),
      appUrl: emailAlertsAppUrl,
      ...(env.GATEWAY_EMAIL_ALERTS_DAILY_LIMIT ? { dailyLimit: Number(env.GATEWAY_EMAIL_ALERTS_DAILY_LIMIT) } : {}),
      // Falls back to the one ADMIN_EMAIL rather than a placeholder, so an
      // unset GATEWAY_BUG_REPORT_EMAIL_TO can never silently route reports
      // into a mailbox nobody owns.
      ...(bugReportEmailTo ? { bugReportEmailTo } : {}),
      appLabel: env.GATEWAY_SLOW_LOGIN_ALERT_LABEL ?? "border-empires-combined-staging"
    }
  };
};
