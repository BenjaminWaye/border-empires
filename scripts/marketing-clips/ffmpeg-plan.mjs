// Pure ffmpeg argument builders for build-clip.mjs. Each clip is a few
// segments (timelapse, one per battle, outro) encoded to identical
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

const encodeArgs = (seconds, fps, out) => [
  "-map", "[v]",
  "-t", seconds.toFixed(3),
  "-c:v", "libx264",
  "-preset", "medium",
  "-crf", "20",
  "-pix_fmt", "yuv420p",
  "-r", String(fps),
  out
];

// The caption input loops forever; overlay's shortest=1 ends the segment when
// the pictures run out. (The -shortest output option does not: with a filter
// graph it never fired and encoding ran on.)
const withCaption = (filter, from, captionInput) =>
  captionInput === undefined
    ? `${filter};[${from}]format=yuv420p[v]`
    : `${filter};[${from}][${captionInput}:v]overlay=0:0:format=auto:shortest=1,format=yuv420p[v]`;

/**
 * Encodes one segment from a still list, scaled to fill the frame (cropping
 * the overflow, never letterboxing), with an optional full-frame caption PNG
 * on top. With `blend`, each still fades into the next over its whole time
 * on screen (the framerate filter's linear blend), so a timelapse's borders
 * grow instead of snapping; without it, stills cut.
 */
export const segmentArgs = ({ listFile, overlayFile, seconds, blend = false, out, video = VIDEO }) => {
  if (!(seconds > 0)) throw new Error("segmentArgs needs the segment length in seconds");
  const { width, height, fps } = video;
  // scene=100 turns off the filter's scene-cut detection, which would skip blending across a big change.
  const rate = blend ? `framerate=fps=${fps}:interp_start=0:interp_end=255:scene=100` : `fps=${fps}`;
  const base = `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,${rate}[base]`;
  return [
    "-y",
    "-hide_banner",
    "-loglevel", "error",
    "-f", "concat",
    "-safe", "0",
    "-i", listFile,
    ...(overlayFile ? ["-loop", "1", "-i", overlayFile] : []),
    "-filter_complex", withCaption(base, "base", overlayFile ? 1 : undefined),
    ...encodeArgs(seconds, fps, out)
  ];
};

/**
 * How long each zoom step of a push-in lasts. All steps but the last run at
 * one steady speed; the last takes twice as long and eases out (starting at
 * that same speed), so the push lands instead of stopping dead.
 */
export const pushInStepSeconds = (steps, stepSeconds) => Array.from({ length: steps }, (_, index) => (index === steps - 1 ? 2 : 1) * stepSeconds);

/** Seconds a push-in lasts: the zoom steps, then the hold. Crossfades overlap a step's end, so they add nothing. */
export const pushInSeconds = ({ stills, stepSeconds, holdSeconds }) =>
  pushInStepSeconds(stills - 1, stepSeconds).reduce((sum, seconds) => sum + seconds, 0) + holdSeconds;

/**
 * A smooth push-in from stills taken at increasing camera zoom, played as
 * one continuous zoom. Still i is zoomed digitally, centred, at a constant
 * rate that brings it to the next still's framing (zoom ratio r) exactly when
 * the step ends; it then keeps zooming at that rate through a `fadeSeconds`
 * crossfade while the next still starts at 1x, so both show the same framing
 * throughout the fade. (Measured on real stills: the game's camera scales by
 * the zoom ratio to within ~2%, centred, so a digital zoom lines up.) The
 * last step eases out to a stop at r, and the hold drifts in by `holdDrift`
 * starting and ending at rest.
 *
 * zoompan rounds its crop to whole pixels, which judders on a slow zoom, so
 * each still is upscaled `supersample` times first.
 */
export const pushInArgs = ({ files, zooms, stepSeconds, holdSeconds, fadeSeconds, overlayFile, out, holdDrift = 1.06, supersample = 3, video = VIDEO }) => {
  if (files.length < 2 || files.length !== zooms.length) throw new Error("pushInArgs needs 2+ stills, one zoom each");
  if (!(fadeSeconds > 0 && fadeSeconds < stepSeconds)) throw new Error("pushInArgs needs 0 < fadeSeconds < stepSeconds");
  const { width, height, fps } = video;
  const last = files.length - 1;
  const steps = pushInStepSeconds(last, stepSeconds);
  // Each step's still stays on through the next still's fade-in.
  const inputSeconds = (index) => (index === last ? holdSeconds : steps[index] + fadeSeconds);
  const inputs = files.flatMap((file, index) => ["-loop", "1", "-framerate", String(fps), "-t", inputSeconds(index).toFixed(3), "-i", file]);
  const chains = files.map((_, index) => {
    const span = Math.max(1, Math.round((index === last ? holdSeconds : steps[index]) * fps));
    const t = `(on/${span})`;
    let zoom;
    if (index === last) zoom = `pow(${holdDrift},${t}*${t}*(3-2*${t}))`; // smoothstep: from rest to rest
    else {
      const ratio = (zooms[index + 1] / zooms[index]).toFixed(5);
      // The last step eases out (quadratic, clamped at r); the others keep their speed past r into the fade.
      zoom = index === last - 1 ? `pow(${ratio},1-pow(1-min(${t},1),2))` : `pow(${ratio},${t})`;
    }
    return (
      `[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},` +
      `scale=${width * supersample}:${height * supersample},` +
      `zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=${fps},setsar=1[s${index}]`
    );
  });
  let from = "s0";
  let offset = 0;
  for (let index = 1; index <= last; index += 1) {
    offset += steps[index - 1];
    chains.push(`[${from}][s${index}]xfade=transition=fade:duration=${fadeSeconds.toFixed(3)}:offset=${offset.toFixed(3)}[x${index}]`);
    from = `x${index}`;
  }
  return [
    "-y",
    "-hide_banner",
    "-loglevel", "error",
    ...inputs,
    ...(overlayFile ? ["-loop", "1", "-i", overlayFile] : []),
    "-filter_complex", withCaption(chains.join(";"), from, overlayFile ? files.length : undefined),
    ...encodeArgs(pushInSeconds({ stills: files.length, stepSeconds, holdSeconds }), fps, out)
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
