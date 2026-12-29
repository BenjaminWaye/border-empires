class_name GuideShownSpotTest
extends RefCounted
## The guide card keeps off a spot a Show button moved the map to (tutorial-guide-shown-spot.test.ts).


static func run(check: Callable) -> void:
	var world := Vector2(100, 100)
	var spot := GuideShownSpot.new()
	check.call(spot.at(Vector2(10, 10), world) == GuideShownSpot.NOWHERE, "nothing is shown at first")
	check.call(spot.at(Vector2(40.5, 12.5), world) == Vector2(40.5, 12.5) and spot.at(Vector2(40.5, 12.5), world) == Vector2(40.5, 12.5), "a jump of the camera is a spot shown")
	check.call(spot.at(Vector2(41, 12), world) == GuideShownSpot.NOWHERE, "until the player moves on")
	check.call(spot.at(Vector2(44.5, 15.5), world) == Vector2(44.5, 15.5), "a near spot is shown too")
	check.call(spot.at(Vector2(60.2, 15.5), world) == GuideShownSpot.NOWHERE, "a long drag is not")
	spot.at(Vector2(0.5, 10.5), world)
	check.call(spot.at(Vector2(99.5, 10.5), world) == GuideShownSpot.NOWHERE, "a step across the edge of the world is no jump")
	check.call(HudPanelManpower._full_text(0, 450, 0.5, 3600000.0, 0.0).contains("13h 0m") and HudPanelManpower._full_text(0, 450, 0.5, 3600000.0, 0.0, 25.0).contains("17h 0m"), "manpower full counts the next batch at the server's figure")
