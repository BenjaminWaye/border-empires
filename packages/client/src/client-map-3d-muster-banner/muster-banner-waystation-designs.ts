// The two waystation muster standards (docs/cosmetics.md, "Found in
// waystations"), painted by the cloth shader (muster-banner-cloth-material.ts)
// over the standard livery:
//
//   2 Aether circuit standard: the standard livery with narrower side bands,
//     and a trace of aether circuitry along the hem, glowing cyan-blue, with
//     a pulse running along it. A dark edge keeps it apart from a blue field.
//   3 Warp chevron standard: no side bands; the field is split by a chrome
//     chevron pointing down the cloth like a prow at warp, edged dark, with a
//     glint sweeping across it. Trim, fringe and device are silver thread.
//   4 Void Legion standard (the Void Legion set, set-cosmetics.ts): matte
//     black side bands, each with a cyan light seam where it meets the House
//     field and a circuit trace jogging down it with lit nodes; the hem
//     circuit of design 2; gunmetal trim and fringe; the device in light.
//     The field between the bands keeps the House colour.
//
// The cheap tier, so deliberately simpler than the High-noble standard: no
// regalia geometry, no damask, no pelmet. Neither covers more of the owner's
// colour than the standard livery does (the circuit takes less than the
// narrower bands give back; the chevron far less than the bands it replaces),
// and the cloth's outline, wind and ADVANCE cues are untouched.

/** GLSL helpers; needs bannerFill and the shape constants declared first. */
export const BANNER_WAYSTATION_DESIGN_FUNCTIONS = /* glsl */ `
// Height of the circuit's trace above the hem in one cell: one of two levels.
float bannerCircuitLevel(float cell) {
  return 0.056 + 0.024 * step(0.5, fract(sin(cell * 12.9898) * 43758.5453));
}
// Aether circuitry along the hem: a trace stepping between two levels, and
// in some cells a branch up to a ringed node. x across the cloth and hem
// (distance above the hem) in tile units; w is half the line's width.
float bannerCircuit(float x, float hem, float w) {
  float cellW = 0.075;
  float cx = x / cellW;
  float ci = floor(cx);
  float fx = fract(cx);
  float level = bannerCircuitLevel(ci);
  float trace = bannerFill(abs(hem - level) - w);
  // The riser at the nearer cell edge, between the two cells' levels.
  float edge = fx < 0.5 ? ci : ci + 1.0;
  float a = bannerCircuitLevel(edge - 1.0);
  float b = bannerCircuitLevel(edge);
  float riser = bannerFill(min(fx, 1.0 - fx) * cellW - w) * bannerFill(abs(hem - (a + b) * 0.5) - abs(a - b) * 0.5 - w);
  float branchOn = step(0.35, fract(sin(ci * 47.31) * 9631.7));
  float top = level + 0.05;
  float bx = (fx - 0.5) * cellW;
  float branch = bannerFill(abs(bx) - w * 0.8) * bannerFill(abs(hem - (level + top) * 0.5) - (top - level) * 0.5);
  float node = length(vec2(bx, hem - top));
  float pad = bannerFill(node - (0.008 + w)) - bannerFill(node - max(0.008 - w, 0.0));
  return clamp(max(max(trace, riser), branchOn * max(branch, pad)), 0.0, 1.0);
}
// Warp chevron: a band in a V pointing down the cloth. across = distance from
// the centre line, down = distance below the crossbar, column = the cloth's
// length there; hw is the band's half-width.
float bannerChevron(float across, float down, float column, float hw) {
  float centre = column * 0.78 - across;
  return bannerFill(abs(down - centre) * 0.7071 - hw);
}
`;

/** After the High-noble branch: sets circuit/chevron (and their dark edges) and silver for designs 2 and 3, and the Void Legion bands and light for 4. */
export const BANNER_WAYSTATION_DESIGN_PATCH = /* glsl */ `
  float circuit = 0.0;
  float circuitEdge = 0.0;
  float chevron = 0.0;
  float chevronEdge = 0.0;
  float silver = 0.0;
  // Design 4: the Void Legion standard.
  float voidSet = 0.0;
  float voidLight = 0.0;
  float chevronDown = drop * column;
  float chevronAcross = abs(u - 0.5) * BANNER_WIDTH;
  if (abs(vBannerDesign - 2.0) < 0.5) {
    band = bannerFill(side - BANNER_WIDTH * 0.12);
    seam = bannerFill(abs(side - BANNER_WIDTH * 0.12) - 0.0025) * step(0.45, fract(drop * column / 0.016));
    circuit = bannerCircuit(u * BANNER_WIDTH, hem, 0.0042) * (1.0 - band);
    circuitEdge = clamp(bannerCircuit(u * BANNER_WIDTH, hem, 0.0075) * (1.0 - band) - circuit, 0.0, 1.0);
  } else if (abs(vBannerDesign - 3.0) < 0.5) {
    band = 0.0;
    seam = 0.0;
    silver = 1.0;
    chevron = bannerChevron(chevronAcross, chevronDown, column, 0.016) * (1.0 - trim);
    chevronEdge = clamp(bannerChevron(chevronAcross, chevronDown, column, 0.0205) * (1.0 - trim) - chevron, 0.0, 1.0);
  } else if (abs(vBannerDesign - 4.0) < 0.5) {
    voidSet = 1.0;
    seam = 0.0;
    float bw = BANNER_WIDTH * 0.15;
    band = bannerFill(side - bw);
    // A light seam where the black band meets the House field.
    float edgeLine = bannerFill(abs(side - bw) - 0.0026);
    // A circuit trace running down each black band, jogging between two lanes, with nodes.
    float down4 = drop * column;
    float cell4 = floor(down4 / 0.07);
    float lane = 0.017 + 0.008 * step(0.5, fract(sin(cell4 * 12.9898) * 43758.5453));
    float laneTrace = bannerFill(abs(side - lane) - 0.0022) * band;
    float f4 = fract(down4 / 0.07);
    float laneNext = 0.017 + 0.008 * step(0.5, fract(sin((cell4 + 1.0) * 12.9898) * 43758.5453));
    float jog = bannerFill(abs(f4 - 1.0) * 0.07 - 0.0022) * bannerFill(abs(side - (lane + laneNext) * 0.5) - abs(lane - laneNext) * 0.5 - 0.0022) * band;
    float nodeD = length(vec2(side - lane, (f4 - 0.5) * 0.07));
    float node4 = (bannerFill(nodeD - 0.0065) - bannerFill(nodeD - 0.0035)) * step(0.4, fract(sin(cell4 * 47.31) * 9631.7)) * band;
    circuit = bannerCircuit(u * BANNER_WIDTH, hem, 0.0042) * (1.0 - band);
    circuitEdge = clamp(bannerCircuit(u * BANNER_WIDTH, hem, 0.0075) * (1.0 - band) - circuit, 0.0, 1.0);
    voidLight = clamp(max(max(edgeLine, laneTrace), max(jog, node4)), 0.0, 1.0);
  }
`;

/** After the High-noble glint: the silver thread for the chevron standard (darkened on a light cloth, as the brass is). */
export const BANNER_WAYSTATION_THREAD_PATCH = /* glsl */ `
  thread = mix(thread, vec3(0.8, 0.84, 0.9) * mix(1.0, 0.5, smoothstep(0.3, 0.45, clothLuma)), silver);
  thread = mix(thread, vec3(0.1, 0.11, 0.13), voidSet);
`;

/** After the crest: paints the circuit's glow and the chevron's chrome, and their glow and metal. */
export const BANNER_WAYSTATION_PAINT_PATCH = /* glsl */ `
  {
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.22, max(circuitEdge, chevronEdge));
    float pulse = pow(max(0.0, sin(u * BANNER_WIDTH * 22.0 - uBannerTime * 2.4)), 6.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.72, 1.0), circuit);
    gBannerGlow += circuit * vec3(0.04, 0.42, 0.95) * (0.5 + 0.9 * pulse);
    float sweep = pow(max(0.0, sin((chevronDown * 1.5 - chevronAcross) * 9.0 - uBannerTime * 1.3)), 24.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.84, 0.88, 0.94), vec3(1.0), sweep * 0.8), chevron);
    gBannerGold = max(gBannerGold, max(chevron, silver * max(max(trim, fringe), device * (1.0 - hasCrest))));
    // Void Legion: matte black side bands, cyan seam and circuit light, gunmetal hem and fringe, the device in light.
    float voidBand = band * voidSet * (1.0 - max(trim, fringe));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008, 0.009, 0.012), voidBand);
    float voidDevice = voidSet * device * (1.0 - hasCrest);
    float voidGlowMask = max(voidLight * (1.0 - max(trim, fringe)), voidDevice);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.7, 1.0), voidGlowMask);
    gBannerGlow += voidGlowMask * vec3(0.1, 0.62, 1.0) * (0.7 + 0.6 * pulse);
    gBannerGold = max(gBannerGold, voidSet * max(trim, fringe));
  }
`;
