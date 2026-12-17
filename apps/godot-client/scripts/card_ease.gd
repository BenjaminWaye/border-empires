class_name CardEase
extends RefCounted
## CSS timing functions for the cards' animations, so they run on the web's
## curves: cubic-bezier(x1, y1, x2, y2) and the named ones.


## cubic-bezier(x1, y1, x2, y2) at progress `t` (0..1).
static func bezier(t: float, x1: float, y1: float, x2: float, y2: float) -> float:
	t = clampf(t, 0.0, 1.0)
	if t <= 0.0 or t >= 1.0:
		return t
	# Solve x(u) = t for the curve parameter u, then read y(u).
	var u := t
	for _step in 8:
		var x := _axis(u, x1, x2) - t
		var slope := _slope(u, x1, x2)
		if absf(x) < 0.0001:
			break
		if absf(slope) < 0.000001:
			break
		u = clampf(u - x / slope, 0.0, 1.0)
	return _axis(u, y1, y2)


static func ease_out(t: float) -> float:
	return bezier(t, 0.0, 0.0, 0.58, 1.0)


static func ease_in_out(t: float) -> float:
	return bezier(t, 0.42, 0.0, 0.58, 1.0)


## A keyframe pair's progress `t` within a run of `duration_ms` that starts
## after `delay_ms`, held at 0 before (fill: both) and at 1 after.
static func progress(age_ms: float, delay_ms: float, duration_ms: float) -> float:
	return clampf((age_ms - delay_ms) / duration_ms, 0.0, 1.0)


static func _axis(u: float, p1: float, p2: float) -> float:
	var inv := 1.0 - u
	return 3.0 * inv * inv * u * p1 + 3.0 * inv * u * u * p2 + u * u * u


static func _slope(u: float, p1: float, p2: float) -> float:
	var inv := 1.0 - u
	return 3.0 * inv * inv * p1 + 6.0 * inv * u * (p2 - p1) + 3.0 * u * u * (1.0 - p2)
