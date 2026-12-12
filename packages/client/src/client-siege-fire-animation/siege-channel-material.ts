import { MeshBasicMaterial } from "three";

// The Siege Tower's captive cyan channel while it charges and discharges.
// Wraps the shared district glow material (same flicker and dormant dimming)
// and adds a per-instance `siegeCharge` = [intensity, packet phase]: bright
// packets race along the channel's local +z toward the forked muzzle and the
// strips swell as the intensity climbs. Intensity 0 renders exactly like the
// plain glow, so idle towers are unchanged and only firing instances need
// their attribute written.

/** Packet spacing along the channel, in model units (~3 packets on the rails). */
const PACKET_WAVENUMBER = 60;
/** How far the thin channel strips swell outward per unit of charge, so the surge reads at map distance. */
const CHANNEL_SWELL = 0.005;

export const createSiegeChannelMaterial = (glow: MeshBasicMaterial): MeshBasicMaterial => {
  const material = new MeshBasicMaterial({ toneMapped: false, vertexColors: true });
  const baseKey = glow.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    glow.onBeforeCompile.call(material, shader, renderer);
    shader.vertexShader = "attribute vec2 siegeCharge;\nvarying vec2 vSiegeCharge;\nvarying float vSiegeZ;\n" + shader.vertexShader
      .replace("#include <project_vertex>", `vSiegeCharge = siegeCharge; vSiegeZ = position.z;
transformed += normal * min(siegeCharge.x, 3.0) * ${CHANNEL_SWELL.toFixed(4)};
#include <project_vertex>`);
    shader.fragmentShader = "varying vec2 vSiegeCharge;\nvarying float vSiegeZ;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
float siegePacket = pow(max(0.0, sin(vSiegeZ * ${PACKET_WAVENUMBER.toFixed(1)} - vSiegeCharge.y)), 6.0);
float siegeSurge = vSiegeCharge.x * (0.6 + 2.0 * siegePacket);
diffuseColor.rgb = diffuseColor.rgb * (1.0 + siegeSurge) + vec3(0.12 * siegeSurge);`);
  };
  material.customProgramCacheKey = () => `${baseKey}-siege-channel`;
  return material;
};
