class_name BldxPodDraw
extends RefCounted
## Row M34: draws one parts delivery per frame, ported from
## client-map-3d-construction-pod-fx.ts (the pod: brass frame, four steel walls
## hinged at the base, the beacon on the lid; the AFC printing it; its shadow;
## the touchdown) and -drone-draw.ts (the courier drone: a blackened-steel hull
## on four brass arms ending in ducted fans, a cyan belly light, nav lights, the
## winch line, a shadow, and over the site a landing light and rotor-wash dust).

const CYAN := Color(0.31, 0.85, 1.0)
const HOT_CYAN := Color(0.75, 0.97, 1.0)
const ROTOR_BLUR := Color(0.62, 0.9, 1.0)
const NAV_FRONT := Color(1.0, 0.95, 0.85)
const NAV_REAR := Color(1.0, 0.25, 0.15)
const LANDING_LIGHT := Color(0.4, 0.85, 1.0)
const CROWN := Color(0.75, 0.97, 1.0)
const ROTORS := 4
const ROTOR_REACH := 0.17
const BLADES := 2
const SPIN_PER_MS := 0.047
const WASH_DUST := 14
## Pod frame parts, pod-local (bottom centre at the origin): [x, y, z, sx, sy, sz].
const FRAME := [
	[0.0, 0.008, 0.0, 0.19, 0.016, 0.19],
	[0.0, 0.132, 0.0, 0.19, 0.016, 0.19],
	[-0.084, 0.07, -0.084, 0.022, 0.108, 0.022],
	[0.084, 0.07, -0.084, 0.022, 0.108, 0.022],
	[0.084, 0.07, 0.084, 0.022, 0.108, 0.022],
	[-0.084, 0.07, 0.084, 0.022, 0.108, 0.022],
]


static func _basis(rot: Basis, scale: Vector3) -> Basis:
	return rot * Basis.from_scale(scale)


## The pod, at `age` ms into delivery `plan`; `since` is the age past touchdown.
static func pod(layers: BldxPodLayers, land: Vector3, plan: BldxPodFlight, seed_: float, age: float, since: float) -> void:
	var at := plan.pod_position(age)
	var printed := plan.pod_printed(age)
	var squash := 0.08 * BldxPodFlight.bump(since / 160.0)
	var tilt := Basis.from_euler(Vector3(plan.pod_swing(age), plan.heading, 0.0), EULER_ORDER_YXZ)
	var pod_xf := Transform3D(_basis(tilt, Vector3(1.0 + 0.4 * squash, (1.0 - squash) * printed, 1.0 + 0.4 * squash)), land + at)
	# Unpacking waits for the line to let go of the lid.
	var lid_off := BldxPodFlight.win(since, 200.0, 280.0)
	var posts_down := BldxPodFlight.smooth(BldxPodFlight.win(since, 460.0, 260.0))
	var collapse := BldxPodFlight.smooth(BldxPodFlight.win(since, 720.0, 320.0))
	for part in FRAME.size():
		var f: Array = FRAME[part]
		var py: float = f[1]
		var k := 1.0
		var ky := 1.0
		var rot := Basis.IDENTITY
		if part == 1:  # the lid pops off, spinning, and shrinks away
			py += 0.17 * BldxPodFlight.ease_out_cubic(lid_off)
			rot = Basis(Vector3.UP, 1.3 * lid_off)
			k = 1.0 - BldxPodFlight.smooth(BldxPodFlight.win(since, 320.0, 180.0))
		elif part >= 2:  # corner posts retract into the base
			ky = 1.0 - posts_down
			py = BldxPodLayers.PLATE + float(f[4]) * ky / 2.0
		else:
			k = 1.0 - collapse
		if k <= 0.0 or ky <= 0.0:
			continue
		var local := Transform3D(_basis(rot, Vector3(float(f[3]) * k, float(f[4]) * ky * (1.0 if part == 0 else k), float(f[5]) * k)), Vector3(f[0], py, f[2]))
		layers.put("frame", pod_xf * local)
	var open := 1.52 * BldxPodFlight.ease_out_back(BldxPodFlight.win(since, 260.0, 380.0))
	var panel_scale := 1.0 - collapse
	if panel_scale > 0.0:
		for j in 4:
			var hinge := Transform3D(Basis(Vector3.UP, j * PI / 2.0), Vector3.ZERO)
			var local := Transform3D(Basis(Vector3.RIGHT, open) * Basis.from_scale(Vector3.ONE * panel_scale), Vector3(0, BldxPodLayers.PLATE, BldxPodLayers.POD_HALF - BldxPodLayers.PANEL_THICKNESS / 2.0))
			layers.put("panel", pod_xf * hinge * local * Transform3D(Basis.IDENTITY, Vector3(0, BldxPodLayers.PANEL_HEIGHT / 2.0, 0)))  # hinged at its bottom edge
	if fmod(age + seed_, 480.0) < 170.0 and since < 200.0 and printed > 0.98:
		layers.put("beacon", pod_xf * Transform3D(Basis.IDENTITY, Vector3(0, BldxPodLayers.POD_HEIGHT + 0.008, 0)))


## Around the pod: the AFC printing it, its shadow, and the touchdown.
static func pod_effects(layers: BldxPodLayers, land: Vector3, plan: BldxPodFlight, age: float, since: float) -> void:
	var printed := plan.pod_printed(age)
	var since_hoist := age - plan.hoist_at
	var afc := land + Vector3(plan.from_x, 0.0, plan.from_z)
	# Fabrication: the chamber's core flares as the pod is printed, a scan ring climbing it, fading as the winch draws it out.
	var flare := 0.15 + 0.5 * printed if since_hoist < 0.0 else 0.65 * (1.0 - BldxPodFlight.win(since_hoist, 0.0, 360.0))
	layers.put_at("puff", afc + Vector3(0, 0.46, 0), 0.1 + 0.06 * printed, CYAN, flare)
	if since_hoist < 0.0:
		layers.put_at("ring", afc + Vector3(0, BldxPodFlight.CHAMBER_Y + printed * BldxPodLayers.POD_HEIGHT, 0), BldxPodLayers.POD_HALF * 1.6, HOT_CYAN, 0.9 * minf(1.0, printed * 8.0))
	# The pod's own small shadow, once it is out from under the AFC.
	var at := plan.pod_position(age)
	var clear_of_afc := minf(1.0, Vector2(at.x - plan.from_x, at.z - plan.from_z).length() / 1.1)
	var shadow := 0.5 * maxf(0.0, 1.0 - at.y / 2.4) * clear_of_afc * (1.0 - BldxPodFlight.smooth(BldxPodFlight.win(since, 720.0, 300.0)))
	layers.put_at("shadow", land + Vector3(at.x, 0.011, at.z), BldxPodLayers.POD_HALF * 2.6 * (1.0 + 0.5 * at.y), Color.WHITE, shadow)
	if since >= 0.0:  # touchdown: a soft flash and a ring
		var flash := BldxPodFlight.win(since, 0.0, 260.0)
		layers.put_at("glow", land + Vector3(0, 0.014, 0), 0.36 + 0.24 * flash, HOT_CYAN, 0.5 * (1.0 - flash))
		var ring := BldxPodFlight.win(since, 0.0, 700.0)
		layers.put_at("ring", land + Vector3(0, 0.013, 0), 0.1 + 0.45 * BldxPodFlight.ease_out_cubic(ring), CYAN, 0.4 * pow(1.0 - ring, 1.6))


static func _part(layers: BldxPodLayers, drone_xf: Transform3D, key: String, at: Vector3, yaw: float, size: Vector3) -> void:
	layers.put(key, drone_xf * Transform3D(_basis(Basis(Vector3.UP, yaw), size), at))


static func _light(layers: BldxPodLayers, drone_xf: Transform3D, key: String, at: Vector3, size: float, color: Color, strength: float) -> void:
	if strength <= 0.003:
		return
	var s := minf(1.0, strength)
	layers.put(key, drone_xf * Transform3D(Basis.from_scale(Vector3.ONE * size), at), Color(color.r * s, color.g * s, color.b * s, 1.0))


## The courier drone, its winch line, shadow, crown glow and rotor wash.
static func drone(layers: BldxPodLayers, land: Vector3, plan: BldxPodFlight, seed_: float, age: float) -> void:
	if age >= plan.drone_gone_at:
		return
	var size := plan.drone_scale(age)
	var at := plan.drone_position(age)
	var airborne := BldxPodFlight.smooth(BldxPodFlight.win(age, 100.0, 400.0))
	var tilt := Basis.from_euler(Vector3(plan.drone_lean(age), plan.drone_yaw(age), 0.03 * airborne * sin(age * 0.008 + seed_)), EULER_ORDER_YXZ)
	var drone_xf := Transform3D(_basis(tilt, Vector3.ONE * size), land + at)
	var hull := BldxPodLayers.HULL
	if size > 0.01:
		_part(layers, drone_xf, "drone", Vector3.ZERO, 0.0, hull)
		_part(layers, drone_xf, "frame", Vector3(0, hull.y / 2.0 + 0.008, -0.01), 0.0, Vector3(0.05, 0.018, hull.z * 0.75))  # dorsal spine
		_part(layers, drone_xf, "frame", Vector3(0, -BldxPodFlight.BELLY - 0.006, 0), 0.0, Vector3(0.03, 0.014, 0.03))  # winch hook
		var rotor := plan.drone_rotor(age)
		for k in ROTORS:
			var angle := PI / 4.0 + k * PI / 2.0
			var ax := sin(angle) * ROTOR_REACH
			var az := cos(angle) * ROTOR_REACH
			_part(layers, drone_xf, "frame", Vector3(ax / 2.0, 0.006, az / 2.0), angle, Vector3(0.02, 0.016, ROTOR_REACH))
			layers.put("duct", drone_xf * Transform3D(Basis.IDENTITY, Vector3(ax, 0.012, az)))
			_part(layers, drone_xf, "drone", Vector3(ax, 0.008, az), 0.0, Vector3(0.022, 0.03, 0.022))  # motor hub
			var spin := (1.0 if k % 2 == 0 else -1.0) * age * SPIN_PER_MS * rotor + seed_ + k  # neighbouring rotors counter-rotate
			for b in BLADES:
				_part(layers, drone_xf, "drone", Vector3(ax, 0.02, az), spin + b * PI / BLADES, Vector3(BldxPodLayers.DUCT_RADIUS * 1.7, 0.004, 0.016))
			_light(layers, drone_xf, "glow", Vector3(ax, 0.02, az), BldxPodLayers.DUCT_RADIUS * 2.0, ROTOR_BLUR, 0.08 + 0.14 * rotor)
		_light(layers, drone_xf, "puff", Vector3(0, -hull.y / 2.0, 0.05), 0.012, CYAN, 0.9)
		_light(layers, drone_xf, "puff", Vector3(0, 0, hull.z / 2.0 + 0.004), 0.01, NAV_FRONT, 0.85)
		if fmod(age + seed_, 720.0) < 130.0:
			_light(layers, drone_xf, "puff", Vector3(0, 0.012, -hull.z / 2.0 - 0.004), 0.012, NAV_REAR, 1.0)
	# The winch line, from the hook to wherever its end is (into the chamber, the pod's lid, or reeling in).
	var end: Variant = plan.line_end(age)
	if end != null and size > 0.01:
		var hook := drone_xf * Vector3(0, -BldxPodFlight.BELLY - 0.012, 0)
		var along: Vector3 = land + (end as Vector3) - hook
		var length := along.length()
		if length > 0.004:
			layers.put("line", Transform3D(Basis(Quaternion(Vector3.DOWN, along / length)) * Basis.from_scale(Vector3(1, length, 1)), hook) * Transform3D(Basis.IDENTITY, Vector3(0, -0.5, 0)))  # hangs from its top
	# Shadow: tight and dark low down, broad and faint high up, hidden under the AFC itself.
	var clear_of_afc := minf(1.0, Vector2(at.x - plan.from_x, at.z - plan.from_z).length() / 1.1)
	layers.put_at("shadow", land + Vector3(at.x, 0.011, at.z), 0.5 * (1.0 + 0.35 * at.y) * size, Color.WHITE, 0.42 * maxf(0.0, 1.0 - at.y / 2.8) * clear_of_afc * size)
	# The crown glows as the winch draws the freshly printed pod up out of it.
	var crown := BldxPodFlight.bump(BldxPodFlight.win(age, plan.hoist_at - 80.0, 560.0))
	layers.put_at("glow", land + Vector3(plan.from_x, BldxPodFlight.AFC_CAP_Y + 0.01, plan.from_z), 0.55, CROWN, 0.55 * crown)
	# Over the site: the landing light on the stack, and rotor wash whipping dust round in a swirl.
	var station := BldxPodFlight.win(age, plan.lower_at - 250.0, 350.0) * (1.0 - BldxPodFlight.win(age, plan.return_at + 150.0, 450.0))
	layers.put_at("glow", land + Vector3(0, 0.012, 0), 0.5, LANDING_LIGHT, 0.3 * station)
	if station > 0.0:
		var t := age - plan.lower_at
		for i in WASH_DUST:
			var life := fposmod(i * 0.37 + t * 0.0007, 1.0)  # each puff rides outward on the wash and is replaced
			var angle := float(i) / WASH_DUST * TAU + seed_ + t * 0.0035 + life * 1.2
			var r := 0.12 + 0.34 * life
			var puff := 0.042 * sin(PI * life) * station
			if puff <= 0.002:
				continue
			layers.put("dust", Transform3D(Basis.from_scale(Vector3(puff, puff * 0.7, puff)), land + Vector3(cos(angle) * r, 0.02 + 0.06 * life, sin(angle) * r)))
