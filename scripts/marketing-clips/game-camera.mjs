// One headless game client used as a camera: signs in, turns on the full-map
// reveal when the account may, hides the HUD (photo mode) and takes 9:16
// shots at given tiles and zoom levels through the client's own console API
// (window.borderEmpiresPhoto, packages/client/src/client-photo-mode).
//
// Sign-in, by target:
//   - localhost: the dev bypass (?devPlayerId=), as hud-v2-mobile-screenshots.mjs.
//   - staging/prod: a persistent Chromium profile (--profile-dir) that the
//     owner signed in to once with `record.mjs --login`. Only the fog-admin
//     account (the gateway's ADMIN_EMAIL) can reveal the map; any other
//     account films what it can see.
// The page stays open between shots: the reveal costs the server one
// full-world snapshot per sign-in, and after that it only streams changes.
import { chromium } from "playwright-core";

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

/**
 * Turns on the full-map reveal if this account is the fog admin. The client
 * clears the reveal on every sign-in, so this runs after every page load.
 * Returns "on", "off" (the server refused or never confirmed it) or
 * "unavailable" (no reveal control: not the fog admin, so shots show only
 * what this account can see).
 *
 * Success is read from the card's status line, which follows the server's
 * FOG_UPDATE (effectiveFogDisabled in client-hud-settings-panel.ts). The
 * button label is no use: the click flips it before the server answers, and a
 * throttled, busy or failed reveal never flips it back.
 */
const ensureReveal = async (page, confirmMs = 20_000) =>
  page.evaluate(async (waitMs) => {
    const button = () => document.querySelector("[data-map-reveal]");
    const revealed = () => document.querySelector(".auth-map-reveal p")?.textContent?.includes("Map reveal is on") === true;
    if (!button()) return "unavailable";
    if (revealed()) return "on";
    if (!button().textContent?.includes("Reveal Full Map")) button().click(); // stale "Restore Fog": reset first
    button()?.click();
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      if (revealed()) return "on";
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return "off";
  }, confirmMs);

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
    await page.screenshot({ path: file, timeout: options.shotTimeoutMs });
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

  return {
    shoot,
    centre,
    reload: load,
    close,
    get reveal() {
      return state.reveal;
    },
    takeErrors: () => errors.splice(0)
  };
};

/** Headed sign-in for a persistent profile: the owner logs in by hand, then closes the window. */
export const interactiveLogin = async (options, log = console.log) => {
  const { context } = await openContext({ ...options, headed: true });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(options.url);
  log("Sign in with the fog-admin account in the window that opened, then close the window.");
  await new Promise((resolve) => context.on("close", resolve));
};
