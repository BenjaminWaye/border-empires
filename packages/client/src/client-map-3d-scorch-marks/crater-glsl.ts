// The Worldbreaker crater, shaded inside the flat scorch-mark decal
// (client-map-3d-scorch-marks.ts). The decal is one quad, but the hole is not
// painted on it: each pixel's view ray is marched down into a crater height
// profile, so the near lip hides the floor, the far wall shows its face and
// the pit shifts as the camera moves. The surface it hits is lit and shadowed
// by the map's sun. While fresh, heat shows through a fine net of cracks in
// the crust, broken up and strongest in the middle -- never a few bold
// strokes, which read as a drawn symbol (owner, 2026-12-25).
//
// Needs hash() and noise() (value noise, salted per mark) in scope.
// Coordinates: `p` is map-aligned (+x east, +y south), 1 at the decal's edge.

export const CRATER_GLSL = /* glsl */ `
const float CRATER_DEPTH = 0.3;
const float CRATER_RIM = 0.05;
const int CRATER_STEPS = 10;
// Towards the map's sun (client-lighting-tuner-settings.ts offsets), x east, y south, z up.
const vec3 CRATER_SUN = vec3(0.109, 0.814, 0.570);

// Distance from the centre, scaled so the broken outline of the rim is at a constant radius.
float craterRadius(vec2 p) {
  return length(p) / (1.0 + 0.34 * (noise(p * 2.3 + 11.0) - 0.5) + 0.2 * (noise(p * 6.0 + 23.0) - 0.5));
}
// The walls and rim alone: what the view and sun rays are tested against, so each step stays cheap.
float craterShape(vec2 p, float r) {
  float wall = smoothstep(0.16, 0.56, r);
  // Slumped ledges down the wall, broken so they never close into rings.
  wall += 0.05 * sin(wall * 19.0 + noise(p * 3.7) * 9.0) * wall * (1.0 - wall) * 4.0;
  float rim = CRATER_RIM * smoothstep(0.42, 0.58, r) * (1.0 - smoothstep(0.58, 0.86, r));
  return -CRATER_DEPTH * (1.0 - wall) + rim;
}
float craterShape(vec2 p) { return craterShape(p, craterRadius(p)); }
// With lumps and fine rubble, for the shading only.
float craterSurface(vec2 p) {
  float r = craterRadius(p);
  return craterShape(p, r) + 0.035 * (noise(p * 9.0 + 5.0) - 0.5) * (1.0 - smoothstep(0.7, 0.95, r)) + 0.02 * (noise(p * 24.0) - 0.5) + 0.008 * (noise(p * 53.0) - 0.5);
}
// 0 on the borders between cells of cooled crust, growing towards their middles.
float craterCrust(vec2 p) {
  vec2 cell = floor(p);
  float nearest = 8.0;
  float second = 8.0;
  for (int j = -1; j <= 1; j += 1) {
    for (int i = -1; i <= 1; i += 1) {
      vec2 c = cell + vec2(float(i), float(j));
      float d = distance(p, c + vec2(hash(c), hash(c + vec2(37.0, 17.0))));
      if (d < nearest) { second = nearest; nearest = d; } else if (d < second) { second = d; }
    }
  }
  return second - nearest;
}
vec4 crater(vec2 p, vec3 toEye, float heat) {
  // Ground outside the hole: earth thrown out in uneven streaks, thinning with distance.
  float r = craterRadius(p);
  float edge = length(p);
  vec2 dir = p / max(edge, 1e-4);
  float streak = noise(dir * 7.0 + 61.0) * 0.6 + noise(dir * 17.0 + 83.0) * 0.4;
  float clods = noise(p * 13.0 + 7.0);
  float reach = mix(0.66, 1.0, smoothstep(0.3, 0.75, streak));
  float cover = 1.0 - smoothstep(reach - 0.2, reach, r + (clods - 0.5) * 0.3);
  float alpha = cover * (1.0 - smoothstep(0.88, 1.0, edge));
  if (alpha <= 0.004) return vec4(0.0);

  // March the view ray from the top of the rim down to the crater's surface.
  vec2 slope = -toEye.xy / max(toEye.z, 0.35);
  float top = CRATER_RIM;
  float stepDown = (CRATER_DEPTH + CRATER_RIM + 0.04) / float(CRATER_STEPS);
  float z = top;
  vec2 at = p;
  float above = 0.0;
  for (int i = 0; i < CRATER_STEPS; i += 1) {
    float gap = z - craterShape(at);
    if (gap <= 0.0) {
      // Back up to where the ray crossed the surface between the last two steps.
      float back = stepDown * (-gap) / max(above - gap, 1e-4);
      z += back;
      at -= slope * back;
      break;
    }
    above = gap;
    z -= stepDown;
    at += slope * stepDown;
  }

  const float E = 0.012;
  float h = craterSurface(at);
  vec3 normal = normalize(vec3(h - craterSurface(at + vec2(E, 0.0)), h - craterSurface(at + vec2(0.0, E)), E));
  // The sun's shadow, cast across the pit by its own rim.
  float lit = 1.0;
  vec2 sunSlope = CRATER_SUN.xy / CRATER_SUN.z;
  float base = craterShape(at);
  for (int i = 1; i <= 4 && base < -0.02; i += 1) {
    float up = 0.08 * float(i);
    lit = min(lit, 1.0 - smoothstep(0.0, 0.04, craterShape(at + sunSlope * up) - base - up));
  }
  float sun = max(dot(normal, CRATER_SUN), 0.0) * lit;
  float depth = clamp(-h / CRATER_DEPTH, 0.0, 1.0);
  float grain = noise(at * 17.0 + 3.0);
  float strata = noise(vec2(h * 60.0, noise(at * 4.0) * 3.0));
  // Linear-space colours: the colorspace pass lifts them. Earth at the rim, burnt rock below.
  vec3 soil = mix(vec3(0.075, 0.05, 0.03), vec3(0.17, 0.12, 0.08), grain);
  vec3 rock = mix(vec3(0.035, 0.028, 0.024), vec3(0.1, 0.078, 0.06), strata * 0.6 + grain * 0.4);
  vec3 color = mix(soil, rock, smoothstep(0.05, 0.45, depth));
  color = mix(color, vec3(0.02, 0.017, 0.016) * (0.6 + grain), smoothstep(0.6, 0.98, depth));
  color *= mix(0.42, 0.16, depth) + sun * 1.25;

  if (heat > 0.0 && depth > 0.3) {
    float centre = 1.0 - smoothstep(0.02, 0.4, craterRadius(at));
    vec2 warped = at * 17.0 + 3.4 * vec2(noise(at * 6.0 + 19.0), noise(at * 6.0 + 71.0));
    float crack = 1.0 - smoothstep(0.0, 0.03 + 0.24 * noise(at * 11.0 + 47.0), craterCrust(warped));
    // Most of the crust has already closed over: heat only shows in patches.
    float patches = smoothstep(0.42, 0.8, noise(at * 9.0 + 29.0) * 0.85 + centre * 0.25);
    float pulse = 0.8 + 0.2 * sin(uTime * 1.7 + noise(at * 5.0) * 12.0);
    float glow = heat * centre * patches * pulse;
    color += mix(vec3(0.5, 0.05, 0.005), vec3(1.0, 0.36, 0.06), crack) * crack * glow;
    // Light the heat throws on the rock round it.
    color += vec3(0.16, 0.03, 0.005) * heat * centre * (0.35 + 0.65 * patches);
  }
  return vec4(color, alpha);
}
`;
