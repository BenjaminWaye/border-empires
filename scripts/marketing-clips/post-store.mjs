// Local state for automatic posting: the secrets file (tokens; never in the
// repo) and each day's posting log, so a day is never posted twice and a
// failed platform is retried on the next run.
import { chmodSync, closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const PLATFORMS = ["facebook", "instagram", "tiktok"];
export const DEFAULT_SECRETS = join(homedir(), ".be-clips-secrets.json");

const writeAtomic = (file, text, mode) => {
  const temp = `${file}.tmp-${process.pid}`;
  // A leftover temp file from a crash keeps its old mode; start fresh.
  rmSync(temp, { force: true });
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

/**
 * The requested platforms still to post for this day, in a fixed order. A
 * platform with an id is done; one marked `uncertain` (the final publish call
 * got no answer, so it may have gone out) is left for the owner to check
 * rather than risk a second post.
 */
export const platformsToPost = (requested, log) =>
  PLATFORMS.filter((platform) => requested.includes(platform) && !log[platform]?.id && !log[platform]?.uncertain);

const pidAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
};

/**
 * Takes the day's posting lock, so two runs (the --at loop and a manual
 * --day run) cannot both post the same day. A lock left by a dead process is
 * taken over. Returns a release function.
 */
export const lockDay = (dayDir, { pid = process.pid, alive = pidAlive } = {}) => {
  const lock = join(dayDir, "posting.lock");
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(lock, "wx");
      writeFileSync(fd, String(pid));
      closeSync(fd);
      return () => rmSync(lock, { force: true });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const owner = Number(readFileSync(lock, "utf8"));
      if (owner && alive(owner)) throw new Error(`${dayDir} is being posted by another run (pid ${owner})`);
      rmSync(lock, { force: true });
    }
  }
  throw new Error(`${dayDir}: could not take the posting lock`);
};

/** Days left on a TikTok sign-in, from the refresh token's expiry; undefined if unknown. */
export const tiktokDaysLeft = (tiktok, nowMs) =>
  tiktok?.refreshExpiresAt ? Math.floor((Date.parse(tiktok.refreshExpiresAt) - nowMs) / 86_400_000) : undefined;

/** The UTC day before `nowMs`, matching the recorder's day folders (clip-plan.mjs dayKey). */
export const previousDay = (nowMs) => new Date(nowMs - 86_400_000).toISOString().slice(0, 10);
