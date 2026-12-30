extends RefCounted
## The return summary's whole-absence lines against the web's (client-welcome-back.test.ts).


static func run(check: Callable) -> void:
	var land := {"tilesBefore": 140, "tilesNow": 96, "townsBefore": 5, "townsNow": 4, "takenBy": [{"playerId": "p2", "tiles": 31}, {"playerId": "p3", "tiles": 9}]}
	var name_of := func(id: String) -> String: return {"p2": "Varn", "p3": "Oska"}.get(id, id)
	check.call(HudScreenChronicleAway.land_lines(land, name_of) == ["Since you left: land 140 → 96 tiles · towns 5 → 4.", "Taken since you left by Varn (31) and Oska (9)."], "return summary: says what the whole absence cost and who took it")
	check.call(HudScreenChronicleAway.land_lines({}, name_of).is_empty(), "return summary: no land lines within 24h")
	check.call(HudScreenChronicleAway.land_lines({"takenBy": [{"playerId": "ai-12", "tiles": 3}]}, name_of) == ["Taken since you left by a rival House (3)."], "return summary: never a raw id")
	var hour := 3600000.0
	var now := 100.0 * hour
	var back := {"at": now, "elapsedMs": 22.0 * hour}
	var timeline := {"from": now - 36.0 * hour, "to": now}
	check.call(HudScreenChronicleAway.news_since(now - 24.0 * hour, back) == now - 22.0 * hour and HudScreenChronicleAway.headline_title(timeline, now - 24.0 * hour, back) == "While you were away", "return summary: a night's news starts when the player left")
	for seen: float in [now - 40.0 * hour, 0.0]:
		check.call(HudScreenChronicleAway.headline_title(timeline, seen, back) == "While you were away", "return summary: a night inside the timeline is named, however long ago the last look")
	back["at"] = now - hour
	timeline["cards"] = [{"id": "night", "occurredAt": now - 5.0 * hour}, {"id": "back", "occurredAt": now - 0.5 * hour}]
	check.call(HudScreenChronicleAway.night_of(timeline, now - 24.0 * hour, back)["cards"].map(func(card: Dictionary) -> String: return card["id"]) == ["night"], "return summary: what the player did after coming back is left out")
	back["at"] = now
	back["elapsedMs"] = hour
	check.call(HudScreenChronicleAway.news_since(now - 24.0 * hour, back) == now - 24.0 * hour and HudScreenChronicleAway.headline_title(timeline, now - 24.0 * hour, back) == "Since you last looked", "return summary: a short break counts from the last look")
	check.call(HudScreenChronicleAway.manifest_line(185.0, 170.0, 95.0) == ["Coin now covers the next Manifest."] and HudScreenChronicleAway.manifest_line(185.0, 80.0, 95.0).is_empty() and HudScreenChronicleAway.manifest_line(150.0, 170.0, 95.0).is_empty() and HudScreenChronicleAway.manifest_line(150.0, -1.0, 95.0).is_empty(), "return summary: says when the night's coin reached the next Manifest")
	var session := LiveSession.new()
	session.tech_catalog = [{"id": "a", "requirements": {"gold": 40}}, {"id": "b", "requirements": {"gold": 70}}]
	session.player["techIds"] = ["a"]
	check.call(HudScreenChronicleAway._next_manifest_cost(session) == 70.0, "return summary: the next Manifest is the first one not owned")
	session.player["techIds"] = ["a", "b"]
	check.call(HudScreenChronicleAway._next_manifest_cost(session) == -1.0, "return summary: none left, no price")
	session.tech_catalog = [{"id": "c", "lockedReason": "Tier II", "requirements": {"gold": 90}}]
	check.call(HudScreenChronicleAway._next_manifest_cost(session) == -1.0, "return summary: only locked ones left, no price")
	# Regression (fast playtest run 10, pt-warlord): dropping from #18 to #21 overnight was told nowhere.
	session.self_id = "me"
	session.leaderboard = {"overall": [{"id": "me", "rank": 21}]}
	session.init = {"config": {"season": {"seasonId": "rank-test"}}}
	session.season_victory = [{"id": "TOWN_CONTROL", "leaderPlayerId": "x", "selfProgress": 0.2}]
	var was: Dictionary = HudScreenChronicleAway._visit
	var was_at := HudScreenChronicleAway._recorded_at
	var stored := HudScreenChronicleAway._path(HudScreenChronicleAway._key(session))
	var file := FileAccess.open(stored, FileAccess.WRITE)
	file.store_string(JSON.stringify({"key": HudScreenChronicleAway._key(session), "latest": {"at": 1000, "paths": {"TOWN_CONTROL": 0.2}, "rank": 18}}))
	file.close()
	HudScreenChronicleAway._visit = {}
	session.leaderboard = {}
	HudScreenChronicleAway.record(session)
	session.leaderboard = {"overall": [{"id": "me", "rank": 21}]}
	check.call(HudScreenChronicleAway.rank_move(session) == [18, 21], "return summary: says how the rank changed")
	HudScreenChronicleAway.record(session)
	check.call(int(HudScreenChronicleAway._load(HudScreenChronicleAway._key(session))["latest"].get("rank", 0)) == 21, "return summary: a rank that arrives late is remembered at once")
	# Regression (run 12, three players): "rank fell, no reason given".
	check.call(HudScreenChronicleAway.rank_why(session) == "", "return summary: no score remembered, no reason")
	HudScreenChronicleAway._visit["baseline"]["score"] = 120.0
	session.leaderboard["overall"][0]["score"] = 131.0
	check.call(HudScreenChronicleAway.rank_why(session) == "Your score 120 → 131 · other Houses grew faster", "return summary: why the rank fell (%s)" % HudScreenChronicleAway.rank_why(session))
	HudScreenChronicleAway._visit["baseline"]["rank"] = 21
	check.call(HudScreenChronicleAway.rank_move(session).is_empty(), "return summary: an unchanged rank says nothing")
	# Regression (fast playtest run 11, pt-oldphone): a House on no victory path fell from #16 to #21 and wasn't told.
	session.season_victory = []
	HudScreenChronicleAway._visit = {}
	HudScreenChronicleAway.record(session)
	var kept: Dictionary = HudScreenChronicleAway._visit["latest"]
	check.call(int(kept.get("rank", 0)) == 21 and kept["paths"].has("TOWN_CONTROL"), "return summary: a rank is remembered with no victory path, and known shares stay")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(stored))
	HudScreenChronicleAway._visit = was
	HudScreenChronicleAway._recorded_at = was_at
	_kept(check, session)
	# Regression (same run): their vassal led the victory race and Ranks didn't say so.
	session.social = {"allies": ["vassal", "liege"], "allianceRequests": [{"fromPlayerId": "asker", "fealty": {"liegePlayerId": "me"}}], "allianceFealty": {"vassal": {"liegePlayerId": "me"}, "liege": {"liegePlayerId": "liege"}}}
	check.call(HudScreenRanks.oath_line(session, "vassal") == "Sworn to you" and HudScreenRanks.oath_line(session, "liege") == "Your liege" and HudScreenRanks.oath_line(session, "asker") == "", "ranks: a leader bound to you is marked")
	session.free()


## Regression (fast playtest run 11, pt-oldphone): an app opened twice in a row lost the night's summary.
static func _kept(check: Callable, session: LiveSession) -> void:
	var hour := 3600000.0
	var store := WelcomeBackStore.new()
	session.welcome_back = {}
	store.take(session, "WELCOME_BACK", {"at": 50.0 * hour, "elapsedMs": 9.0 * hour, "goldEarned": 90})
	session.welcome_back = {}
	var again := WelcomeBackStore.new()
	again.take(session, "INIT", {})
	check.call(int(session.welcome_back.get("goldEarned", 0)) == 90, "return summary: the night's summary survives a restart")
	again.take(session, "WELCOME_BACK", {"at": 50.05 * hour, "elapsedMs": 0.05 * hour, "goldEarned": 1})
	check.call(int(session.welcome_back["goldEarned"]) == 90, "return summary: a restart minutes later doesn't replace it")
	again.take(session, "WELCOME_BACK", {"at": 53.0 * hour, "elapsedMs": 2.0 * hour, "goldEarned": 7})
	check.call(int(session.welcome_back["goldEarned"]) == 7, "return summary: a later absence does")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(again._path()))
	session.welcome_back = {}
