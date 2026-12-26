extends RefCounted
## The Worldbreaker Shot as every player sees it: the card's words once it has
## landed, and what plays where on WorldbreakerTimeline.


static func run(check: Callable) -> void:
	_announcement(check)
	_fx(check)


static func _announcement(check: Callable) -> void:
	var wiped := OrdersBattleStrike.news({"casterName": "Aurum", "targetOwnerName": "Vex", "townName": "Aurispire", "populationTier": "CITY", "populationLost": 800000, "townDestroyed": true, "targetX": 4, "targetY": 7})
	check.call(String(wiped["title"]) == "Aurispire" and String(wiped["meta"]) == "Destroyed · (4, 7)", "a wiped-out town's card says Destroyed (%s)" % wiped["meta"])
	check.call(String(wiped["line"]).ends_with("fired the Worldbreaker Shot: [color=#ff9e82][b]Vex[/b][/color]'s city was wiped off the map"), "the card's line is the web's verdict (%s)" % wiped["line"])
	check.call(String(wiped["feed"]) == "Aurum's Worldbreaker Shot wiped Vex's Aurispire off the map — 800,000 lives lost.", "the feed line names what was destroyed (%s)" % wiped["feed"])
	var open := OrdersBattleStrike.news({"casterName": "Aurum", "targetOwnerName": "", "townName": "", "populationLost": 0, "targetX": 1, "targetY": 2})
	check.call(String(open["title"]) == "Cratered Ground" and String(open["meta"]) == "3x3 crater · (1, 2)" and String(open["line"]).ends_with("unclaimed land was torn open"), "a shot on open ground names no owner or city")
	check.call(String(open["feed"]) == "Aurum's Worldbreaker Shot cratered open ground.", "open ground's feed line (%s)" % open["feed"])


static func _fx(check: Callable) -> void:
	check.call(not FxCasts.CASTS.has("SOVEREIGN_SIEGE_ENGINE_STRIKE"), "the caster no longer plays the shot on sending: everyone plays it from the announcement")
	var plays := FxCasts.strike_plays({"sourceX": 3, "sourceY": 4, "targetX": 9, "targetY": 8})
	check.call(plays.size() == 2 and plays[0][0] == "SOVEREIGN_SIEGE_ENGINE_CHARGE" and plays[0][1] == Vector2i(3, 4) and plays[1][1] == Vector2i(9, 8), "the announcement plays the charge at the engine and the shell at the target")
	check.call(WorldbreakerTimeline.shake_intensity(0.0) == 0.0 and WorldbreakerTimeline.shake_intensity(WorldbreakerTimeline.CHARGE_MS - 1.0) < 0.12, "the ground only rumbles while the engine charges")
	check.call(is_equal_approx(WorldbreakerTimeline.shake_intensity(2900.0), 1.0) and WorldbreakerTimeline.shake_intensity(5100.0) == 0.0, "the jolt peaks at impact and dies away 2.2 s later")
	var shake := FxCameraShake.new(null)
	shake.begin()
	check.call(is_equal_approx(shake.duration_ms, 5100.0), "the camera shakes for the whole shot, not 0.5 s")
	check.call(is_equal_approx(FxRecipeSiegeStrike.IMPACT_SEC, 2.9), "the shell lands when the server applies the blast")
	for recipe: Callable in [Callable(FxRecipeSiegeCharge, "sovereign_siege_engine_charge_fx"), Callable(FxRecipeSiegeStrike, "sovereign_siege_engine_strike_fx")]:
		var sim := FxParticleSim.new(4000)
		var rand := RandomNumberGenerator.new()
		rand.seed = 7
		var marks: Array = recipe.call(sim, rand, 1.0)
		check.call(sim.count() > 0 and FxScript.duration_sec(sim, marks) > 2.9, "%s plays past impact" % recipe.get_method())
