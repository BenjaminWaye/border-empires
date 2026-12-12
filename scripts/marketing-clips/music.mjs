// Music under the clip. Each day takes the next track in turn, so a few weeks
// of posts show which track people watch longest. The tracks are the game's
// own soundtrack plus any audio file dropped in the recorder's music folder
// (<out>/music/, next to the day folders). Only put tracks there that we may
// use commercially: Facebook and Instagram mute or block clips with music we
// have no licence for, and their own trending sounds cannot be added through
// the API, only in their apps.
import { existsSync, readdirSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(fileURLToPath(new URL(".", import.meta.url)), "../..");

/** The game's battle and calm themes, as played in game (client-audio.ts). */
export const GAME_TRACKS = Object.freeze(
  ["battle-v1", "battle-v2", "aetherium-frontier", "aether-forger-frontier"].map((name) => join(repoRoot, "packages/client/public/audio", `${name}.m4a`))
);

const AUDIO = new Set([".m4a", ".mp3", ".aac", ".wav", ".ogg", ".flac"]);

/** The game's tracks, then the audio files in `folder` (if it exists), sorted by name. */
export const listTracks = (folder, gameTracks = GAME_TRACKS) => [
  ...gameTracks,
  ...(folder && existsSync(folder)
    ? readdirSync(folder)
        .filter((name) => !name.startsWith(".") && AUDIO.has(extname(name).toLowerCase()))
        .sort()
        .map((name) => join(folder, name))
    : [])
];

/** The track for story day `day` (YYYY-MM-DD): one after another, a new one each day. */
export const pickTrack = (tracks, day) => {
  if (tracks.length === 0) return undefined;
  const dayNumber = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  if (!Number.isFinite(dayNumber)) throw new Error(`pickTrack: ${day} is not YYYY-MM-DD`);
  return tracks[((dayNumber % tracks.length) + tracks.length) % tracks.length];
};

/** A short name for a track, as recorded in clip.json. */
export const trackName = (track) => basename(track, extname(track));

/**
 * Lays `track` under the silent `video` (`seconds` long): copies the
 * pictures, fades the music in briefly and out over the last `fadeOut`
 * seconds, and evens out its loudness to about what Reels play at.
 */
export const musicArgs = ({ video, track, seconds, out, fadeIn = 0.3, fadeOut = 2 }) => {
  if (!(seconds > fadeOut)) throw new Error("musicArgs needs a clip longer than its fade-out");
  return [
    "-y",
    "-hide_banner",
    "-loglevel", "error",
    "-i", video,
    "-stream_loop", "-1",
    "-i", track,
    "-map", "0:v",
    "-map", "1:a",
    "-af", `afade=t=in:d=${fadeIn},afade=t=out:st=${(seconds - fadeOut).toFixed(3)}:d=${fadeOut},loudnorm=I=-14:TP=-1.5:LRA=11`,
    "-c:v", "copy",
    "-c:a", "aac",
    "-b:a", "160k",
    "-ar", "48000",
    "-t", seconds.toFixed(3),
    "-movflags", "+faststart",
    out
  ];
};
