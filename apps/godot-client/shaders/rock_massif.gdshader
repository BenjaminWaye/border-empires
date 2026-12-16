shader_type spatial;
// Diorama look: sculpted rock, painted (see scripts/rock_massif.gd). Big clean
// planes in a few tones, a light-to-dark run from top to foot, raised edges
// worn pale and hollows dark from the baked sculpt, light in flat tones: warm
// where the sun falls, cool where the sky fills in.
render_mode cull_disabled;

uniform sampler2D shape_tex : filter_linear, repeat_disable;
uniform sampler2D tone_tex : filter_linear, repeat_disable;
uniform sampler2D scan_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2D facet_tex : filter_nearest, repeat_disable;
uniform ivec2 facet_origin;
uniform float facet_cells = 5.0;
uniform float face_vary = 0.0;
uniform sampler2D relief_tex : filter_linear_mipmap_anisotropic, repeat_enable;
uniform float relief_broad = 1.4;
uniform float relief_fine = 0.9;
uniform float fill = 1.0;
uniform vec2 rock_origin;
uniform vec2 rock_size;
uniform float rock_scale = 0.85;
uniform vec3 sun_direction = vec3(-0.6, 0.5, 0.6);

varying vec3 world_pos;
varying vec3 smooth_n;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Whole-number hash; identical to cellHash in tools/rock-facets.mjs, so the
// faces found here are the faces the bake cut.
float cell_hash(ivec2 c, int salt) {
	uint h = (uint(c.x) * 668265261u) ^ (uint(c.y) * 374761393u) ^ (uint(salt) * 2654435769u);
	h = (h ^ (h >> 15u)) * 2246822507u;
	h = (h ^ (h >> 13u)) * 3266489909u;
	h ^= h >> 16u;
	return float(h) / 4294967296.0;
}

// The rock is a net of flat triangles (tools/rock-facets.mjs). Finds the
// triangle under a point given in cells of the corner grid: its facing, a tone
// of its own, and how far the point is from the triangle's nearest side.
vec3 face_at(vec2 fp, out float tone, out float margin) {
	ivec2 base = ivec2(floor(fp - 0.2)) - 1;
	vec4 corner[9];
	vec2 at[9];
	for (int j = 0; j < 3; j++) {
		for (int i = 0; i < 3; i++) {
			ivec2 c = base + ivec2(i, j);
			vec4 v = texelFetch(facet_tex, c - facet_origin, 0);
			corner[j * 3 + i] = v;
			at[j * 3 + i] = vec2(c) + 0.5 + v.rg;
		}
	}
	tone = 0.5;
	margin = 1.0;
	for (int j = 0; j < 2; j++) {
		for (int i = 0; i < 2; i++) {
			int k = j * 3 + i;
			bool near = corner[k].a < 1.5;
			for (int t = 0; t < 2; t++) {
				int ia = (near || t == 0) ? k : k + 1;
				int ib = (near && t == 1) ? k + 4 : ((!near && t == 1) ? k + 4 : k + 1);
				int ic = near ? (t == 0 ? k + 4 : k + 3) : k + 3;
				vec2 a = at[ia];
				vec2 b = at[ib];
				vec2 c = at[ic];
				float area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
				float wb = ((fp.x - a.x) * (c.y - a.y) - (c.x - a.x) * (fp.y - a.y)) / area;
				float wc = ((b.x - a.x) * (fp.y - a.y) - (fp.x - a.x) * (b.y - a.y)) / area;
				float wa = 1.0 - wb - wc;
				if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) {
					continue;
				}
				vec3 pa = vec3(a.x / facet_cells, corner[ia].b * rock_scale, a.y / facet_cells);
				vec3 pb = vec3(b.x / facet_cells, corner[ib].b * rock_scale, b.y / facet_cells);
				vec3 pc = vec3(c.x / facet_cells, corner[ic].b * rock_scale, c.y / facet_cells);
				vec3 n = normalize(cross(pb - pa, pc - pa));
				tone = cell_hash(base + ivec2(i, j), 13 + t);
				margin = abs(area) * min(wa / length(c - b), min(wb / length(c - a), wc / length(b - a)));
				return n.y < 0.0 ? -n : n;
			}
		}
	}
	return vec3(0.0, 1.0, 0.0);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float fbm(vec2 p) {
	return noise(p) * 0.5 + noise(p * 2.03 + 17.0) * 0.3 + noise(p * 4.1 + 41.0) * 0.2;
}

// The baked maps hold 48 points a tile and are drawn far larger than that.
// Plain blending between points leaves stair steps wherever a value is cut
// to a hard edge, so blend along smooth curves instead (four taps).
vec4 smooth_tex(sampler2D tex, vec2 uv) {
	vec2 size = vec2(textureSize(tex, 0));
	vec2 st = uv * size - 0.5;
	vec2 i = floor(st);
	vec2 f = st - i;
	vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
	vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
	vec2 w3 = f * f * f / 6.0;
	vec2 w2 = 1.0 - w0 - w1 - w3;
	vec2 g0 = w0 + w1;
	vec2 g1 = w2 + w3;
	vec2 h0 = (i - 0.5 + w1 / g0) / size;
	vec2 h1 = (i + 1.5 + w3 / g1) / size;
	return (texture(tex, vec2(h0.x, h0.y)) * g0.x + texture(tex, vec2(h1.x, h0.y)) * g1.x) * g0.y
		+ (texture(tex, vec2(h0.x, h1.y)) * g0.x + texture(tex, vec2(h1.x, h1.y)) * g1.x) * g1.y;
}

// One layer of scanned relief bent onto a surface facing n.
vec3 relief(vec3 n, vec3 tri, float scale, float strength) {
	vec3 tx = texture(relief_tex, world_pos.zy * scale).rgb * 2.0 - 1.0;
	vec3 ty = texture(relief_tex, world_pos.xz * scale).rgb * 2.0 - 1.0;
	vec3 tz = texture(relief_tex, world_pos.xy * scale).rgb * 2.0 - 1.0;
	vec3 nx = vec3(tx.xy * strength + n.zy, abs(tx.z) * n.x).zyx;
	vec3 ny = vec3(ty.xy * strength + n.xz, abs(ty.z) * n.y).xzy;
	vec3 nz = vec3(tz.xy * strength + n.xy, abs(tz.z) * n.z);
	return normalize(nx * tri.x + ny * tri.y + nz * tri.z);
}

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	smooth_n = NORMAL;
}

void fragment() {
	vec2 p = world_pos.xz;
	vec2 uv = (p - rock_origin) / rock_size;
	vec4 shape = smooth_tex(shape_tex, uv);
	vec4 tone = smooth_tex(tone_tex, uv);
	vec2 nxz = (shape.rg * 2.0 - 1.0);
	vec3 sculpt_n = normalize(vec3(nxz.x * rock_scale, sqrt(max(0.0, 1.0 - dot(nxz, nxz))), nxz.y * rock_scale));
	float steep = 1.0 - sculpt_n.y;
	float cavity = (shape.b - 0.5) * 2.0;
	// Which way the real surface faces: the sculpt on slopes, the mesh itself
	// on sheer rock, where a map laid flat from above smears.
	vec3 mesh_n = normalize(smooth_n);
	float sheer = smoothstep(0.4, 0.8, steep);
	// Flat faces: find this pixel's own triangle, so a crease between two
	// faces is as sharp as the screen. Within a pixel of a crease, look four
	// times across the pixel so the line is smooth, not a row of steps.
	float rise = world_pos.y - 0.2;
	vec2 fp = p * facet_cells;
	vec2 fdx = dFdx(fp);
	vec2 fdy = dFdy(fp);
	float tone_here;
	float margin;
	vec3 face_n = face_at(fp, tone_here, margin);
	float face_shade = tone_here;
	if (margin < max(length(fdx), length(fdy))) {
		float t1;
		float t2;
		float t3;
		float m;
		face_n += face_at(fp + fdx * 0.375 + fdy * 0.125, t1, m) + face_at(fp - fdx * 0.125 + fdy * 0.375, t2, m) + face_at(fp - fdx * 0.375 - fdy * 0.125, t3, m);
		face_n = normalize(face_n);
		face_shade = (tone_here + t1 + t2 + t3) * 0.25;
	}
	vec3 n = face_n;
	float face_tone = 1.0 + (face_shade - 0.5) * face_vary;
	float trust = 1.0 - 0.85 * sheer;
	vec3 tri = pow(abs(n), vec3(4.0));
	tri /= tri.x + tri.y + tri.z;
	vec3 paint = mix(vec3(0.235, 0.195, 0.15), vec3(0.325, 0.27, 0.195), smoothstep(0.0, 1.5, rise));
	// Broad washes of warmer and cooler stone, and faint beds across the face.
	paint *= mix(vec3(0.95, 0.975, 1.02), vec3(1.05, 1.015, 0.96), smoothstep(0.3, 0.7, fbm(p * 0.5 + 71.0)));
	paint *= 0.97 + 0.05 * smoothstep(0.35, 0.65, fract(world_pos.y * 2.6 + fbm(p * 0.7 + 5.0) * 1.6));
	// Each broken piece and each stratum its own shade.
	paint *= 1.0 + (0.14 * tone.r - 0.07) * trust;
	paint *= 0.97 + 0.06 * shape.a;
	paint *= face_tone;
	paint *= 1.0 - 0.32 * smoothstep(0.1, 0.8, cavity) * mix(1.0, 0.6, sheer);
	paint = mix(paint, vec3(0.56, 0.52, 0.44), smoothstep(0.15, 0.9, -cavity) * 0.2 * trust);
	// The scan's coarsest shadows only, as drawn cracks, laid on from three
	// sides so they keep their scale on a cliff.
	float scan = dot(texture(scan_tex, world_pos.zy * 0.2).rgb * tri.x + texture(scan_tex, world_pos.xz * 0.2).rgb * tri.y + texture(scan_tex, world_pos.xy * 0.2).rgb * tri.z, vec3(0.33));
	float crack = 1.0 - smoothstep(0.16, 0.34, scan);
	// Fine stone grain, so a close view stays crisp.
	float grain = dot(texture(scan_tex, world_pos.zy * 1.1).rgb * tri.x + texture(scan_tex, world_pos.xz * 1.1).rgb * tri.y + texture(scan_tex, world_pos.xy * 1.1).rgb * tri.z, vec3(0.33));
	paint *= clamp(0.86 + grain * 0.55, 0.88, 1.12);
	// The same scanned stone as the loose boulders, at their scale, so the
	// massif is as crisp as they are.
	float fine = dot(texture(scan_tex, world_pos.zy * 3.3).rgb * tri.x + texture(scan_tex, world_pos.xz * 3.3).rgb * tri.y + texture(scan_tex, world_pos.xy * 3.3).rgb * tri.z, vec3(0.33));
	paint *= mix(0.72, 1.15, smoothstep(0.1, 0.5, fine));
	float finest = dot(texture(scan_tex, world_pos.zy * 8.7).rgb * tri.x + texture(scan_tex, world_pos.xz * 8.7).rgb * tri.y + texture(scan_tex, world_pos.xy * 8.7).rgb * tri.z, vec3(0.33));
	paint *= 0.9 + finest * 0.4;
	// Scanned stone relief, laid on from three sides at two sizes: beds and
	// cracks across a face, and fine chips, so a flat face is still stone.
	n = normalize(mix(relief(n, tri, 0.55, relief_broad), relief(n, tri, 2.3, relief_fine), 0.5));
	paint *= 1.0 - 0.22 * crack;
	// The foot of the rock is dusted with the gravel it stands in.
	paint = mix(paint, vec3(dot(paint, vec3(0.33))) * vec3(1.03, 1.0, 0.94) * 0.95, (1.0 - smoothstep(0.0, 0.45, rise)) * 0.55);
	// Rubble lies on ledges low down; grass takes the gentle tops.
	float gentle = 1.0 - smoothstep(0.04, 0.3, steep);
	float rubble = gentle * (1.0 - smoothstep(0.25, 1.0, rise)) * 0.9;
	paint = mix(paint, vec3(0.36, 0.33, 0.27) * (0.9 + 0.2 * noise(p * 6.0)), rubble);
	// Only on ledges and flat tops, never as streaks down a face.
	paint = mix(paint, vec3(0.23, 0.33, 0.11) * (0.85 + 0.3 * noise(p * 9.0)), (1.0 - smoothstep(0.03, 0.13, steep)) * (1.0 - sheer) * smoothstep(0.4, 0.8, rise) * smoothstep(0.3, 0.45, fbm(p * 1.4 + 13.0)) * 0.95);
	// Streaks run down sheer faces.
	float streak = noise(vec2((p.x * 0.8 + p.y * 0.6) * 9.0, world_pos.y * 1.3));
	paint *= 1.0 - 0.0 * streak;
	// The engine lights the rock, once, as it lights the boulders. Painting
	// a second light-to-shade run on top turned shaded faces near black and
	// small bumps into patches. Stone tone brought up to the boulders'.
	paint *= vec3(1.12, 1.0, 0.86);
	float foot = 1.0 - smoothstep(0.0, 0.35, rise);
	paint = mix(paint, vec3(0.5, 0.43, 0.3), foot * foot * 0.3);
	ALBEDO = paint;
	AO = mix(0.8, 1.0, clamp(1.0 - cavity * 1.2, 0.0, 1.0));
	// Shade never falls to black: a little sky light always reaches the rock.
	// Shade is filled by the sky from above and by the pale ground from below,
	// so a shaded face still shows its form.
	EMISSION = paint * (vec3(0.05, 0.055, 0.07) + fill * mix(vec3(0.085, 0.07, 0.05), vec3(0.05, 0.065, 0.09), n.y * 0.5 + 0.5));
	AO_LIGHT_AFFECT = 0.3;
	ROUGHNESS = 0.96;
	SPECULAR = 0.1;
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
}
