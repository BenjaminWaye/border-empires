// The "I'm done" crown: the manpower orb's own frame swelling at the top to hold a lamp and the words, curved along it,
// inside one outline that runs all the way round the orb. Drawn in pixels around the orb's centre, because the words keep a readable size on the small phone orb.

/** The orb's rim circle: r 86 in its 180 box (client-hud-v2-orb.ts). */
const RIM = 86 / 180;

type Crown = { orb: number; band: number; font: number; words: number; lamp: number; centre: number; hit: number };

/** `words`: width of "I'm done" at `font`. `centre`: degrees from the top; the phone orb is too near the screen's edge for a centred crown. */
const DESKTOP: Crown = { orb: 144, band: 27, font: 13, words: 64, lamp: 7.5, centre: 0, hit: 40 };
const PHONE: Crown = { orb: 84, band: 24, font: 11, words: 54, lamp: 6.5, centre: -12, hit: 44 };
const GAP = 7;
const PAD = 5;
/** Degrees over which the frame rises from the rim to the crown, each side. */
const SHOULDER = 24;

const n = (value: number): string => value.toFixed(1);
/** A point `deg` clockwise from the top at radius `r`, the orb's centre at 0,0. */
const at = (r: number, deg: number): string => {
  const a = (deg * Math.PI) / 180;
  return `${n(r * Math.sin(a))} ${n(-r * Math.cos(a))}`;
};
/** The frame's outline: up one shoulder, over the crown, down the other, and round the rest of the rim. */
const frame = (rim: number, top: number, from: number, to: number): string => {
  const ease = SHOULDER * 0.45;
  const reach = 1 / Math.cos((ease * Math.PI) / 180);
  return `M${at(rim, from - SHOULDER)} C${at(rim * reach, from - SHOULDER + ease)} ${at(top * reach, from - ease)} ${at(top, from)} A${n(top)} ${n(top)} 0 0 1 ${at(top, to)} C${at(top * reach, to + ease)} ${at(rim * reach, to + SHOULDER - ease)} ${at(rim, to + SHOULDER)} A${n(rim)} ${n(rim)} 0 1 1 ${at(rim, from - SHOULDER)} Z`;
};
const sector = (inner: number, outer: number, from: number, to: number): string =>
  `M${at(inner, from)} L${at(outer, from)} A${n(outer)} ${n(outer)} 0 0 1 ${at(outer, to)} L${at(inner, to)} A${n(inner)} ${n(inner)} 0 0 0 ${at(inner, from)} Z`;

export const doneCrownSvg = (compact: boolean): string => {
  const c = compact ? PHONE : DESKTOP;
  // 1px out, so the orb's disc in front does not hide half of the outline.
  const rim = c.orb * RIM + 1;
  const mid = rim + c.band / 2;
  const deg = (px: number): number => (px / mid) * (180 / Math.PI);
  const span = deg(PAD * 2 + c.lamp * 2 + GAP + c.words);
  const from = c.centre - span / 2;
  const to = c.centre + span / 2;
  const lamp = at(mid, from + deg(PAD + c.lamp)).split(" ");
  const words = from + deg(PAD + c.lamp * 2 + GAP);
  // Cinzel's capitals are ~0.7em tall: the baseline sits half of that below the band's middle.
  const base = mid - c.font * 0.35;
  const half = rim + c.hit + 4;
  const box = `${n(-half)} ${n(-half)} ${n(half * 2)} ${n(half * 2)}`;
  return `<svg class="hud-v2-done-crown" viewBox="${box}" width="${n(half * 2)}" height="${n(half * 2)}" aria-hidden="true">
    <defs>
      <radialGradient id="hud-v2-done-lamp-off" cx="0.38" cy="0.32"><stop offset="0" stop-color="#6b5a3e"/><stop offset="0.6" stop-color="#2a2217"/><stop offset="1" stop-color="#17120c"/></radialGradient>
      <radialGradient id="hud-v2-done-lamp-on" cx="0.4" cy="0.34"><stop offset="0" stop-color="#fffbe6"/><stop offset="0.45" stop-color="#ffd873"/><stop offset="1" stop-color="#d18a22"/></radialGradient>
      <path id="hud-v2-done-arc" d="M${at(base, words)} A${n(base)} ${n(base)} 0 0 1 ${at(base, to)}"/>
    </defs>
    <path class="hud-v2-done-glow" d="${frame(rim, rim + c.band, from, to)}"/>
    <path class="hud-v2-done-hit" d="${sector(rim - 4, rim + c.hit, from - 10, to + 10)}"/>
    <path class="hud-v2-done-band" d="${frame(rim, rim + c.band, from, to)}"/>
    <circle class="hud-v2-done-bulb" cx="${lamp[0]}" cy="${lamp[1]}" r="${c.lamp}"/>
    <text class="hud-v2-done-word" font-size="${c.font}"><textPath href="#hud-v2-done-arc">I'm done</textPath></text>
  </svg>`;
};
