// The 2D map's dock-assault troop carrier, top-down, matching the 3D model
// (client-dock-carrier-model.ts). Drawn in tile units with the bow along +y,
// already translated to the carrier and rotated to its heading by the caller.
// Uses only straight paths and rects, never arc(): the canvas tests count
// arc() calls to count marines (client-dock-landing.integration.test.ts).

type Point = readonly [number, number];

const polygon = (ctx: CanvasRenderingContext2D, points: readonly Point[]): void => {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.fill();
};

export const drawDockCarrier2D = (ctx: CanvasRenderingContext2D, attackerColor: string, rampOpen: number, underWay: boolean): void => {
  // Thruster wash astern while sailing: bright at the nozzles, fainter further back.
  if (underWay) {
    for (const side of [-1, 1]) {
      ctx.fillStyle = "rgba(235,248,255,0.55)";
      polygon(ctx, [[side * 0.19 - 0.035, -0.36], [side * 0.19 + 0.035, -0.36], [side * 0.21 + 0.06, -0.6], [side * 0.17 - 0.06, -0.6]]);
      ctx.fillStyle = "rgba(235,248,255,0.25)";
      polygon(ctx, [[side * 0.17 - 0.06, -0.6], [side * 0.21 + 0.06, -0.6], [side * 0.23 + 0.09, -0.85], [side * 0.15 - 0.09, -0.85]]);
    }
  }
  // Keel and bay floor, chamfered corners.
  ctx.fillStyle = "#1e262c";
  polygon(ctx, [[-0.21, -0.35], [0.21, -0.35], [0.25, -0.31], [0.25, 0.28], [0.21, 0.31], [-0.21, 0.31], [-0.25, 0.28], [-0.25, -0.31]]);
  ctx.fillStyle = "#2a333a";
  ctx.fillRect(-0.15, -0.2, 0.3, 0.5);
  // Sponsons with raked bows, raised top plates and attacker light strips.
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#6f7d87";
    polygon(ctx, [[side * 0.155, -0.36], [side * 0.265, -0.34], [side * 0.265, 0.27], [side * 0.23, 0.335], [side * 0.155, 0.31]]);
    ctx.fillStyle = "#9aa7b0";
    ctx.fillRect(side * 0.21 - 0.043, -0.29, 0.086, 0.5);
    ctx.fillStyle = attackerColor;
    ctx.fillRect(side * 0.262 - 0.006, -0.19, 0.012, 0.34);
    ctx.fillRect(side * 0.25 - 0.014, 0.276, 0.028, 0.028);
  }
  // Roof beam and the command tower with its glowing visor.
  ctx.fillStyle = "#5d6b75";
  ctx.fillRect(-0.165, -0.11, 0.33, 0.1);
  ctx.fillStyle = "#4f5c66";
  ctx.fillRect(-0.17, -0.335, 0.34, 0.14);
  ctx.fillStyle = "#2a343b";
  ctx.fillRect(-0.13, -0.325, 0.26, 0.1);
  ctx.fillStyle = "#7fe0ff";
  ctx.fillRect(-0.11, -0.228, 0.22, 0.012);
  // Ramp: hazard-edged, growing out from the bow as it lowers.
  const rampLength = 0.02 + 0.22 * rampOpen;
  ctx.fillStyle = "#e3b326";
  ctx.fillRect(-0.15, 0.3, 0.3, rampLength);
  ctx.fillStyle = "#7b8a94";
  ctx.fillRect(-0.125, 0.3, 0.25, rampLength);
};
