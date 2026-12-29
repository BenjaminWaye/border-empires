// A House's colour as text or a small icon on the near-black HUD panels. Dark House colours (a deep red
// especially) disappeared there (fast playtest run 6, pt-oldphone: the relic tab and "Jaybreaker · running").
// Lightened toward white only as far as needed, so the hue stays the House's own; bright ones are untouched.
import { lightenHex } from "../client-map-3d-utils/client-map-3d-utils.js";

/** The HUD's panel ink (relic-site-plates.css). */
const PANEL_INK = "#16130e";
/** WCAG AA for small text. */
export const MIN_CONTRAST_ON_DARK = 4.5;
const STEP = 0.05;

const luminance = (hex: string): number => {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number): number => {
    const c = ((value >> shift) & 0xff) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
};

/** Contrast of a #rrggbb colour against the panel ink. */
export const contrastOnDark = (hex: string): number => (luminance(hex) + 0.05) / (luminance(PANEL_INK) + 0.05);

/** `color` lightened until it reads on a dark panel. Anything but a hex colour comes back as it is. */
export const ownerColorOnDark = (color: string): string => {
  const base = lightenHex(color, 0);
  if (!/^#[0-9a-f]{6}$/i.test(base)) return color;
  if (contrastOnDark(base) >= MIN_CONTRAST_ON_DARK) return color;
  for (let amount = STEP; amount < 1; amount += STEP) {
    const lighter = lightenHex(base, amount);
    if (contrastOnDark(lighter) >= MIN_CONTRAST_ON_DARK) return lighter;
  }
  return "#ffffff";
};
