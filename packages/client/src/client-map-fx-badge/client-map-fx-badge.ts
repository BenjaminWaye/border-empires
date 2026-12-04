// Canvas art for floating map labels ("+50 manpower", "−657 pop"): a brass-edged ink pill in the
// HUD's own style (the "Victory" tag, the orb), with the amount large in the label's colour and the unit
// small beside it. The canvas is sized to the text, so a long label is never clipped. Both renderers draw
// it: true-3D as a sprite texture (client-map-3d-floating-text/), 2D with drawImage
// (client-muster-capture/client-map-2d-muster-capture-labels.ts).

export type BadgeParts = { amount: string; unit: string };

/** "+50 manpower" → { amount: "+50", unit: "manpower" }; text without a leading signed number stays whole. */
export const splitBadgeText = (text: string): BadgeParts => {
  const match = /^\s*([+\-−]?\d[\d,.]*)\s+(.+?)\s*$/.exec(text);
  return match ? { amount: match[1]!, unit: match[2]! } : { amount: text.trim(), unit: "" };
};

const DISPLAY_FONT = `"Cinzel", Georgia, serif`;
const BODY_FONT = `"Spectral", Georgia, serif`;
const AMOUNT_FONT = `700 66px ${DISPLAY_FONT}`;
const UNIT_FONT = `600 30px ${BODY_FONT}`;
/** Room around the pill for its glow, so the blur isn't cut by the canvas edge. */
const GLOW_PAD = 22;
const PILL_HEIGHT = 104;
const PILL_PAD_X = 34;
const AMOUNT_UNIT_GAP = 14;
const UNIT_LETTER_SPACING_PX = 3;
export const BADGE_CANVAS_HEIGHT = PILL_HEIGHT + GLOW_PAD * 2;

/** Pop-in scale for progress 0..1: springs from 0.55 past 1 and settles, so the badge "lands". */
export const badgePopScale = (p: number): number => {
  const q = Math.min(1, Math.max(0, p)) - 1;
  return 0.55 + 0.45 * (1 + 2.9 * q * q * q + 1.9 * q * q);
};

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };

const withAlpha = (hex: string, alpha: number): string => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = Number.parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

const roundedRect = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const measure = (ctx: Ctx, parts: BadgeParts): { amountW: number; unitW: number } => {
  ctx.font = AMOUNT_FONT;
  const amountW = ctx.measureText(parts.amount).width;
  if (!parts.unit) return { amountW, unitW: 0 };
  ctx.font = UNIT_FONT;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${UNIT_LETTER_SPACING_PX}px`;
  const unitW = ctx.measureText(parts.unit.toUpperCase()).width;
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  return { amountW, unitW };
};

export const drawBadgeCanvas = (text: string, color: string): HTMLCanvasElement => {
  const parts = splitBadgeText(text);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d") as Ctx | null;
  const { amountW, unitW } = ctx ? measure(ctx, parts) : { amountW: 0, unitW: 0 };
  const contentW = amountW + (unitW > 0 ? AMOUNT_UNIT_GAP + unitW : 0);
  const pillW = Math.max(PILL_HEIGHT, Math.ceil(contentW + PILL_PAD_X * 2));
  // Resizing a canvas resets its context, so size first and set every style after.
  canvas.width = pillW + GLOW_PAD * 2;
  canvas.height = BADGE_CANVAS_HEIGHT;
  if (ctx) {
    const x = GLOW_PAD;
    const y = GLOW_PAD;
    const r = PILL_HEIGHT / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Ink body with a coloured glow behind it.
    ctx.shadowColor = withAlpha(color, 0.75);
    ctx.shadowBlur = 20;
    const body = ctx.createLinearGradient(0, y, 0, y + PILL_HEIGHT);
    body.addColorStop(0, "rgba(38,31,22,0.94)");
    body.addColorStop(1, "rgba(12,10,8,0.94)");
    ctx.fillStyle = body;
    roundedRect(ctx, x, y, pillW, PILL_HEIGHT, r);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    // Outer rim in the label's colour, brass hairline inside it.
    ctx.lineWidth = 4;
    ctx.strokeStyle = color;
    roundedRect(ctx, x + 2, y + 2, pillW - 4, PILL_HEIGHT - 4, r - 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(217,178,92,0.55)";
    roundedRect(ctx, x + 8, y + 8, pillW - 16, PILL_HEIGHT - 16, r - 8);
    ctx.stroke();
    // Amount: large, lit from above, on a dark outline.
    const midY = y + PILL_HEIGHT / 2;
    let cursor = x + (pillW - contentW) / 2;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = AMOUNT_FONT;
    ctx.lineJoin = "round";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.strokeText(parts.amount, cursor, midY + 3);
    const amountFill = ctx.createLinearGradient(0, midY - 30, 0, midY + 30);
    amountFill.addColorStop(0, "#ffffff");
    amountFill.addColorStop(0.35, color);
    amountFill.addColorStop(1, color);
    ctx.fillStyle = amountFill;
    ctx.fillText(parts.amount, cursor, midY + 3);
    if (unitW > 0) {
      cursor += amountW + AMOUNT_UNIT_GAP;
      ctx.font = UNIT_FONT;
      if ("letterSpacing" in ctx) ctx.letterSpacing = `${UNIT_LETTER_SPACING_PX}px`;
      ctx.fillStyle = "rgba(239,227,196,0.92)";
      ctx.fillText(parts.unit.toUpperCase(), cursor, midY + 4);
    }
  }
  return canvas;
};
