class_name ReachBorderTransitions
extends RefCounted
## Border-change animation (web: client-reach-overlay-transitions.ts). A new
## pylon or chord rises out of the ground then powers its laser on; a removed
## one fades its laser then sinks. Frames carry rise and laser fractions.

const RETIRE_LASER_FADE_MS := 800.0
const RETIRE_SINK_MS := 2200.0
const ARRIVE_RISE_MS := 2200.0
const ARRIVE_LASER_ON_MS := 1000.0
const ARRIVE_STAGGER_MS := 450.0
const MAX_ARRIVE_STAGGER_STEPS := 8

## key -> {phase: "arriving"|"idle"|"retiring", start, value, from_rise, from_laser}
var tracked := {}
var animate_arrivals := false


static func _ease(t: float) -> float:
	var c := clampf(t, 0.0, 1.0)
	return c * c * (3.0 - 2.0 * c)


static func _frame(entry: Dictionary, now: float) -> Vector2:
	var elapsed := maxf(0.0, now - float(entry["start"]))
	match entry["phase"]:
		"idle":
			return Vector2(1, 1)
		"arriving":
			if elapsed < ARRIVE_RISE_MS:
				return Vector2(_ease(elapsed / ARRIVE_RISE_MS), 0.0)
			return Vector2(1.0, _ease((elapsed - ARRIVE_RISE_MS) / ARRIVE_LASER_ON_MS))
	var rise: float = entry.get("from_rise", 1.0)
	var laser: float = entry.get("from_laser", 1.0)
	if elapsed < RETIRE_LASER_FADE_MS:
		return Vector2(rise, laser * (1.0 - _ease(elapsed / RETIRE_LASER_FADE_MS)))
	return Vector2(rise * (1.0 - _ease((elapsed - RETIRE_LASER_FADE_MS) / RETIRE_SINK_MS)), 0.0)


## current: key -> value. Returns key -> [value, Vector2(rise, laser)], the
## retiring ones included until they have sunk.
func diff(current: Dictionary, now: float) -> Dictionary:
	var out := {}
	var ordinal := 0
	for key: String in current:
		var existing: Variant = tracked.get(key)
		var entry: Dictionary
		if existing == null or existing["phase"] == "retiring":
			var arrive := animate_arrivals or existing != null
			entry = {"phase": "arriving" if arrive else "idle", "start": now + mini(ordinal, MAX_ARRIVE_STAGGER_STEPS) * ARRIVE_STAGGER_MS if arrive else now, "value": current[key]}
			if arrive:
				ordinal += 1
		else:
			entry = existing
			entry["value"] = current[key]
			if entry["phase"] == "arriving" and now - float(entry["start"]) >= ARRIVE_RISE_MS + ARRIVE_LASER_ON_MS:
				entry["phase"] = "idle"
		tracked[key] = entry
		out[key] = [entry["value"], _frame(entry, now)]
	for key: String in tracked.keys():
		if current.has(key):
			continue
		var entry: Dictionary = tracked[key]
		if entry["phase"] != "retiring":
			var from := _frame(entry, now)
			entry["from_rise"] = from.x
			entry["from_laser"] = from.y
			entry["phase"] = "retiring"
			entry["start"] = now
		if now - float(entry["start"]) >= RETIRE_LASER_FADE_MS + RETIRE_SINK_MS:
			tracked.erase(key)
			continue
		out[key] = [entry["value"], _frame(entry, now)]
	animate_arrivals = true
	return out


## True while anything is mid-animation (placement must keep refreshing).
func busy() -> bool:
	for key: String in tracked:
		if tracked[key]["phase"] != "idle":
			return true
	return false
