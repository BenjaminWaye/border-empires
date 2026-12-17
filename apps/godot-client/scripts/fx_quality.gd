class_name FxQuality
extends RefCounted
## Adaptive quality for the physics map effects, ported from the web's
## client-fx-physics/fx-quality.ts (the fx quality governor), so a busy battle
## stays playable on a low-end phone. Shared by every fx player
## (FxQuality.shared()).
##
## 1. Quality, 0.35..1. FxKit reports every drawn frame (record_frame). An EMA
##    of frame gap / the paced gap tracks how late frames run; sustained
##    lateness steps quality down quickly, headroom steps it back up slowly,
##    and a dead band between keeps it from oscillating. FxScript.density_for()
##    multiplies new effects' particle counts by it. Weak devices (few cores,
##    little memory, touch-first/mobile) start lower.
## 2. A hard cap on live particles across all players. Past half the budget,
##    new effects thin with what is left; one that would still exceed it is
##    rescaled to fit, or plays with ground marks only when almost nothing is
##    left. Effects already playing are never cut.
##
## Quality only affects effects spawned after it changes. The paced gap is the
## web's default (its true-3D gate's 30 fps cadence), so quality drops at the
## same frame rates as on the web.

const QUALITY_MIN := 0.35
const QUALITY_MAX := 1.0
## Where a weak device starts; it climbs if frames keep up.
const LOW_END_START := 0.6
## Live particles allowed across every fx player at once.
const MAX_LIVE_PARTICLES := 4000
const MAX_LIVE_PARTICLES_LOW_END := 2000
## Once this share of the budget is live, new effects thin in proportion to what is left.
const BUDGET_PRESSURE_SHARE := 0.5
## Below this much budget a new effect keeps its ground marks but emits no particles.
const MIN_ADMIT_PARTICLES := 60
const DEFAULT_PACE_MS := 1000.0 / 30.0
## EMA weight of each new frame (about the last 12 frames dominate).
const EMA_ALPHA := 0.08
const SLOW_LOAD := 1.35
const FAST_LOAD := 1.1
const STEP_DOWN := 0.15
const STEP_UP := 0.05
const DOWN_COOLDOWN_MS := 500.0
const UP_COOLDOWN_MS := 2500.0
## Longer gaps are a hidden window or a one-off stall, not load: ignored.
const MAX_COUNTED_GAP_MS := 500.0
## One very late frame counts as at most this load.
const MAX_FRAME_LOAD := 3.0
## A source whose effects have not stepped for this long is not counted.
const STALE_SOURCE_MS := 1000.0
const MAX_SOURCES := 32

static var _shared: FxQuality

var low_end := false
var cap := MAX_LIVE_PARTICLES
var thinned := 0
var declined := 0
var evicted_sources := 0
var _quality := QUALITY_MAX
var _last_frame_at := -1.0
var _load := 1.0
var _last_change_at := -INF
## Callables (now_ms: float) -> int: live particles of one fx player.
var _sources: Array[Callable] = []


func _init(low_end_device := false) -> void:
	low_end = low_end_device
	_quality = LOW_END_START if low_end else QUALITY_MAX
	cap = MAX_LIVE_PARTICLES_LOW_END if low_end else MAX_LIVE_PARTICLES


## The governor every fx player shares.
static func shared() -> FxQuality:
	if _shared == null:
		_shared = FxQuality.new(is_low_end_device())
	return _shared


## Few cores, little memory, or a touch-first / mobile device (isLowEndFxDevice).
static func is_low_end_device() -> bool:
	var cores := OS.get_processor_count()
	if cores > 0 and cores <= 4:
		return true
	var memory := int(OS.get_memory_info().get("physical", -1))
	if memory > 0 and memory <= 4 * 1024 * 1024 * 1024:
		return true
	return OS.has_feature("mobile") or DisplayServer.is_touchscreen_available()


func quality() -> float:
	return _quality


## Call once per drawn frame.
func record_frame(now_ms: float, pace_ms := DEFAULT_PACE_MS) -> void:
	var previous := _last_frame_at
	_last_frame_at = now_ms
	if previous < 0.0:
		return
	var gap := now_ms - previous
	if not (gap > 0.0) or gap > MAX_COUNTED_GAP_MS:
		return
	_load += EMA_ALPHA * (minf(MAX_FRAME_LOAD, gap / maxf(1.0, pace_ms)) - _load)
	if _load > SLOW_LOAD and now_ms - _last_change_at >= DOWN_COOLDOWN_MS and _quality > QUALITY_MIN:
		_quality = clampf(_quality - STEP_DOWN, QUALITY_MIN, QUALITY_MAX)
		_last_change_at = now_ms
	elif _load < FAST_LOAD and now_ms - _last_change_at >= UP_COOLDOWN_MS and _quality < QUALITY_MAX:
		_quality = clampf(_quality + STEP_UP, QUALITY_MIN, QUALITY_MAX)
		_last_change_at = now_ms


## Registers an fx player's live particle count; returns the unregister call.
func track_particles(source: Callable) -> Callable:
	if _sources.size() >= MAX_SOURCES:
		_sources.pop_front()
		evicted_sources += 1
	_sources.append(source)
	return func() -> void: _sources.erase(source)


func live_particles(now_ms: float) -> int:
	var total := 0
	for source: Callable in _sources:
		if source.is_valid():
			total += int(source.call(now_ms))
	return total


## Runs `fill.call(scale)` (which emits into the empty `sim` and returns the
## marks) so the new effect fits the particle budget: thinner as the budget
## fills, rescaled to fit when it still would not, particles dropped (marks
## kept) when the budget is nearly spent. Returns fill's last result.
func fit_to_budget(sim: FxParticleSim, now_ms: float, scale: float, fill: Callable) -> Variant:
	var left := cap - live_particles(now_ms)
	var pressure := clampf(float(left) / (cap * BUDGET_PRESSURE_SHARE), 0.0, 1.0)
	var result: Variant = fill.call(scale * pressure)
	var wanted := sim.count()
	if wanted <= left:
		return result
	thinned += 1
	if left >= MIN_ADMIT_PARTICLES:
		sim.clear()
		result = fill.call(scale * pressure * (float(left) / wanted) * 0.9)
		if sim.count() <= left:
			return result
	sim.clear()
	declined += 1
	return result


func stats() -> Dictionary:
	return {"quality": _quality, "frameLoad": _load, "thinnedEffects": thinned, "declinedEffects": declined, "evictedSources": evicted_sources}
