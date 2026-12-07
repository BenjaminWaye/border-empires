// Signing the recorder's browser profile in to the game, once, by hand.
//
// The sign-in window is plain Google Chrome, started directly, not through
// Playwright: Google refuses to sign in to a browser under automation ("This
// browser or app may not be secure"), and a Playwright-launched Chrome is one.
// The game keeps its Firebase session in the page's IndexedDB/localStorage
// (client-app-runtime-env.ts, client-auth-flow.ts), not in Google's cookies,
// so the recorder's Playwright-launched Chrome on the same profile folder
// picks the session up.
//
// Chrome lets one process own a profile folder; a second launch on the same
// folder hands its URL to the first and exits. So both the sign-in and the
// recorder refuse to start while another Chrome holds the folder (for
// example a recorder still running in another terminal); otherwise the
// sign-in page would open in that other, possibly automated, window.
import { spawn } from "node:child_process";
import { existsSync, readlinkSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";

const CHROME_PATHS = {
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/opt/google/chrome/chrome"],
  win32: ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"]
};

/** Google Chrome's binary: CHROME_PATH, else the first standard install location that exists. */
export const chromeExecutable = ({ platform = process.platform, env = process.env, exists = existsSync } = {}) => {
  if (env.CHROME_PATH) return env.CHROME_PATH;
  const found = (CHROME_PATHS[platform] ?? []).find((path) => exists(path));
  if (!found) throw new Error("Google Chrome not found; set CHROME_PATH to its binary");
  return found;
};

/** Arguments for a normal, non-automated Chrome on the given profile folder. */
export const loginArgs = (profileDir, url) => [`--user-data-dir=${profileDir}`, "--no-first-run", "--no-default-browser-check", "--new-window", url];

const pidAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to someone else.
    return error?.code === "EPERM";
  }
};

/**
 * The pid of a live Chrome on this machine that owns `profileDir`, from the
 * SingletonLock symlink Chrome leaves in it ("<hostname>-<pid>"); undefined if
 * the folder is free. A lock from a crashed Chrome (dead pid) is free.
 */
export const profileOwner = (profileDir, { readLink = readlinkSync, host = hostname(), alive = pidAlive } = {}) => {
  let target;
  try {
    target = readLink(join(profileDir, "SingletonLock"));
  } catch {
    return undefined;
  }
  const match = /^(.*)-(\d+)$/.exec(target);
  if (!match || match[1] !== host) return undefined;
  const pid = Number(match[2]);
  return alive(pid) ? pid : undefined;
};

/** Throws a clear error when another Chrome has the profile folder open. */
export const assertProfileFree = (profileDir, deps) => {
  const pid = profileOwner(profileDir, deps);
  if (pid !== undefined) {
    throw new Error(
      `${profileDir} is open in another Chrome (pid ${pid}). Close that window, or stop the other recorder (Ctrl+C), and try again.`
    );
  }
};

/** Opens plain Chrome on the profile for a manual sign-in and waits until the owner quits it. */
export const interactiveLogin = async (options, log = console.log) => {
  assertProfileFree(options.profileDir);
  const chrome = chromeExecutable();
  const child = spawn(chrome, loginArgs(options.profileDir, options.url), { stdio: "ignore" });
  log("Sign in with the fog-admin account in the Chrome window that opened, wait for the map, then quit that Chrome (Cmd+Q on a Mac).");
  const code = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", resolve);
  });
  log(`sign-in window closed (exit ${code}); the recorder can now use ${options.profileDir}`);
};
