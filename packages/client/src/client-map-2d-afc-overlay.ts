import { AFC_DEPLOYED_POSE, type AfcDeploymentPose } from "./client-afc-join-drop/client-afc-join-drop-timeline.js";
import type { Tile } from "./client-types.js";
import { drawIndustrialToolingModule2D } from "./client-industrial-tooling-module/client-map-2d-industrial-tooling-module.js";
import { AFC_DELIVERY_2D_PULSE_MS, type AfcModuleLanding2D } from "./client-afc-module-delivery/client-afc-module-delivery-detect.js";
import { drawAfcModuleDescent2D } from "./client-afc-module-delivery/client-map-2d-afc-module-descent.js";

/**
 * 2D (non-3D-renderer) Automated Fabrication Complex (AFC) overlay — the
 * sibling of drawWaystation2D (client-map-2d-waystation-overlay.ts), kept
 * in its own file so the oversized 2D render loops only need one call site.
 *
 * The true-3D renderer (client-map-3d-fabrication-complex.ts) shows a full
 * procedural reactor spanning 9 tiles with 8 individually-modeled docking
 * sockets for each Module a player has commissioned. The 2D canvas path has
 * no equivalent per-instance 3D asset system, so this draws a single,
 * simpler glyph on the AFC's own tile only: a brass-rimmed octagonal
 * reactor housing with a pulsing cyan aether core, distinct from a town's
 * plain circular silhouette. Industrial Tooling adds a small gantry symbol;
 * other modules keep the shared glyph — matching the established precedent
 * (see the Barbarian/"the Bleed" changelog) that the 2D fallback may be
 * visually simpler than 3D as long as that's stated plainly.
 *
 * Module landing: `landings` (state.afcModuleLandings) is the 2D counterpart
 * of client-map-3d-afc-module-delivery-fx.ts. Until touchdown a sealed crate
 * comes down on the AFC and the module's own glyph stays off; then the
 * reactor core and a brass ring flare briefly.
 */
export const drawAfc2D = (
  ctx: CanvasRenderingContext2D,
  tile: Pick<Tile, "x" | "y" | "afc">,
  px: number,
  py: number,
  size: number,
  nowMs: number,
  landings: readonly AfcModuleLanding2D[] = [],
  deployment: AfcDeploymentPose = AFC_DEPLOYED_POSE
): void => {
  const afc = tile.afc;
  if (!afc) return;
  const cx = px + size / 2;
  const cy = py + size / 2;
  const phase = ((tile.x * 41_777) ^ (tile.y * 29_989)) % 1000 / 1000;
  const pulsePhase = 0.5 + 0.5 * Math.sin(nowMs / 320 + phase * Math.PI * 2);

  const landed = landings.filter((landing) => landing.landsAt <= nowMs).at(-1);
  const deliveryT = landed ? (nowMs - landed.landsAt) / AFC_DELIVERY_2D_PULSE_MS : 1;
  const deliveryActive = deliveryT >= 0 && deliveryT < 1;
  const deliveryBoost = deliveryActive ? 1 - deliveryT : 0;

  ctx.save();
  // Shadow footprint.
  ctx.fillStyle = "rgba(20, 14, 6, 0.34)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.32, size * 0.3, size * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  const octagon = (radius: number): void => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI / 4) * i + Math.PI / 8;
      const px2 = cx + Math.cos(angle) * radius;
      const py2 = cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
    }
    ctx.closePath();
  };

  // Eight readable service bays and paired conduits echo the 3D silhouette.
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const radius = size * (0.22 + 0.205 * deployment.bays);
    const bx = cx + dx * radius;
    const by = cy + dy * radius;
    ctx.strokeStyle = "#424c56";
    ctx.lineWidth = Math.max(1, size * 0.035);
    ctx.beginPath();
    ctx.moveTo(cx + dx * size * 0.26, cy + dy * size * 0.26);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.fillStyle = "#1b242d";
    ctx.strokeStyle = "#b99760";
    ctx.lineWidth = Math.max(0.75, size * 0.012);
    ctx.beginPath();
    ctx.arc(bx, by, size * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Four stabilizer feet sit between the service bays in the top-down view.
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 8 + i * Math.PI / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const fold = 1 - deployment.arms;
    const kneeX = dx * (0.345 - 0.05 * fold) - dy * 0.04 * fold;
    const kneeY = dy * (0.345 - 0.05 * fold) + dx * 0.04 * fold;
    const footX = dx * (0.41 - 0.16 * fold) - dy * 0.13 * fold;
    const footY = dy * (0.41 - 0.16 * fold) + dx * 0.13 * fold;
    ctx.strokeStyle = "#63717b";
    ctx.lineWidth = Math.max(1, size * 0.035);
    ctx.beginPath();
    ctx.moveTo(cx + dx * size * 0.25, cy + dy * size * 0.25);
    ctx.lineTo(cx + kneeX * size, cy + kneeY * size);
    ctx.lineTo(cx + footX * size, cy + footY * size);
    ctx.stroke();
    // A cooler armoured shin, side actuator and small knee encoder.
    if (size >= 24) {
      const shinX = footX - kneeX;
      const shinY = footY - kneeY;
      ctx.strokeStyle = "#70848e";
      ctx.lineWidth = Math.max(1, size * 0.025);
      ctx.beginPath();
      ctx.moveTo(cx + kneeX * size, cy + kneeY * size);
      ctx.lineTo(cx + (kneeX + shinX * 0.77) * size, cy + (kneeY + shinY * 0.77) * size);
      ctx.stroke();
      ctx.strokeStyle = afc.status === "active" ? "#37bcd6" : "#63717b";
      ctx.lineWidth = Math.max(0.7, size * 0.009);
      ctx.beginPath();
      ctx.arc(cx + (kneeX + shinX * 0.15) * size, cy + (kneeY + shinY * 0.15) * size, size * 0.017, angle, angle + Math.PI * 1.5);
      ctx.stroke();
    }
    ctx.fillStyle = "#b99760";
    ctx.beginPath();
    ctx.arc(cx + footX * size, cy + footY * size, size * 0.025, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blackened-iron reactor housing.
  ctx.fillStyle = "#23262b";
  octagon(size * 0.34);
  ctx.fill();

  // A narrow inner highlight gives the casing a machined bevel at map scale.
  ctx.strokeStyle = "#52616c";
  ctx.lineWidth = Math.max(0.75, size * 0.012);
  octagon(size * 0.312);
  ctx.stroke();

  // Aged-brass rim.
  ctx.strokeStyle = "#b08a45";
  ctx.lineWidth = Math.max(1, size * 0.035);
  octagon(size * 0.34);
  ctx.stroke();

  // Inner brass ring marking the module-socket band.
  ctx.strokeStyle = "rgba(176, 138, 69, 0.6)";
  ctx.lineWidth = Math.max(1, size * 0.02);
  octagon(size * 0.22);
  ctx.stroke();

  // Radial braces, inset cooling slots and fasteners articulate the housing.
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + Math.PI / 8;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    ctx.strokeStyle = "#63717b";
    ctx.lineWidth = Math.max(1, size * 0.025);
    ctx.beginPath();
    ctx.moveTo(cx + dx * size * 0.14, cy + dy * size * 0.14);
    ctx.lineTo(cx + dx * size * 0.28, cy + dy * size * 0.28);
    ctx.stroke();
    ctx.fillStyle = "#d0af75";
    ctx.beginPath();
    ctx.arc(cx + dx * size * 0.295, cy + dy * size * 0.295, size * 0.012, 0, Math.PI * 2);
    ctx.fill();
  }

  // Containment gimbals echo the mechanism visible inside the 3D chamber.
  ctx.strokeStyle = "#a68a59";
  ctx.lineWidth = Math.max(0.75, size * 0.012);
  for (const tilt of [-0.6, 0.6]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, size * 0.15, size * 0.09, tilt, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Central aether core, breathing cyan while active.
  const active = afc.status === "active";
  const coreColor = active ? `rgba(96, 224, 255, ${0.75 + pulsePhase * 0.25})` : "rgba(120, 150, 160, 0.6)";
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(cx, cy, size * (active ? 0.09 + pulsePhase * 0.015 : 0.07), 0, Math.PI * 2);
  ctx.fill();
  if (active) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = `rgba(96, 224, 255, ${0.16 + pulsePhase * 0.12})`;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (deliveryActive) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = `rgba(255, 214, 140, ${0.5 * deliveryBoost})`;
    ctx.beginPath();
    ctx.arc(cx, cy, size * (0.12 + 0.2 * deliveryBoost), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 190, 90, ${0.8 * deliveryBoost})`;
    ctx.lineWidth = Math.max(1, size * 0.03);
    ctx.beginPath();
    ctx.arc(cx, cy, size * (0.34 + 0.3 * deliveryT), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  const toolingInAir = landings.some((landing) => landing.techId === "trade" && landing.landsAt > nowMs);
  if (deployment.bays > 0.3 && !toolingInAir) drawIndustrialToolingModule2D(ctx, afc, cx, cy - size * 0.15 * (1 - deployment.bays), size);
  for (const landing of landings) drawAfcModuleDescent2D(ctx, cx, cy, size, nowMs - landing.landsAt);
  ctx.restore();
};
