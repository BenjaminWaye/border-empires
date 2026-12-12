// One headless game client used as a camera: signs in, turns on the full-map
// reveal when the account may, hides the HUD (photo mode) and takes 9:16
// shots at given tiles and zoom levels through the client's own console API
// (window.borderEmpiresPhoto, packages/client/src/client-photo-mode).
//
// Sign-in, by target:
//   - localhost: the dev bypass (?devPlayerId=), as hud-v2-mobile-screenshots.mjs.
//   - staging/prod: a persistent Chromium profile (--profile-dir) that the
//     owner signed in to once with `record.mjs --login` (plain Chrome; see
//     profile-login.mjs). Only the fog-admin
//     account (the gateway's ADMIN_EMAIL) can reveal the map; any other
//     account films what it can see.
// The page stays open between shots: the reveal costs the server one
// full-world snapshot per sign-in, and after that it only streams changes.
import { chromium } from "playwright-core";

import { revealInPage } from "./map-reveal.mjs";
import { assertProfileFree } from "./profile-login.mjs";

const SWIFTSHADER_ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

/** The season lobby has no map to film. */
const inLobby = () => document.body.classList.contains("season-lobby-active");

// The 3D map needs a real GPU: under SwiftShader a 20-empire world never
// finished its first draw in 5 minutes on an M-series Mac. So the default is
// the installed Google Chrome (Playwright's "chrome" channel), which uses the
// GPU even headless; --software-gl (or PLAYWRIGHT_CHROMIUM_EXECUTABLE) is
// for a GPU-less box and a smaller world.
const launchOptions = (options) => ({
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
    : options.softwareGl
      ? {}
      : { channel: "chrome" }),
  ...(options.softwareGl ? { args: SWIFTSHADER_ARGS } : {}),
  headless: !options.headed
});

const contextOptions = (options) => ({
  viewport: { width: options.viewport.width, height: options.viewport.height },
  deviceScaleFactor: options.viewport.scale,
  isMobile: true,
  hasTouch: true
});

/** Opens a browser context: persistent when a profile dir is given, so a manual sign-in survives restarts. */
export const openContext = async (options) => {
  if (options.profileDir) {
    // A second Chrome on a held profile hands off to the first and Playwright fails obscurely; say why instead.
    assertProfileFree(options.profileDir);
    const context = await chromium.launchPersistentContext(options.profileDir, { ...launchOptions(options), ...contextOptions(options) });
    return { context, close: () => context.close() };
  }
  const browser = await chromium.launch(launchOptions(options));
  const context = await browser.newContext(contextOptions(options));
  return { context, close: () => browser.close() };
};

export const gameUrl = (options) => {
  const url = new URL(options.url);
  if (options.player) url.searchParams.set("devPlayerId", options.player);
  return url.toString();
};

// The client prints one "[login-timeline]" summary once the first map build
// is done (scripts/login-experience-probe.mjs reads the same line). The HUD's
// own ready state is no use here: a modal (a lost AFC, a contest recap) keeps
// it "waiting" with the map already drawn, and photo mode hides modals anyway.
const waitForGame = async (page, mapReady, timeoutMs, log) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (mapReady() && !(await page.evaluate(inLobby).catch(() => true))) return;
    // A player id the dev bypass has not seen yet stops at name/colour setup; accept the defaults.
    const save = page.locator("#auth-profile-save");
    if (await save.isVisible().catch(() => false)) await save.click().catch(() => undefined);
    await page.waitForTimeout(1_000);
  }
  const body = await page.evaluate(() => document.body.className).catch(() => "?");
  log(`game did not come up within ${timeoutMs}ms (body: ${body})`);
  throw new Error("game did not come up");
};

// Turns on the full-map reveal if this account is the fog admin (see
// map-reveal.mjs). The client clears the reveal on every sign-in, so this runs
// after every page load.
const ensureReveal = async (page, confirmMs = 20_000) => page.evaluate(revealInPage, confirmMs);

/**
 * Starts a camera session. Returns { shoot, centre, reload, close, reveal }:
 * `shoot({ x, y, zoom, file })` pins the camera (x/y optional: omitted keeps
 * the current centre), waits for the map to draw and saves a PNG.
 */
export const startCamera = async (options, log = console.log) => {
  const { context, close } = await openContext(options);
  const page = context.pages()[0] ?? (await context.newPage());
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const state = { reveal: "unavailable", mapReady: false };
  page.on("console", (message) => {
    if (message.text().startsWith("[login-timeline]")) state.mapReady = true;
  });

  const load = async () => {
    const started = Date.now();
    state.mapReady = false;
    await page.goto(gameUrl(options), { waitUntil: "domcontentloaded" });
    await waitForGame(page, () => state.mapReady, options.timeoutMs, log);
    state.reveal = await ensureReveal(page);
    log(`game up in ${Math.round((Date.now() - started) / 1000)}s; map reveal: ${state.reveal}`);
    // Let the revealed world stream in before the first shot.
    await page.waitForTimeout(options.settleMs * 2);
  };

  const shoot = async ({ x, y, zoom, file, settleMs = options.settleMs }) => {
    await page.evaluate((pin) => window.borderEmpiresPhoto.enter(pin), {
      ...(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : {}),
      ...(Number.isFinite(zoom) ? { zoom } : {})
    });
    await page.waitForTimeout(settleMs);
    // Front frames are JPEG: dozens a day per front, a tenth of a PNG's size.
    await page.screenshot({ path: file, timeout: options.shotTimeoutMs, ...(file.endsWith(".jpg") ? { quality: 85 } : {}) });
  };

  try {
    await load();
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
  // The camera's last saved position (CAMERA_LOCATION_STORAGE_KEY in client-constants.ts): where this
  // account last looked, which on a fresh profile is its home. Only a fallback when the feed has no battle.
  const centre = () =>
    page.evaluate(() => {
      try {
        const saved = JSON.parse(localStorage.getItem("border-empires-camera-location-v1") ?? "null");
        return Number.isFinite(saved?.x) && Number.isFinite(saved?.y) ? { x: saved.x, y: saved.y } : undefined;
      } catch {
        return undefined;
      }
    });

  // The towns, buildings and resources around a tile and their owners
  // (client-photo-mode-valuables.ts); undefined on a client without the hook.
  const valuables = ({ x, y, halfWidth, halfHeight }) =>
    page.evaluate((query) => window.borderEmpiresPhoto?.valuables?.(query), { x, y, halfWidth, halfHeight }).catch(() => undefined);

  return {
    shoot,
    valuables,
    centre,
    reload: load,
    close,
    get reveal() {
      return state.reveal;
    },
    takeErrors: () => errors.splice(0)
  };
};
