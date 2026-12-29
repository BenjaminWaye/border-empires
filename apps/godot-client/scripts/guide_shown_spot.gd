class_name GuideShownSpot
extends RefCounted
## The spot a "Show" button just moved the map to, so the guide card keeps off
## it (tutorial-guide-shown-spot.ts). Every such button sends the camera there
## at once, so a jump of its goal between two frames is one.

## More than a drag or a key press moves the camera in one frame.
const JUMP_TILES := 6.0
const NOWHERE := Vector2(-1, -1)

var _last := NOWHERE
var _spot := NOWHERE


## Every frame, with where the camera is heading (in tiles): the spot shown, until the player moves the map on, else NOWHERE.
func at(goal: Vector2, world: Vector2) -> Vector2:
	if _last != NOWHERE and not goal.is_equal_approx(_last):
		var off := (goal - _last).abs()
		off = off.min(world - off)
		_spot = goal if maxf(off.x, off.y) > JUMP_TILES else NOWHERE
	_last = goal
	return _spot
