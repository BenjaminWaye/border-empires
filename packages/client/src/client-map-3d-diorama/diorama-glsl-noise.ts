// GLSL value-noise helpers shared by the Diorama terrain, water and overlay shaders.
export const DIORAMA_GLSL_NOISE = /* glsl */ `
float dioHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float dioNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = dioHash(i);
  float b = dioHash(i + vec2(1.0, 0.0));
  float c = dioHash(i + vec2(0.0, 1.0));
  float d = dioHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float dioFbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += dioNoise(p) * amp;
    p = p * 2.03 + vec2(17.0, 9.0);
    amp *= 0.5;
  }
  return sum / 0.9375;
}
`;
