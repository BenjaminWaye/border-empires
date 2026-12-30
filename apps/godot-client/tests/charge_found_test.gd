extends RefCounted
## Web client-house-charges-found.test.ts: the desert a kept charge names is announced once and named on its tiles.


static func run(world: WorldData, check: Callable) -> void:
	var charge := {"id": "d1", "kind": "DESERT", "title": "The Ashclock Sands", "kept": true, "areaTiles": 36, "areaTileKeys": ["5,5", "5,6"], "targets": [{"name": "The Ashclock Sands"}]}
	var card := UnlockWatch.found(charge)
	check.call(card["title"] == "The Ashclock Sands" and card["line"] == "36 tiles of desert", "finding a charge's desert says its size, and nothing about charges")
	var inside := 6 * world.width + 5
	check.call(UnlockWatch.place_name([charge], world, {}, inside) == "The Ashclock Sands" and UnlockWatch.place_name([charge], world, {}, inside + 9) == "", "its open tiles carry the name")
	check.call(UnlockWatch.place_name([charge], world, {"resource": "FARM"}, inside) == "", "a resource there keeps its own name")
	charge["kept"] = false
	check.call(UnlockWatch.place_name([charge], world, {}, inside) == "", "an unkept charge names nothing")
	var shown := ChargeBubble.phone_spot(true, 667.0)
	check.call(shown.y > 667.0 * 0.6 and shown.y + 46.0 < 667.0 - 58.0, "Show on map's note stands below the middle of a phone, above the tab bar")
	check.call(ChargeBubble.phone_spot(false, 667.0).y == 282.0, "the new-charges note keeps its place")
