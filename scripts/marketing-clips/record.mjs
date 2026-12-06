#!/usr/bin/env node
// Marketing clip recorder: keeps one headless game client open and, every
// --interval-min, saves a wide 9:16 frame of the map (the day's timelapse)
// and a zoomed-in push-in at each new battle the public activity feed
// reports (GET /api/activity; see clip-plan.mjs). build-clip.mjs turns one
// day's folder into an MP4. Run it on a machine other than the game server.
//
//   Local:   pnpm clips:record --player ai-1 --once
//   Prod:    pnpm clips:record --url https://play.borderempires.com/ --profile-dir ~/.be-clip-profile --login   (once)
//            pnpm clips:record --url https://play.borderempires.com/ --profile-dir ~/.be-clip-profile
//
// Output: <out>/<YYYY-MM-DD>/wide/<HHMMSS>.png, wide.jsonl, centre.json,
//         shots/<id>/<NN>.png + shot.json. Restart-safe: what was filmed is
//         read back from shot.json files, so a restart never films a battle twice.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { dayKey, locatedEvents, pushInZooms, rankShots, shotId, unfilmedShots } from "./clip-plan.mjs";
import { interactiveLogin, startCamera } from "./game-camera.mjs";

const DEFAULTS = {
  url: "http://localhost:5173/",
  out: ".local-data/marketing-clips",
  intervalMin: 10,
  wideZoom: 12,
  pushFrom: 16,
  pushTo: 96,
  pushSteps: 6,
  maxShotsPerDay: 6,
  maxShotsPerTick: 2,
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
  --login                  Open a visible window to sign in to --profile-dir, then exit
  --activity-url <url>     Activity feed (default: derived from --url)
  --activity-file <file>   Read the activity feed from a JSON file instead (testing)
  --out <dir>              Output root (default ${DEFAULTS.out})
  --interval-min <n>       Minutes between wide frames (default ${DEFAULTS.intervalMin})
  --wide-x <n> --wide-y <n>  Tile to centre the wide frame on (default: the day's battles, else home)
  --wide-zoom <n>          Wide frame zoom, client pixels per tile (default ${DEFAULTS.wideZoom})
  --push-from <n> --push-to <n> --push-steps <n>  Battle push-in zooms (default ${DEFAULTS.pushFrom} → ${DEFAULTS.pushTo}, ${DEFAULTS.pushSteps} steps)
  --max-shots-per-day <n>  Battle push-ins per day (default ${DEFAULTS.maxShotsPerDay})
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
  "--max-shots-per-day": "maxShotsPerDay", "--reload-hours": "reloadHours"
};
const STRING_FLAGS = { "--url": "url", "--player": "player", "--profile-dir": "profileDir", "--activity-url": "activityUrl", "--activity-file": "activityFile", "--out": "out", "--viewport": "viewport" };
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
  options.viewport = parseViewport(options.viewport);
  options.activityUrl ??= defaultActivityUrl(options.url);
  return options;
};

const log = (message) => console.log(`[clips ${new Date().toISOString()}] ${message}`);

const readActivity = async (options) => {
  if (options.activityFile) return JSON.parse(readFileSync(options.activityFile, "utf8"));
  const response = await fetch(options.activityUrl, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`GET ${options.activityUrl} returned ${response.status}`);
  return response.json();
};

/** What was already filmed today, read back from disk so restarts don't repeat a battle. */
const filmedToday = (dayDir) => {
  const shotsDir = join(dayDir, "shots");
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir)
        .map((id) => join(shotsDir, id, "shot.json"))
        .filter((file) => existsSync(file))
        .map((file) => JSON.parse(readFileSync(file, "utf8")))
    : [];
  return { seenKeys: new Set(shots.map((shot) => shot.event.key)), seenPlaces: shots.map((shot) => shot.event), count: shots.length };
};

/**
 * The wide frame's centre is chosen once per day and kept, so the timelapse
 * doesn't jump: --wide-x/--wide-y, else the day's top battles, else where the
 * camera is before any battle shot moves it (the account's home).
 */
const wideCentre = async (dayDir, options, events, camera) => {
  const file = join(dayDir, "centre.json");
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  let centre;
  if (Number.isFinite(options.wideX) && Number.isFinite(options.wideY)) centre = { x: options.wideX, y: options.wideY };
  else {
    const top = rankShots(events).slice(0, 3);
    centre = top.length > 0
      ? {
          x: Math.round(top.reduce((sum, event) => sum + event.x, 0) / top.length),
          y: Math.round(top.reduce((sum, event) => sum + event.y, 0) / top.length)
        }
      : await camera.centre();
  }
  if (!centre) throw new Error("no centre for the wide frame: pass --wide-x and --wide-y");
  writeFileSync(file, JSON.stringify(centre));
  return centre;
};

const timeStamp = (ms) => new Date(ms).toISOString().slice(11, 19).replaceAll(":", "");

const tick = async (camera, options) => {
  const now = Date.now();
  const dayDir = join(options.out, dayKey(now));
  mkdirSync(join(dayDir, "wide"), { recursive: true });
  let events = [];
  try {
    events = locatedEvents(await readActivity(options));
  } catch (error) {
    log(`activity feed unavailable: ${error.message}`);
  }

  const centre = await wideCentre(dayDir, options, events, camera);
  const wideFile = join(dayDir, "wide", `${timeStamp(now)}.png`);
  await camera.shoot({ ...centre, zoom: options.wideZoom, file: wideFile });
  appendFileSync(join(dayDir, "wide.jsonl"), `${JSON.stringify({ file: wideFile, at: now, reveal: camera.reveal })}\n`);
  log(`wide frame ${wideFile}`);

  const filmed = filmedToday(dayDir);
  const budget = Math.min(options.maxShotsPerTick, options.maxShotsPerDay - filmed.count);
  const shots = budget > 0 ? unfilmedShots(events, filmed).slice(0, budget) : [];
  const zooms = pushInZooms({ from: options.pushFrom, to: options.pushTo, steps: options.pushSteps });
  for (const event of shots) {
    const shotDir = join(dayDir, "shots", shotId(event));
    mkdirSync(shotDir, { recursive: true });
    const files = [];
    for (const [index, zoom] of zooms.entries()) {
      const file = join(shotDir, `${String(index).padStart(2, "0")}.png`);
      // The first step moves the camera across the map and needs the full settle; later steps only zoom.
      await camera.shoot({ x: event.x, y: event.y, zoom, file, ...(index > 0 ? { settleMs: Math.round(options.settleMs / 2) } : {}) });
      files.push(file);
    }
    writeFileSync(join(shotDir, "shot.json"), JSON.stringify({ event, zooms, files, at: Date.now(), reveal: camera.reveal }, null, 2));
    log(`battle shot ${event.kind} at ${event.x},${event.y}: ${event.headline}`);
  }
  for (const message of camera.takeErrors()) log(`page error: ${message}`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
      if (failures >= 2 && !options.once) {
        await camera.close().catch(() => undefined);
        camera = await restartCamera(options);
        loadedAt = Date.now();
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

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
