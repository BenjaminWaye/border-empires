extends RefCounted
## The return summary's whole-absence lines against the web's (client-welcome-back.test.ts).


static func run(check: Callable) -> void:
	var land := {"tilesBefore": 140, "tilesNow": 96, "townsBefore": 5, "townsNow": 4, "takenBy": [{"playerId": "p2", "tiles": 31}, {"playerId": "p3", "tiles": 9}]}
	var name_of := func(id: String) -> String: return {"p2": "Varn", "p3": "Oska"}.get(id, id)
	check.call(HudScreenChronicleAway.land_lines(land, name_of) == ["Since you left: land 140 → 96 tiles · towns 5 → 4.", "Taken since you left by Varn (31) and Oska (9)."], "return summary: says what the whole absence cost and who took it")
	check.call(HudScreenChronicleAway.land_lines({}, name_of).is_empty(), "return summary: no land lines within 24h")
	check.call(HudScreenChronicleAway.land_lines({"takenBy": [{"playerId": "ai-12", "tiles": 3}]}, name_of) == ["Taken since you left by a rival House (3)."], "return summary: never a raw id")
