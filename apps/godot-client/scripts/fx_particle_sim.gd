class_name FxParticleSim
extends RefCounted
## Particle physics for one-shot map effects, ported from the web's
## client-fx-physics/fx-particle-sim.ts. Units are tiles and seconds, +y up,
## ground at y = 0 in the effect's local space. Gravity, exponential air drag,
## spin and a bouncy ground with friction; particles never collide with each
## other. FxScriptPlayer draws what this holds.
##
## emit() takes the web's FxParticleSpawn as a Dictionary:
## {kind: "debris"|"spark"|"fire"|"smoke", x, y, z, vx, vy, vz, life,
##  delay?, size, grow?, gravity?, drag?, restitution?, friction?, spin?,
##  color, colorEnd?, alpha?, collides? (debris only by default)}.

## Longest step integrated at once; larger frame gaps are split into sub-steps.
const MAX_STEP_SEC := 1.0 / 30.0
## At most this many sub-steps per call, so a long stall costs a bounded amount.
const MAX_SUBSTEPS := 4
## Below this upward speed after a bounce the particle stops bouncing.
const REST_SPEED := 0.25
const FADE_IN_FRACTION := 0.06
const FADE_OUT_FRACTION := 0.35


class Particle:
	var kind := "spark"
	var x := 0.0
	var y := 0.0
	var z := 0.0
	var vx := 0.0
	var vy := 0.0
	var vz := 0.0
	var rotation := 0.0
	var spin := 0.0
	var age := 0.0
	var delay := 0.0
	var life := 1.0
	var size0 := 0.1
	var grow := 1.0
	var gravity := 0.0
	var drag := 0.0
	var restitution := 0.0
	var friction := 0.0
	var color := Color.WHITE
	var color_end := Color.WHITE
	var alpha := 1.0
	var collides := false
	var resting := false


var _capacity := 1500
var live: Array[Particle] = []


func _init(capacity := 1500) -> void:
	_capacity = capacity


func emit(spawn: Dictionary) -> void:
	# Over capacity, drop the oldest particle: the newest burst is the one being watched.
	if live.size() >= _capacity:
		live.pop_front()
	var p := Particle.new()
	p.kind = String(spawn.get("kind", "spark"))
	p.x = float(spawn.get("x", 0.0))
	p.y = float(spawn.get("y", 0.0))
	p.z = float(spawn.get("z", 0.0))
	p.vx = float(spawn.get("vx", 0.0))
	p.vy = float(spawn.get("vy", 0.0))
	p.vz = float(spawn.get("vz", 0.0))
	p.spin = float(spawn.get("spin", 0.0))
	p.delay = maxf(0.0, float(spawn.get("delay", 0.0)))
	p.life = maxf(0.001, float(spawn.get("life", 1.0)))
	p.size0 = float(spawn.get("size", 0.1))
	p.grow = float(spawn.get("grow", 1.0))
	p.gravity = float(spawn.get("gravity", 0.0))
	p.drag = float(spawn.get("drag", 0.0))
	p.restitution = float(spawn.get("restitution", 0.0))
	p.friction = float(spawn.get("friction", 0.0))
	p.color = FxScript.rgb(spawn.get("color", Color.WHITE))
	p.color_end = FxScript.rgb(spawn["colorEnd"]) if spawn.get("colorEnd") != null else p.color
	p.alpha = float(spawn.get("alpha", 1.0))
	p.collides = bool(spawn["collides"]) if spawn.get("collides") != null else p.kind == "debris"
	live.append(p)


func count() -> int:
	return live.size()


func clear() -> void:
	live.clear()


## Seconds until the last particle dies.
func remaining_sec() -> float:
	var end := 0.0
	for p: Particle in live:
		end = maxf(end, p.delay + p.life - p.age)
	return end


## Advances every particle by `dt_sec` (clamped so a stalled frame does not teleport debris).
func step(dt_sec: float) -> void:
	if not (dt_sec > 0.0):
		return
	var total := minf(dt_sec, MAX_STEP_SEC * MAX_SUBSTEPS)
	var substeps := ceili(total / MAX_STEP_SEC)
	var dt := total / substeps
	for _s in substeps:
		for p: Particle in live:
			_integrate(p, dt)
	# Order-keeping compaction (smoke stays behind sparks).
	var write := 0
	for p: Particle in live:
		if p.age < p.life:
			live[write] = p
			write += 1
	live.resize(write)


static func _integrate(p: Particle, dt_in: float) -> void:
	var dt := dt_in
	if p.delay > 0.0:
		p.delay -= dt
		if p.delay > 0.0:
			return
		# Carry the overshoot into this step so delayed spawns stay on schedule.
		dt = -p.delay
		p.delay = 0.0
	p.age += dt
	if not p.resting:
		p.vy -= p.gravity * dt
	var drag_factor := exp(-p.drag * dt)
	p.vx *= drag_factor
	p.vz *= drag_factor
	if not p.resting:
		p.vy *= drag_factor
	p.x += p.vx * dt
	p.y += p.vy * dt
	p.z += p.vz * dt
	p.rotation += p.spin * dt
	if not p.collides:
		return
	var floor_y := p.size0
	if p.resting:
		# Sliding along the ground: friction bleeds off speed and tumbling.
		var slide := exp(-6.0 * dt)
		p.vx *= slide
		p.vz *= slide
		p.spin *= slide
		p.y = floor_y
		return
	if p.y >= floor_y or p.vy >= 0.0:
		return
	p.y = floor_y
	p.vy = -p.vy * p.restitution
	p.vx *= 1.0 - p.friction
	p.vz *= 1.0 - p.friction
	p.spin *= 0.55
	if p.vy < REST_SPEED:
		p.vy = 0.0
		p.resting = true


## Radius, opacity and colour of a live particle now (particleVisual): [radius, opacity, Color].
static func visual(p: Particle) -> Array:
	var t := clampf(p.age / p.life, 0.0, 1.0)
	var radius := p.size0 * (1.0 + (p.grow - 1.0) * (1.0 - (1.0 - t) * (1.0 - t)))
	var fade_in := clampf(t / FADE_IN_FRACTION, 0.0, 1.0)
	var fade_out := clampf((1.0 - t) / FADE_OUT_FRACTION, 0.0, 1.0)
	var c := Color(p.color.r + (p.color_end.r - p.color.r) * t, p.color.g + (p.color_end.g - p.color.g) * t, p.color.b + (p.color_end.b - p.color.b) * t)
	return [radius, p.alpha * fade_in * fade_out, c]
