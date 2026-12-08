// Derives the Android versionCode for a release build from the time it is
// built: whole minutes since 2026-01-01T00:00:00Z. Every later build, including
// a re-run or a rollback to an older commit, gets a larger code, which Play
// requires. Hand uploads before this (versionCode 1-4) are far below it.
import { fileURLToPath } from "node:url";

export const VERSION_CODE_EPOCH_SECONDS = 1767225600;
export const MIN_VERSION_CODE = 5;
export const MAX_VERSION_CODE = 2_100_000_000;

export const androidVersionCode = (buildUnixSeconds) => {
  if (!Number.isInteger(buildUnixSeconds)) throw new Error(`Build time must be whole Unix seconds, got ${buildUnixSeconds}`);
  const code = Math.floor((buildUnixSeconds - VERSION_CODE_EPOCH_SECONDS) / 60);
  if (code < MIN_VERSION_CODE) throw new Error(`Build time ${buildUnixSeconds} gives versionCode ${code}, below ${MIN_VERSION_CODE}`);
  if (code > MAX_VERSION_CODE) throw new Error(`versionCode ${code} exceeds the Play limit ${MAX_VERSION_CODE}`);
  return code;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(androidVersionCode(Math.floor(Date.now() / 1000)));
}
