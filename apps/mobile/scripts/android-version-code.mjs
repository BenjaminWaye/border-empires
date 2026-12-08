// Derives the Android versionCode for a release build from its commit time:
// whole minutes since 2026-01-01T00:00:00Z. Commits reach `main` in order, so
// every later release gets a larger code, and a hand build of the same commit
// computes the same one. Hand uploads before this (versionCode 1-4) are below it.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const VERSION_CODE_EPOCH_SECONDS = 1767225600;
export const MIN_VERSION_CODE = 5;
export const MAX_VERSION_CODE = 2_100_000_000;

export const androidVersionCode = (commitUnixSeconds) => {
  if (!Number.isInteger(commitUnixSeconds)) throw new Error(`Commit time must be whole Unix seconds, got ${commitUnixSeconds}`);
  const code = Math.floor((commitUnixSeconds - VERSION_CODE_EPOCH_SECONDS) / 60);
  if (code < MIN_VERSION_CODE) throw new Error(`Commit time ${commitUnixSeconds} gives versionCode ${code}, below ${MIN_VERSION_CODE}`);
  if (code > MAX_VERSION_CODE) throw new Error(`versionCode ${code} exceeds the Play limit ${MAX_VERSION_CODE}`);
  return code;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ref = process.argv[2] ?? "HEAD";
  const seconds = Number(execFileSync("git", ["log", "-1", "--format=%ct", ref], { encoding: "utf8" }).trim());
  console.log(androidVersionCode(seconds));
}
