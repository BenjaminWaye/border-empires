class_name GuideShownSpot
extends RefCounted
## The spot a "Show" button just moved the map to, so the guide card keeps off
## it (tutorial-guide-shown-spot.ts). Every such button sends the camera to the
## middle of a tile at once; a drag, a key or a zoom leaves it anywhere on one.

const NOWHERE := Vector2(-1, -1)

var _last := NOWHERE
var _spot := NOWHERE


## Every frame, with where the camera is heading (in tiles): the spot shown, until the player moves the map on, else NOWHERE.
func at(goal: Vector2, world: Vector2) -> Vector2:
	if _last != NOWHERE and not goal.is_equal_approx(_last):
		var off := (goal - _last).abs()
		off = off.min(world - off)
		var centred := goal.posmod(1.0).is_equal_approx(Vector2(0.5, 0.5))
		_spot = goal if centred and maxf(off.x, off.y) > 1.0 else NOWHERE
	_last = goal
	return _spot
