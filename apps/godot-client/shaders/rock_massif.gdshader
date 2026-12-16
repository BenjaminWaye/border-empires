shader_type spatial;
// Diorama look: sculpted rock, painted (see scripts/rock_massif.gd). Big clean
// planes in a few tones, a light-to-dark run from top to foot, raised edges
// worn pale and hollows dark from the baked sculpt, light in flat tones: warm
// where the sun falls, cool where the sky fills in.
render_mode cull_disabled;

uniform sampler2D shape_tex : filter_linear, repeat_disable;
uniform sampler2D tone_tex : filter_linear, repeat_disable;
uniform sampler2D scan_tex : filter_linear_mipmap, repeat_enable;
uniform vec2 rock_origin;
uniform vec2 rock_size;
uniform float rock_scale = 0.85;
uniform vec3 sun_direction = vec3(-0.6, 0.5, 0.6);

varying vec3 world_pos;
varying vec3 smooth_n;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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
	// The sculpt map carries every rib the erosion cut; in the sun those ribs
	// turn into pale wisps across a shaded face. The mesh's own facing leads.
	vec3 n = normalize(mix(sculpt_n, mesh_n, max(sheer * 0.8, 0.3)));
	// Cut planes: the surface direction snaps to a few facings, so a slope
	// lights as flat faces that meet in creases instead of one soft curve.
	// The snap is eased over a narrow band so the crease is a clean line, not
	// a ragged row of pixels.
	vec3 scaled = n * 2.1 + 0.5;
	vec3 snapped = floor(scaled) + smoothstep(0.3, 0.7, fract(scaled));
	vec3 cut = normalize((snapped - 0.5) / 2.1 + vec3(0.0, 0.08, 0.0));
	n = normalize(mix(n, cut, 0.7));
	float trust = 1.0 - 0.85 * sheer;
	vec3 tri = pow(abs(n), vec3(4.0));
	tri /= tri.x + tri.y + tri.z;
	// Height above the foot, from the surface itself.
	float rise = world_pos.y - 0.2;
	vec3 paint = mix(vec3(0.235, 0.195, 0.15), vec3(0.325, 0.27, 0.195), smoothstep(0.0, 1.5, rise));
	// Broad washes of warmer and cooler stone, and faint beds across the face.
	paint *= mix(vec3(0.95, 0.975, 1.02), vec3(1.05, 1.015, 0.96), smoothstep(0.3, 0.7, fbm(p * 0.5 + 71.0)));
	paint *= 0.97 + 0.05 * smoothstep(0.35, 0.65, fract(world_pos.y * 2.6 + fbm(p * 0.7 + 5.0) * 1.6));
	// Each broken piece and each stratum its own shade.
	paint *= 1.0 + (0.14 * tone.r - 0.07) * trust;
	paint *= 0.97 + 0.06 * shape.a;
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
	// The same grain as relief: chips and pits that catch the light up close.
	vec3 e = vec3(0.025, 0.0, 0.0);
	vec3 q1 = world_pos + e.xyy;
	vec3 q2 = world_pos + e.yxy;
	vec3 q3 = world_pos + e.yyx;
	float g1 = dot(texture(scan_tex, q1.zy * 1.1).rgb * tri.x + texture(scan_tex, q1.xz * 1.1).rgb * tri.y + texture(scan_tex, q1.xy * 1.1).rgb * tri.z, vec3(0.33));
	float g2 = dot(texture(scan_tex, q2.zy * 1.1).rgb * tri.x + texture(scan_tex, q2.xz * 1.1).rgb * tri.y + texture(scan_tex, q2.xy * 1.1).rgb * tri.z, vec3(0.33));
	float g3 = dot(texture(scan_tex, q3.zy * 1.1).rgb * tri.x + texture(scan_tex, q3.xz * 1.1).rgb * tri.y + texture(scan_tex, q3.xy * 1.1).rgb * tri.z, vec3(0.33));
	n = normalize(n + vec3(grain - g1, grain - g2, grain - g3) * 1.1);
	// The fine stone layer as relief too: small crisp chips that catch the
	// light, so the face is as sharp as the boulders at its foot.
	vec3 across = dFdx(world_pos);
	vec3 down = dFdy(world_pos);
	n = normalize(n - (across * dFdx(fine) / max(dot(across, across), 1e-8) + down * dFdy(fine) / max(dot(down, down), 1e-8)) * 0.007);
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
	EMISSION = paint * vec3(0.05, 0.055, 0.07);
	AO_LIGHT_AFFECT = 0.3;
	ROUGHNESS = 0.96;
	SPECULAR = 0.1;
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
}
