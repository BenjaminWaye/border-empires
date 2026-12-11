// Daily posting: builds the last closed story day's clip (07:00 to 07:00
// Stockholm, the Sector daily update's window; story-plan.mjs) and
// posts it as a Reel to the Facebook Page and Instagram, and to the TikTok
// inbox for the owner to post. Each success is written to the day's
// posted.json at once, so a rerun only retries what failed.
//
//   pnpm clips:daily --out ~/be-clips --at 07:30     # stays running, posts every day
//   pnpm clips:daily --out ~/be-clips --day 2026-12-06 --platforms facebook
//
// Tokens come from the secrets file written by auth.mjs (docs/marketing-clips.md).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { postFacebookReel, postInstagramReel } from "./meta-publish.mjs";
import { DEFAULT_SECRETS, PLATFORMS, configuredPlatforms, lockDay, platformsToPost, previousDay, readPostLog, readSecrets, tiktokDaysLeft, writePostLog, writeSecrets } from "./post-store.mjs";
import { refreshTikTok, sendToTikTokInbox } from "./tiktok-publish.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const RETRY_MS = 60 * 60 * 1000;
const MAX_RUNS_PER_DAY = 4;
/** How long after --at to wait for the recorder to close the day before building without its story. */
const STORY_WAIT_MS = 3 * 60 * 60 * 1000;

/** True when a clip must be (re)built: missing, or built before the day's update was saved (a preview, say). */
export const clipIsStale = (dayDir) => {
  const clip = join(dayDir, "clip.mp4");
  if (!existsSync(clip) || !existsSync(join(dayDir, "caption.txt"))) return true;
  const story = join(dayDir, "story.json");
  return existsSync(story) && statSync(story).mtimeMs > statSync(clip).mtimeMs;
};

const usage = () => console.log(`Usage: node scripts/marketing-clips/daily.mjs --out <dir> [options]
  --out <dir>             The recorder's --out folder (required)
  --day <YYYY-MM-DD>      Post this story day instead of the last closed one, then exit
  --at <HH:MM>            Keep running and post each story day's clip at this local time (after 07:00 Stockholm)
  --platforms <list>      Comma-separated subset of ${PLATFORMS.join(",")} (default: all configured)
  --secrets <file>        Token file from clips:auth (default ${DEFAULT_SECRETS})
  --play-url <url>        Passed to clips:build
  --dry-run               Build and print what would be posted; post nothing`);

export const parseArgs = (argv) => {
  const options = { secrets: DEFAULT_SECRETS, dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value`);
    index += 1;
    if (arg === "--out") options.out = resolve(value);
    else if (arg === "--day") options.day = value;
    else if (arg === "--at") options.at = value;
    else if (arg === "--platforms") options.platforms = value.split(",").map((name) => name.trim()).filter(Boolean);
    else if (arg === "--secrets") options.secrets = resolve(value);
    else if (arg === "--play-url") options.playUrl = value;
    else throw new Error(`unknown option ${arg}`);
  }
  if (!options.out) throw new Error("--out is required");
  if (options.day && !/^\d{4}-\d{2}-\d{2}$/.test(options.day)) throw new Error("--day must be YYYY-MM-DD");
  if (options.at && !/^([01]\d|2[0-3]):[0-5]\d$/.test(options.at)) throw new Error("--at must be HH:MM (24-hour)");
  if (options.day && options.at) throw new Error("use --day or --at, not both");
  const unknown = (options.platforms ?? []).filter((name) => !PLATFORMS.includes(name));
  if (unknown.length > 0) throw new Error(`unknown platform ${unknown.join(", ")}; use ${PLATFORMS.join(", ")}`);
  return options;
};

/** The local time today at HH:MM, in ms. */
export const todayAt = (nowMs, hhmm) => {
  const [hours, minutes] = hhmm.split(":").map(Number);
  const at = new Date(nowMs);
  at.setHours(hours, minutes, 0, 0);
  return at.getTime();
};

const buildClip = (dayDir, playUrl) => {
  const args = [join(here, "build-clip.mjs"), "--day", dayDir, ...(playUrl ? ["--play-url", playUrl] : [])];
  execFileSync(process.execPath, args, { stdio: "inherit" });
};

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Posts one day; returns the platforms that failed. */
export const postDay = async ({ out, day, platforms, secretsFile, playUrl, dryRun }, { fetch: fetchFn = fetch, log = console.log, build = buildClip } = {}) => {
  const dayDir = join(out, day);
  if (!existsSync(dayDir)) throw new Error(`${dayDir} does not exist: was the recorder running that day?`);
  const secrets = readSecrets(secretsFile);
  const configured = configuredPlatforms(secrets);
  const requested = platforms ?? PLATFORMS.filter((name) => configured[name]);
  if (requested.length === 0) throw new Error(`no platform is set up in ${secretsFile}; run pnpm clips:auth (docs/marketing-clips.md)`);
  const missing = requested.filter((name) => !configured[name]);
  if (missing.length > 0) throw new Error(`${missing.join(", ")} not set up in ${secretsFile}; run pnpm clips:auth (docs/marketing-clips.md)`);

  const release = lockDay(dayDir);
  try {
    return await postLocked({ dayDir, day, requested, secrets, secretsFile, playUrl, dryRun }, { fetchFn, log, build });
  } finally {
    release();
  }
};

const postLocked = async ({ dayDir, day, requested, secrets, secretsFile, playUrl, dryRun }, { fetchFn, log, build }) => {
  const postLog = readPostLog(dayDir);
  for (const platform of requested) {
    if (postLog[platform]?.uncertain) log(`${day}: ${platform} may already be posted (${postLog[platform].error}); check it, then delete its entry in posted.json to retry`);
  }
  const todo = platformsToPost(requested, postLog);
  if (todo.length === 0) {
    log(`${day}: nothing left to post`);
    return [];
  }
  const clip = join(dayDir, "clip.mp4");
  const captionFile = join(dayDir, "caption.txt");
  // build-clip writes caption.txt first and clip.mp4 last, atomically.
  if (clipIsStale(dayDir)) build(dayDir, playUrl);
  const bytes = readFileSync(clip);
  const caption = readFileSync(captionFile, "utf8").trim();
  if (dryRun) {
    log(`${day}: would post ${clip} (${(bytes.byteLength / 1e6).toFixed(1)} MB) to ${todo.join(", ")}\n${caption}`);
    return [];
  }

  const posters = {
    facebook: () => postFacebookReel({ fetch: fetchFn, sleep, pageId: secrets.meta.pageId, pageToken: secrets.meta.pageToken, bytes, description: caption }),
    instagram: () => postInstagramReel({ fetch: fetchFn, sleep, igUserId: secrets.meta.igUserId, token: secrets.meta.pageToken, bytes, caption }),
    tiktok: async () => {
      const tokens = await refreshTikTok(fetchFn, secrets.tiktok);
      // TikTok replaces the refresh token on every refresh; store it at once.
      // Re-read the file first so a clips:auth run since this run started is kept.
      const latest = readSecrets(secretsFile);
      const refreshExpiresAt = tokens.refresh_expires_in ? new Date(Date.now() + tokens.refresh_expires_in * 1000).toISOString() : latest.tiktok?.refreshExpiresAt;
      latest.tiktok = { ...secrets.tiktok, ...latest.tiktok, refreshToken: tokens.refresh_token, refreshedAt: new Date().toISOString(), ...(refreshExpiresAt ? { refreshExpiresAt } : {}) };
      writeSecrets(secretsFile, latest);
      const daysLeft = tiktokDaysLeft(latest.tiktok, Date.now());
      if (daysLeft !== undefined && daysLeft < 30) log(`TikTok sign-in expires in ${daysLeft} days: run pnpm clips:auth tiktok`);
      const result = await sendToTikTokInbox({ fetch: fetchFn, sleep, accessToken: tokens.access_token, bytes });
      log(`TikTok: open the TikTok app, tap the upload notification and post it. Caption to paste:\n${caption}`);
      return result;
    }
  };

  const failed = [];
  for (const platform of todo) {
    try {
      const result = await posters[platform]();
      postLog[platform] = { id: result.id, at: new Date().toISOString(), ...(result.pending ? { pending: true } : {}) };
      writePostLog(dayDir, postLog);
      log(`${day}: ${platform} ${result.pending ? "sent, still processing" : "done"} (${result.id})`);
    } catch (error) {
      postLog[platform] = { error: error.message, at: new Date().toISOString(), ...(error.maybePosted ? { uncertain: true } : {}) };
      writePostLog(dayDir, postLog);
      if (error.maybePosted) {
        log(`${day}: ${platform} UNCERTAIN, not retrying: ${error.message}. Check the account; delete its entry in posted.json to retry.`);
      } else {
        failed.push(platform);
        log(`${day}: ${platform} FAILED: ${error.message}`);
      }
    }
  }
  return failed;
};

const runDaily = async (options) => {
  const runs = new Map();
  console.log(`posting each story day's clip every day at ${options.at}; Ctrl+C to stop`);
  for (;;) {
    const now = Date.now();
    const day = previousDay(now);
    const state = runs.get(day) ?? { count: 0, lastMs: 0, done: false, waitLogged: false };
    const due = now >= todayAt(now, options.at);
    // The recorder closes the day with the update after 07:00: checked every 5 minutes, without using up the posting attempts.
    const waiting = due && !existsSync(join(options.out, day, "story.json")) && now - todayAt(now, options.at) < STORY_WAIT_MS;
    if (waiting && !state.waitLogged) {
      state.waitLogged = true;
      console.log(`${day}: waiting for the recorder to save this day's update (up to 3 hours, then it is built without)`);
    }
    if (!state.done && due && !waiting && state.count < MAX_RUNS_PER_DAY && now - state.lastMs >= RETRY_MS) {
      state.lastMs = now;
      state.count += 1;
      try {
        const failed = await postDay({ ...options, day, secretsFile: options.secrets });
        state.done = failed.length === 0;
        if (!state.done) console.log(`${day}: will retry ${failed.join(", ")} in an hour (attempt ${state.count}/${MAX_RUNS_PER_DAY})`);
      } catch (error) {
        console.error(`${day}: ${error.message}`);
      }
    }
    runs.set(day, state);
    await sleep(5 * 60 * 1000);
  }
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  if (options.at) return runDaily(options);
  const failed = await postDay({ ...options, day: options.day ?? previousDay(Date.now()), secretsFile: options.secrets });
  if (failed.length > 0) process.exit(1);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
