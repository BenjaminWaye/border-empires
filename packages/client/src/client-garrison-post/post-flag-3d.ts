import { DoubleSide, PlaneGeometry, InstancedBufferAttribute, ShaderMaterial } from "three";
import {
  CREST_ATLAS_COLUMNS, CREST_ATLAS_ROWS, sharedBannerCrestAtlas
} from "../client-map-3d-muster-banner/muster-banner-crest-atlas.js";

// All flags use the same atlas as muster banners. Only the crest index and
// cloth colour vary per tile. The atlas belongs to the shared banner renderer.
export function postFlagGeometry(capacity: number) {
  const geometry = new PlaneGeometry(0.055, 0.036).translate(0.029, 0.116, -0.019);
  const indices = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  geometry.setAttribute("postCrest", indices);
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { atlas: { value: sharedBannerCrestAtlas().texture } },
    vertexShader: `
      attribute float postCrest;
      varying vec2 flagUv;
      varying vec3 cloth;
      varying float crest;
      void main() {
        flagUv = uv;
        cloth = instanceColor;
        crest = postCrest;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec2 flagUv;
      varying vec3 cloth;
      varying float crest;
      void main() {
        vec2 p = (flagUv - 0.5) * vec2(55.0 / 36.0, 1.0);
        if (!gl_FrontFacing) p.x = -p.x;
        const vec2 grid = vec2(${CREST_ATLAS_COLUMNS}.0, ${CREST_ATLAS_ROWS}.0);
        float index = max(0.0, crest - 1.0);
        vec2 cell = vec2(mod(index, grid.x), grid.y - 1.0 - floor(index / grid.x));
        vec3 mask = texture2D(atlas, (cell + clamp(p + 0.5, 0.01, 0.99)) / grid).rgb;
        float mark = mask.r;
        float edge = mask.g;
        if (crest < 0.5 || mask.b < 0.5) {
          float h = p.y + abs(p.x) * 0.62;
          float d = max(abs(p.x) - 0.37, abs(abs(h - 0.12) - 0.13) - 0.055);
          mark = 1.0 - smoothstep(-0.02, 0.02, d);
          edge = 1.0 - smoothstep(0.01, 0.06, d);
        }
        vec3 base = mix(cloth, vec3(0.012, 0.018, 0.03), edge);
        gl_FragColor = vec4(mix(base, vec3(1.0, 0.72, 0.26), mark), 1.0);
        #include <colorspace_fragment>
      }`
  });
  return { geometry, indices, material };
}
