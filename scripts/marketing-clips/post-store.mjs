// Local state for automatic posting: the secrets file (tokens; never in the
// repo) and each day's posting log, so a day is never posted twice and a
// failed platform is retried on the next run.
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const PLATFORMS = ["facebook", "instagram", "tiktok"];
export const DEFAULT_SECRETS = join(homedir(), ".be-clips-secrets.json");

const writeAtomic = (file, text, mode) => {
  const temp = `${file}.tmp-${process.pid}`;
  writeFileSync(temp, text, { mode });
  chmodSync(temp, mode);
  renameSync(temp, file);
};

export const readSecrets = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});

/** Writes the secrets file readable by the owner only. */
export const writeSecrets = (file, secrets) => writeAtomic(file, `${JSON.stringify(secrets, null, 2)}\n`, 0o600);

/** Platforms the secrets file has what it needs for; anything else is reported, not posted. */
export const configuredPlatforms = (secrets) => ({
  facebook: Boolean(secrets.meta?.pageId && secrets.meta?.pageToken),
  instagram: Boolean(secrets.meta?.igUserId && secrets.meta?.pageToken),
  tiktok: Boolean(secrets.tiktok?.clientKey && secrets.tiktok?.clientSecret && secrets.tiktok?.refreshToken)
});

export const logFile = (dayDir) => join(dayDir, "posted.json");

export const readPostLog = (dayDir) => (existsSync(logFile(dayDir)) ? JSON.parse(readFileSync(logFile(dayDir), "utf8")) : {});

export const writePostLog = (dayDir, log) => writeAtomic(logFile(dayDir), `${JSON.stringify(log, null, 2)}\n`, 0o644);

/** The requested platforms that have not succeeded yet for this day, in a fixed order. */
export const platformsToPost = (requested, log) => PLATFORMS.filter((platform) => requested.includes(platform) && !log[platform]?.id);

/** The UTC day before `nowMs`, matching the recorder's day folders (clip-plan.mjs dayKey). */
export const previousDay = (nowMs) => new Date(nowMs - 86_400_000).toISOString().slice(0, 10);
