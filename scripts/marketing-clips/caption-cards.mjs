// Caption cards for the clips, as standalone HTML pages that build-clip.mjs
// screenshots with a transparent background and lays over the video. Text
// comes from the activity feed and contains player-chosen House names, so
// everything is escaped. Safe zones: TikTok and Reels cover roughly the
// bottom fifth (caption, buttons) and the right edge (like/share column), so
// text sits in the upper and middle bands and stops short of the right edge.

const escapeHtml = (text) =>
  String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** CSS size of the card page; screenshots are taken at 2x for 1080x1920. */
export const CARD = Object.freeze({ width: 540, height: 960, scale: 2 });

const page = (body) => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${CARD.width}px; height: ${CARD.height}px; background: transparent; overflow: hidden; }
  body { position: relative; font-family: Georgia, "Times New Roman", serif; color: #f4ead2; }
  .band { position: absolute; left: 0; right: 0; padding: 22px 64px 22px 28px; }
  .top { top: 0; padding-top: 72px; background: linear-gradient(rgba(10,8,6,0.88), rgba(10,8,6,0.7) 70%, rgba(10,8,6,0)); }
  .mid { top: 470px; background: linear-gradient(rgba(10,8,6,0), rgba(10,8,6,0.82) 22%, rgba(10,8,6,0.82) 78%, rgba(10,8,6,0)); padding-top: 34px; padding-bottom: 34px; }
  .label { font-family: ui-monospace, Menlo, monospace; font-size: 15px; letter-spacing: 0.18em; text-transform: uppercase; color: #d9b45a; margin: 0 0 10px; }
  .headline { font-variant: small-caps; font-size: 40px; line-height: 1.08; color: #f0c867; margin: 0 0 12px; text-shadow: 0 2px 6px rgba(0,0,0,0.6); }
  .text { font-size: 25px; line-height: 1.3; margin: 0; text-shadow: 0 2px 4px rgba(0,0,0,0.7); }
  .full { position: absolute; inset: 0; background: rgba(10,8,6,0.72); display: flex; flex-direction: column; justify-content: center; padding: 0 64px 120px 28px; }
  .title { font-variant: small-caps; font-size: 58px; line-height: 1; color: #f0c867; margin: 0 0 18px; }
  .cta { font-size: 28px; margin: 0 0 8px; }
  .url { font-family: ui-monospace, Menlo, monospace; font-size: 22px; color: #d9b45a; margin: 0; }
  .list { list-style: none; padding: 0; margin: 0 0 34px; font-size: 24px; line-height: 1.45; }
  .list .rank { font-family: ui-monospace, Menlo, monospace; color: #d9b45a; margin-right: 10px; }
  .upper { top: 230px; background: linear-gradient(rgba(10,8,6,0), rgba(10,8,6,0.82) 12%, rgba(10,8,6,0.82) 88%, rgba(10,8,6,0)); padding-top: 34px; padding-bottom: 34px; }
  .item { margin: 0 0 18px; }
  .item .headline { font-size: 30px; margin: 0 0 4px; }
  .item .text { font-size: 22px; }
</style></head><body>${body}</body></html>`;

/** Label over the timelapse, which opens the clip: the borders moving are the hook. */
export const timelapseCard = ({ label, headline }) =>
  page(`<div class="band top">
    <p class="label">${escapeHtml(label)}</p>
    <p class="headline">${escapeHtml(headline)}</p>
  </div>`);

/** Caption over one battle's push-in. */
export const battleCard = ({ label, headline, text }) =>
  page(`<div class="band mid">
    <p class="label">${escapeHtml(label)}</p>
    <p class="headline">${escapeHtml(headline)}</p>
    <p class="text">${escapeHtml(text)}</p>
  </div>`);

/** The update's stories that have no place on the map to film, read over the map. */
// Starts higher than a battle caption: two stories of three or four lines each must end above the bottom fifth.
export const headlinesCard = ({ label, stories }) =>
  page(`<div class="band upper">
    <p class="label">${escapeHtml(label)}</p>
    ${stories.map((story) => `<div class="item"><p class="headline">${escapeHtml(story.headline)}</p><p class="text">${escapeHtml(story.text)}</p></div>`).join("")}
  </div>`);

/** Closing card: the game's name, the Sector's top Houses when known, and where to play. */
export const outroCard = ({ title, cta, url, standingsLabel, standings = [] }) =>
  page(`<div class="full">
    ${standings.length > 0 ? `<p class="label">${escapeHtml(standingsLabel ?? "Standings")}</p>
    <ol class="list">${standings.map((entry) => `<li><span class="rank">${escapeHtml(entry.rank)}.</span>${escapeHtml(entry.name)}</li>`).join("")}</ol>` : ""}
    <p class="title">${escapeHtml(title)}</p>
    <p class="cta">${escapeHtml(cta)}</p>
    <p class="url">${escapeHtml(url)}</p>
  </div>`);

/** "24 hours of war" only when the frames really span about a day; otherwise the real span. */
export const spanLabel = (firstAt, lastAt) => {
  const hours = Math.max(0, (lastAt - firstAt) / 3_600_000);
  if (hours >= 20) return "24 hours of war";
  if (hours >= 1.5) return `${Math.round(hours)} hours of war`;
  return `${Math.max(1, Math.round(hours * 60))} minutes of war`;
};
