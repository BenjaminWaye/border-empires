shader_type spatial;
render_mode cull_disabled;
// Relic banner cloth (client-map-3d-muster-banner/muster-banner-cloth-material.ts,
// standard livery, no House crest): every vertex is placed from its (u, v), the
// wind is three travelling waves, the livery is painted over the owner's colour.
uniform vec3 owner_color : source_color = vec3(0.6);
uniform vec3 trim_color : source_color = vec3(0.847, 0.69, 0.4);
uniform vec3 band_color : source_color = vec3(0.925, 0.89, 0.8);
uniform vec2 wind = vec2(0.0, 0.8);
const float TOP_Y = 0.968;
const float CLOTH_Z = 0.022;
const float WIDTH = 0.3;
const float HEIGHT = 0.56;
const float TAIL = 0.16;
const float FRINGE = 0.026;
const float FRINGE_PITCH = 0.008;
varying vec2 vuv;
varying float vfold;

float column_length(float u) {
	return HEIGHT * (1.0 - TAIL * abs(2.0 * u - 1.0));
}
float gust_at(float t) {
	return 0.78 + 0.22 * sin(t * 0.61) * sin(t * 0.23 + 1.3);
}
vec3 banner_point(vec2 uv, float t, float gust) {
	float u = uv.x;
	float drop = 1.0 - uv.y;
	float x = (u - 0.5) * WIDTH;
	float y = TOP_Y - drop * column_length(u);
	float reach = drop * (0.25 + 0.75 * drop);
	float w1 = sin(drop * 6.5 - t * 3.4 + u * 2.2);
	float w2 = sin(u * 8.0 + drop * 4.5 - t * 5.3 + 1.3);
	float w3 = sin(u * 15.0 - drop * 11.0 - t * 8.7);
	float z = ((w1 * 0.045 + w2 * 0.016 + w3 * 0.005) * gust + 0.07) * reach;
	float swing = reach * (0.028 * gust + 0.014 * sin(t * 1.3 + 0.7));
	x += swing;
	y += abs(swing) * 0.35 + w2 * 0.004 * reach;
	return vec3(x, y, CLOTH_Z + z);
}
float fill(float d) {
	float aa = max(fwidth(d), 1e-4);
	return 1.0 - smoothstep(-aa, aa, d);
}
float cog(vec2 p) {
	float r = length(p);
	float teeth = smoothstep(-0.25, 0.25, sin(atan(p.y, p.x) * 8.0));
	float outer = fill(r - (0.46 + 0.1 * teeth));
	float hole = fill(r - 0.27);
	float hub = fill(r - 0.12);
	return clamp(outer - hole + hub, 0.0, 1.0);
}

void vertex() {
	float t = TIME * wind.y + wind.x * 6.2831853;
	float g = gust_at(t);
	vec2 e = vec2(0.008, 0.0);
	vec3 du = banner_point(UV + e.xy, t, g) - banner_point(UV - e.xy, t, g);
	vec3 dv = banner_point(UV + e.yx, t, g) - banner_point(UV - e.yx, t, g);
	NORMAL = normalize(cross(du, dv));
	VERTEX = banner_point(UV, t, g);
	vuv = UV;
	float drop = 1.0 - UV.y;
	vfold = clamp((VERTEX.z - CLOTH_Z - 0.07 * drop * (0.25 + 0.75 * drop)) / 0.045, -1.0, 1.0);
}

void fragment() {
	float u = vuv.x;
	float drop = 1.0 - vuv.y;
	float column = column_length(u);
	float side = min(u, 1.0 - u) * WIDTH;
	float hem = (1.0 - drop) * column;
	float strand_at = u * WIDTH / FRINGE_PITCH;
	float strand_len = FRINGE * (0.72 + 0.28 * fract(sin(floor(strand_at) * 91.7) * 43758.5));
	float fringe = 1.0 - step(strand_len, hem);
	if (fringe > 0.5 && abs(fract(strand_at) - 0.5) > 0.3) {
		discard;
	}
	float band = fill(side - WIDTH * 0.15);
	float trim = max(fill(hem - FRINGE - 0.012), fill(side - 0.008));
	float seam = fill(abs(side - WIDTH * 0.15) - 0.0025) * step(0.45, fract(drop * column / 0.016));
	vec2 cog_p = vec2((u - 0.5) * WIDTH, (0.42 - drop) * column) / (WIDTH * 0.5);
	float device = cog(cog_p / 0.8);
	float outline = clamp(cog(cog_p / 0.92) - device, 0.0, 1.0);
	float shade = 0.84 + 0.16 * (vfold * 0.5 + 0.5);
	float luma = dot(owner_color, vec3(0.2126, 0.7152, 0.0722));
	vec3 thread = trim_color * mix(1.0, 0.4, smoothstep(0.3, 0.45, luma));
	vec3 c = owner_color;
	c = mix(c, band_color, band);
	c = mix(c, c * 0.45, outline);
	c = mix(c, thread * 0.7, seam);
	c = mix(c, thread, max(max(trim, device), fringe));
	ALBEDO = c * shade;
	ROUGHNESS = 0.8;
}
