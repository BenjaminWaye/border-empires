import { FOUNDING_AFC_COMMAND_PREFIX } from "../ai-house-founding/ai-house-founding.js";
import type { OwnershipChangeSample } from "../runtime/runtime-ownership-change-sample.js";

// capturedTownAftermath (runtime-capture-aftermath.ts) razes SETTLEMENT-tier
// towns on capture as routine population absorption — the town structure
// disappears, but it isn't a defensive loss worth paging ops about. The
// runtime's townLost signal stays true for this case (the tile genuinely
// lost its town), so the Slack "Town Lost" alert filters it separately.
export const isSettlementTierTownLoss = (previousTownPopulationTier: OwnershipChangeSample["previousTownPopulationTier"]): boolean =>
  previousTownPopulationTier === "SETTLEMENT";

// Prod and staging post to the same Slack webhook, so a bare alert gives no
// way to tell which environment fired it. Lowercased like isManagedRuntimeEnv
// (runtime-env.ts) / isManagedRuntime (process-bootstrap.ts) for consistency.
export const resolveEnvironmentLabel = (env: NodeJS.ProcessEnv): string => {
  const nodeEnv = (env.NODE_ENV ?? "").toLowerCase();
  if (nodeEnv === "production") return "prod";
  if (nodeEnv === "staging") return "staging";
  return env.DEPLOY_APP_NAME ?? "unknown";
};

type SlackMessage = {
  text: string;
  blocks: Array<
    | { type: "header"; text: { type: "plain_text"; text: string } }
    | { type: "section"; fields: Array<{ type: "mrkdwn"; text: string }> }
  >;
};

export type TownLostAlert = {
  message: string;
  logFields: Record<string, unknown>;
  skippedSettlementTier: boolean;
  // undefined whenever skippedSettlementTier is true — the caller never
  // sends it, so there's no reason to build the Slack payload for it.
  slackBody: SlackMessage | undefined;
};

export const buildTownLostAlert = (
  sample: OwnershipChangeSample,
  environmentLabel: string,
  slackLabel: string
): TownLostAlert => {
  const skippedSettlementTier = isSettlementTierTownLoss(sample.previousTownPopulationTier);
  const message = `[ownership_audit] (${environmentLabel}) TOWN LOST on tile ${sample.tileKey} (${sample.x},${sample.y}) — previous owner ${sample.previousOwnerId}`;
  return {
    message,
    skippedSettlementTier,
    logFields: {
      tileKey: sample.tileKey,
      x: sample.x,
      y: sample.y,
      previousOwnerId: sample.previousOwnerId,
      nextOwnerId: sample.nextOwnerId,
      commandId: sample.commandId,
      hadTown: sample.hadTown,
      environment: environmentLabel,
      previousTownPopulationTier: sample.previousTownPopulationTier,
      alertSkippedSettlementTier: skippedSettlementTier
    },
    slackBody: skippedSettlementTier
      ? undefined
      : {
          // Environment already appears in the header and the Environment field
          // below, so it's deliberately omitted from this wrapper text.
          text: `<!channel> *${slackLabel}:* ${message}`,
          blocks: [
            { type: "header", text: { type: "plain_text", text: `🏚️ Town Lost [${environmentLabel}]` } },
            {
              type: "section",
              fields: [
                { type: "mrkdwn", text: `*Environment:* ${environmentLabel}` },
                { type: "mrkdwn", text: `*Tile:* ${sample.tileKey} (${sample.x},${sample.y})` },
                { type: "mrkdwn", text: `*Previous Owner:* ${sample.previousOwnerId}` },
                { type: "mrkdwn", text: `*Command:* \`${sample.commandId}\`` }
              ]
            }
          ]
        }
  };
};

export type OwnershipChangeHandlerDeps = {
  log: Pick<Console, "warn">;
  env: NodeJS.ProcessEnv;
  onSettlementTierAlertSkipped: () => void;
  postWebhook: (url: string, body: unknown) => void;
};

/**
 * Runtime `onOwnershipChange` handler: a lost town logs (and posts to the
 * ownership-change Slack webhook, except SETTLEMENT-tier losses); a SETTLED
 * tile going neutral without a town is logged as an ownership audit line. An
 * AI House's founding landing swaps its seeded settlement for its AFC: no loss.
 */
export const createOwnershipChangeHandler = (deps: OwnershipChangeHandlerDeps) => (sample: OwnershipChangeSample): void => {
  const lostTown = sample.townLost;
  if (lostTown && sample.previousOwnerId === sample.nextOwnerId && sample.commandId.startsWith(FOUNDING_AFC_COMMAND_PREFIX)) {
    deps.onSettlementTierAlertSkipped();
    return;
  }
  const lostSettled = sample.hadOwnershipState === "SETTLED" && !sample.nextOwnerId;
  if (!lostTown && !lostSettled) return;
  const environmentLabel = resolveEnvironmentLabel(deps.env);
  if (lostTown) {
    const webhookUrl = deps.env.SIMULATION_OWNERSHIP_CHANGE_SLACK_WEBHOOK ?? deps.env.GATEWAY_SLOW_LOGIN_ALERT_SLACK_WEBHOOK;
    const alert = buildTownLostAlert(sample, environmentLabel, deps.env.SIMULATION_OWNERSHIP_CHANGE_SLACK_LABEL ?? "border-empires");
    deps.log.warn(alert.logFields, alert.message);
    if (alert.skippedSettlementTier) deps.onSettlementTierAlertSkipped();
    else if (webhookUrl) deps.postWebhook(webhookUrl, alert.slackBody);
    return;
  }
  deps.log.warn(
    {
      tileKey: sample.tileKey,
      x: sample.x,
      y: sample.y,
      previousOwnerId: sample.previousOwnerId,
      nextOwnerId: sample.nextOwnerId,
      commandId: sample.commandId,
      hadTown: sample.hadTown,
      environment: environmentLabel
    },
    `[ownership_audit] (${environmentLabel}) SETTLED tile ${sample.tileKey} (${sample.x},${sample.y}) became neutral — previous owner ${sample.previousOwnerId}`
  );
};
