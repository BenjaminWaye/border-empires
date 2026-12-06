// Pure ffmpeg argument builders for build-clip.mjs. Each clip is a few
// segments (hook, timelapse, one per battle, outro) encoded to identical
// settings and then joined without re-encoding, so every segment builder here
// must produce the same size, frame rate and pixel format.
//
// Captions are not drawn by ffmpeg (Homebrew's ffmpeg ships without the
// drawtext filter); build-clip.mjs renders them as transparent PNGs in the
// same headless browser and they are laid over the frames with `overlay`.

export const VIDEO = Object.freeze({ width: 1080, height: 1920, fps: 30 });

const quote = (file) => `'${String(file).replaceAll("'", "'\\''")}'`;

/**
 * An ffconcat list that shows each still for its `seconds`. The concat
 * demuxer drops the last entry's duration unless the file is listed once
 * more, and the repeat then plays for about that duration again (measured
 * with Homebrew ffmpeg 8: a 3.7s list came out 5.9s). So the last still is
 * repeated and segmentArgs cuts the segment at `listSeconds(entries)` with -t.
 */
export const concatList = (entries) => {
  if (entries.length === 0) throw new Error("concatList needs at least one entry");
  const lines = ["ffconcat version 1.0"];
  for (const entry of entries) {
    if (!(entry.seconds > 0)) throw new Error(`concatList: ${entry.file} needs a positive duration`);
    lines.push(`file ${quote(entry.file)}`, `duration ${entry.seconds.toFixed(3)}`);
  }
  lines.push(`file ${quote(entries.at(-1).file)}`);
  return `${lines.join("\n")}\n`;
};

/** Total on-screen time of a still list. */
export const listSeconds = (entries) => entries.reduce((sum, entry) => sum + entry.seconds, 0);

/** A list of already-encoded segments, joined in order without re-encoding. */
export const segmentList = (files) => `${["ffconcat version 1.0", ...files.map((file) => `file ${quote(file)}`)].join("\n")}\n`;

/**
 * Encodes one segment from a still list, scaled to fill the frame (cropping
 * the overflow, never letterboxing), with an optional full-frame caption PNG
 * on top.
 */
export const segmentArgs = ({ listFile, overlayFile, seconds, out, video = VIDEO }) => {
  if (!(seconds > 0)) throw new Error("segmentArgs needs the segment length in seconds");
  const { width, height, fps } = video;
  const base = `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps}`;
  const filter = overlayFile ? `${base}[base];[base][1:v]overlay=0:0:format=auto:shortest=1,format=yuv420p[v]` : `${base},format=yuv420p[v]`;
  return [
    "-y",
    "-hide_banner",
    "-loglevel", "error",
    "-f", "concat",
    "-safe", "0",
    "-i", listFile,
    ...(overlayFile ? ["-loop", "1", "-i", overlayFile] : []),
    "-filter_complex", filter,
    // The caption input loops forever; overlay's shortest=1 ends the segment when the stills run out.
    // (The -shortest output option does not: with a filter graph it never fired and encoding ran on.)
    "-map", "[v]",
    "-t", seconds.toFixed(3),
    "-c:v", "libx264",
    "-preset", "medium",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-r", String(fps),
    out
  ];
};

/** Joins encoded segments into the final MP4, with the index at the front for fast start on upload. */
export const joinArgs = ({ listFile, out }) => [
  "-y",
  "-hide_banner",
  "-loglevel", "error",
  "-f", "concat",
  "-safe", "0",
  "-i", listFile,
  "-c", "copy",
  "-movflags", "+faststart",
  out
];
