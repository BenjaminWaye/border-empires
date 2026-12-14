#!/usr/bin/env node
// Marketing clip recorder: keeps one headless game client open and, every
// --interval-min, saves a wide 9:16 frame of the map (the day's timelapse)
// and a zoomed-in frame at each busy place in the public activity feed
// (GET /api/activity), so each has its own timelapse. Days run 07:00 to 07:00
// Stockholm, the window of the Sector's daily update; when one closes, the
// recorder saves that update and films a push-in at each place it names
// (story-recorder.mjs). build-clip.mjs turns one day's folder into an MP4.
// Run it on a machine other than the game server.
//
//   Local:   pnpm clips:record --player ai-1 --once
//   Prod:    pnpm clips:record --url https://play.borderempires.com/ --profile-dir ~/.be-clip-profile --login   (once)
//            pnpm clips:record --url https://play.borderempires.com/ --profile-dir ~/.be-clip-profile
//
// Output: <out>/<story day>/ as day-folder.mjs describes. Restart-safe: fronts
//         and the closed day are read back from disk.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { locatedEvents, offPoles, wideCentreFor } from "./clip-plan.mjs";
import { readJson } from "./day-folder.mjs";
import { startCamera } from "./game-camera.mjs";
import { interactiveLogin } from "./profile-login.mjs";
import { boardUrlFor, closeStoryDay, pruneFronts, shootFronts } from "./story-recorder.mjs";
import { previousStoryDay, storyDayKey } from "./story-plan.mjs";

const DEFAULTS = {
  url: "http://localhost:5173/",
  out: ".local-data/marketing-clips",
  intervalMin: 10,
  wideZoom: 12,
  pushFrom: 16,
  pushTo: 96,
  pushSteps: 6,
  frontZoom: 32,
  frontsPerTick: 3,
  maxFronts: 8,
  maxStoryShots: 4,
  keepFrontDays: 7,
  reloadHours: 12,
  viewport: "540x960@2",
  settleMs: 4_000,
  timeoutMs: 300_000,
  shotTimeoutMs: 90_000
};

const usage = () => console.log(`Usage: node scripts/marketing-clips/record.mjs [options]

  --url <url>              Game client (default ${DEFAULTS.url})
  --player <id>            Localhost only: sign in as this player via the dev bypass
  --profile-dir <dir>      Persistent browser profile holding a real sign-in (staging/prod)
  --login                  Open plain Google Chrome on --profile-dir to sign in by hand; quit it when done
  --activity-url <url>     Activity feed (default: derived from --url)
  --activity-file <file>   Read the activity feed from a JSON file instead (testing)
  --board-url <url>        Sector board for the update's title and standings (default: beside the feed)
  --out <dir>              Output root (default ${DEFAULTS.out})
  --interval-min <n>       Minutes between wide frames (default ${DEFAULTS.intervalMin})
  --wide-x <n> --wide-y <n>  Tile to centre the wide frame on (default: the day's battles, else home)
  --wide-zoom <n>          Wide frame zoom, client pixels per tile (default ${DEFAULTS.wideZoom})
  --push-from <n> --push-to <n> --push-steps <n>  Story push-in zooms (default ${DEFAULTS.pushFrom} → ${DEFAULTS.pushTo}, ${DEFAULTS.pushSteps} steps)
  --front-zoom <n>         Zoom of the per-place timelapse frames (default ${DEFAULTS.frontZoom})
  --fronts-per-tick <n>    New busy places to start filming per tick (default ${DEFAULTS.frontsPerTick})
  --max-fronts <n>         Busiest places filmed each tick (default ${DEFAULTS.maxFronts})
  --max-story-shots <n>    Push-ins at the update's places (default ${DEFAULTS.maxStoryShots})
  --keep-front-days <n>    Delete per-place frames older than this many days (default ${DEFAULTS.keepFrontDays})
  --reload-hours <n>       Reload the client this often (default ${DEFAULTS.reloadHours})
  --viewport <WxH@scale>   CSS size and pixel ratio (default ${DEFAULTS.viewport} = 1080x1920 output)
  --once                   One wide frame and one battle check, then exit
  --headed                 Show the browser
  --software-gl            Render with SwiftShader instead of the GPU (GPU-less box; slow)

Uses the installed Google Chrome by default (the 3D map needs a GPU);
PLAYWRIGHT_CHROMIUM_EXECUTABLE overrides it.
`);

const NUMBER_FLAGS = {
  "--interval-min": "intervalMin", "--wide-x": "wideX", "--wide-y": "wideY", "--wide-zoom": "wideZoom",
  "--push-from": "pushFrom", "--push-to": "pushTo", "--push-steps": "pushSteps",
  "--front-zoom": "frontZoom", "--fronts-per-tick": "frontsPerTick", "--max-fronts": "maxFronts",
  "--max-story-shots": "maxStoryShots", "--keep-front-days": "keepFrontDays", "--reload-hours": "reloadHours"
};
const STRING_FLAGS = { "--url": "url", "--player": "player", "--profile-dir": "profileDir", "--activity-url": "activityUrl", "--activity-file": "activityFile", "--board-url": "boardUrl", "--out": "out", "--viewport": "viewport" };
const BOOLEAN_FLAGS = { "--login": "login", "--once": "once", "--headed": "headed", "--software-gl": "softwareGl" };

export const parseViewport = (raw) => {
  const match = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(raw);
  if (!match) throw new Error(`--viewport must look like 540x960@2, got ${raw}`);
  return { width: Number(match[1]), height: Number(match[2]), scale: Number(match[3] ?? 1) };
};

/** play.X → api.X, staging.X → api-staging.X (README "Environments"); localhost → the dev gateway on 3101. */
export const defaultActivityUrl = (clientUrl) => {
  const url = new URL(clientUrl);
  if (["localhost", "127.0.0.1", "0.0.0.0"].includes(url.hostname)) return "http://localhost:3101/api/activity";
  const [sub, ...rest] = url.hostname.split(".");
  const apiHost = sub === "staging" ? `api-staging.${rest.join(".")}` : `api.${rest.join(".")}`;
  return `https://${apiHost}/api/activity`;
};

/** The client clamps zoom to this range (MIN_ZOOM/MAX_ZOOM, packages/client/src/client-constants.ts). */
const CLIENT_ZOOM = { min: 10, max: 192 };

const checkOptions = (options) => {
  const fail = (message) => {
    throw new Error(message);
  };
  if (!(options.intervalMin >= 1)) fail("--interval-min must be at least 1");
  if (!(options.reloadHours >= 1)) fail("--reload-hours must be at least 1");
  for (const [flag, count] of [["--fronts-per-tick", options.frontsPerTick], ["--max-fronts", options.maxFronts], ["--max-story-shots", options.maxStoryShots]]) {
    if (!Number.isInteger(count) || count < 0) fail(`${flag} must be a whole number, 0 or more`);
  }
  if (!(options.keepFrontDays >= 1)) fail("--keep-front-days must be at least 1");
  if (!Number.isInteger(options.pushSteps) || options.pushSteps < 2) fail("--push-steps must be a whole number, 2 or more");
  for (const [flag, zoom] of [["--wide-zoom", options.wideZoom], ["--push-from", options.pushFrom], ["--push-to", options.pushTo], ["--front-zoom", options.frontZoom]]) {
    // Outside it the client clamps, and the builder's digital zoom (from these numbers) would no longer match the stills.
    if (!(zoom >= CLIENT_ZOOM.min && zoom <= CLIENT_ZOOM.max)) fail(`${flag} must be between ${CLIENT_ZOOM.min} and ${CLIENT_ZOOM.max}`);
  }
  if (!(options.pushTo > options.pushFrom)) fail("--push-to must be greater than --push-from");
  if (!(options.frontZoom > options.pushFrom)) fail("--front-zoom must be greater than --push-from (a push-in ends there)");
};

export const parseArgs = (argv) => {
  const options = { ...DEFAULTS };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if (BOOLEAN_FLAGS[arg]) {
      options[BOOLEAN_FLAGS[arg]] = true;
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} needs a value`);
    index += 1;
    if (STRING_FLAGS[arg]) options[STRING_FLAGS[arg]] = value;
    else if (NUMBER_FLAGS[arg]) {
      const number = Number(value);
      if (!Number.isFinite(number)) throw new Error(`${arg} needs a number, got ${value}`);
      options[NUMBER_FLAGS[arg]] = number;
    } else throw new Error(`Unknown option ${arg}`);
  }
  if (options.player && !["localhost", "127.0.0.1", "0.0.0.0"].includes(new URL(options.url).hostname)) {
    throw new Error("--player only works against localhost; use --profile-dir for staging/prod");
  }
  checkOptions(options);
  options.viewport = parseViewport(options.viewport);
  options.activityUrl ??= defaultActivityUrl(options.url);
  options.boardUrl ??= boardUrlFor(options.activityUrl);
  // build-clip.mjs hands these paths to ffmpeg's concat lists, which resolve relative paths against the list's folder.
  options.out = resolve(options.out);
  return options;
};

const log = (message) => console.log(`[clips ${new Date().toISOString()}] ${message}`);

const readActivity = async (options) => {
  if (options.activityFile) return JSON.parse(readFileSync(options.activityFile, "utf8"));
  const response = await fetch(options.activityUrl, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`GET ${options.activityUrl} returned ${response.status}`);
  return response.json();
};

/**
 * The wide frame's centre is chosen once per day and kept, so the timelapse
 * doesn't jump: --wide-x/--wide-y, else the top battle in the feed when the
 * day's first frame is taken (at 07:00, the update's lead story), else the camera's last saved position.
 */
export const wideCentre = async (dayDir, options, events, camera) => {
  const file = join(dayDir, "centre.json");
  const saved = readJson(file);
  if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return saved;
  const explicit = Number.isFinite(options.wideX) && Number.isFinite(options.wideY);
  const centre = explicit ? { x: options.wideX, y: options.wideY } : (wideCentreFor(events) ?? (await camera.centre()));
  if (!centre) throw new Error("no centre for the wide frame: pass --wide-x and --wide-y");
  // A chosen centre: the battle stays at least 12 tiles inside the frame, the polar
  // mountains out of it where they can be. --wide-x/--wide-y are used as given.
  const framed = explicit ? centre : offPoles(centre, { zoom: options.wideZoom, viewHeight: options.viewport.height, keep: 12 });
  writeFileSync(file, JSON.stringify(framed));
  return framed;
};

const CLOSE_WINDOW_MS = 12 * 3_600_000;

const timeStamp = (ms) => new Date(ms).toISOString().slice(11, 19).replaceAll(":", "");

const tick = async (camera, options) => {
  const now = Date.now();
  const dayDir = join(options.out, storyDayKey(now));
  mkdirSync(join(dayDir, "wide"), { recursive: true });
  let activity;
  try {
    activity = await readActivity(options);
  } catch (error) {
    log(`activity feed unavailable: ${error.message}`);
  }
  const events = locatedEvents(activity);

  const centre = await wideCentre(dayDir, options, events, camera);
  const wideFile = join(dayDir, "wide", `${timeStamp(now)}.png`);
  await camera.shoot({ ...centre, zoom: options.wideZoom, file: wideFile });
  appendFileSync(join(dayDir, "wide.jsonl"), `${JSON.stringify({ file: wideFile, at: now, reveal: camera.reveal })}\n`);
  log(`wide frame ${wideFile}`);

  await shootFronts(camera, options, dayDir, events, log);

  // The day that ended at 07:00 is closed with the update told about it; without a feed it waits for the next tick.
  // Past 19:00 the trailing-24h feed has drifted half a day from the update, so a day left unclosed stays unclosed.
  // Last, and on its own: a close that keeps failing must not cost the new day its frames.
  const withinCloseWindow = storyDayKey(now - CLOSE_WINDOW_MS) !== storyDayKey(now);
  if (activity && withinCloseWindow) {
    try {
      await closeStoryDay(camera, options, join(options.out, previousStoryDay(now)), activity, log);
    } catch (error) {
      log(`closing ${previousStoryDay(now)} failed, retrying next tick: ${error.message}`);
    }
  }
  for (const pruned of pruneFronts(options.out, storyDayKey(now), options.keepFrontDays)) log(`deleted old front frames ${pruned}`);
  for (const message of camera.takeErrors()) log(`page error: ${message}`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Restart the client at most this often: each restart is a sign-in plus a full-world reveal on the server. */
const MIN_RESTART_GAP_MS = 60 * 60_000;

/** A server restart or deploy can keep the game down for minutes; keep trying rather than exit mid-day. */
const restartCamera = async (options) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await startCamera(options, log);
    } catch (error) {
      log(`client restart ${attempt} failed: ${error.message}; retrying in 2 min`);
      await sleep(120_000);
    }
  }
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  if (options.login) {
    if (!options.profileDir) throw new Error("--login needs --profile-dir");
    await interactiveLogin(options, log);
    return;
  }
  mkdirSync(options.out, { recursive: true });
  let camera = await startCamera(options, log);
  if (camera.reveal !== "on") log("map reveal is not on: frames show only what this account can see (only the fog-admin account can reveal)");
  let loadedAt = Date.now();
  let restartedAt = 0;
  let failures = 0;
  const stop = async () => {
    await camera.close().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  for (;;) {
    const started = Date.now();
    try {
      if (started - loadedAt > options.reloadHours * 3_600_000) {
        await camera.reload();
        loadedAt = Date.now();
      }
      await tick(camera, options);
      failures = 0;
    } catch (error) {
      failures += 1;
      log(`capture failed (${failures} in a row): ${error.message}`);
      // A fault the client can't fix (a full disk, a bad file) must not turn into a reveal every tick.
      if (failures >= 2 && !options.once && Date.now() - restartedAt >= MIN_RESTART_GAP_MS) {
        await camera.close().catch(() => undefined);
        camera = await restartCamera(options);
        loadedAt = restartedAt = Date.now();
        failures = 0;
      }
    }
    if (options.once) {
      if (failures > 0) process.exitCode = 1;
      break;
    }
    await sleep(Math.max(5_000, options.intervalMin * 60_000 - (Date.now() - started)));
  }
  await camera.close();
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
