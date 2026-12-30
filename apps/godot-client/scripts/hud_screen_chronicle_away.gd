class_name HudScreenChronicleAway
extends RefCounted
## The top of the Chronicle's Yours list for a returning player: the "Since
## you last looked" headline (client-hud-v2-chronicle-headline.ts, with the
## WELCOME_BACK lines of client-welcome-back.ts) and the victory-path progress
## since the last visit (client-hud-v2-chronicle-progress.ts).

const PROGRESS_HEADING := "SINCE YOUR LAST VISIT"
## Nothing recorded for this long ends a visit (VISIT_GAP_MS).
const VISIT_GAP_MS := 30.0 * 60000.0
const RECORD_EVERY_MS := 60000.0
const PROGRESS_CAP := 3
const STORE := "user://visit-progress-%s.json"

static var _visit := {}
static var _recorded_at := 0.0
static var _recorded_without_race := false


# ---- headline ----

static func _afcs(features: Variant) -> int:
	var total := 0
	for feature: Variant in HudScreenBase.as_array(features):
		if feature is Dictionary and String(feature.get("kind", "")) == "AFC":
			total += int(feature.get("count", 0))
	return total


## [tilesLost, tilesGained, afcsLost] one card moved (cardGround).
static func _ground(card: Dictionary, me: String) -> Array:
	match String(card.get("kind", "")):
		"TERRITORY_FLIP_GROUP":
			if String(card.get("direction", "")) == "LOST":
				return [int(card.get("tileCount", 0)), 0, _afcs(card.get("features"))]
			return [0, int(card.get("tileCount", 0)), 0]
		"COMBAT":
			var captured := 1 if bool(card.get("attackerWon", false)) else 0
			var seized := 1 if bool(card.get("originSeized", false)) else 0
			if String(card.get("attackerId", "")) == me:
				return [seized, captured, _afcs(card.get("seizedOriginFeatures")) if seized else 0]
			return [captured, seized, _afcs(card.get("capturedFeatures")) if captured else 0]
		"COMBAT_GROUP":
			if String(card.get("role", "")) == "ATTACKER":
				return [int(card.get("originsSeized", 0)), int(card.get("captures", 0)), _afcs(card.get("seizedOriginFeatures"))]
			return [int(card.get("captures", 0)), int(card.get("originsSeized", 0)), _afcs(card.get("capturedFeatures"))]
		"SIEGE":
			var fell := String(card.get("outcome", "")) == "FELL"
			return [1 if fell else 0, int(card.get("originsSeized", 0)), _afcs(card.get("capturedFeatures")) if fell else 0]
	return [0, 0, 0]


static func _raided(card: Dictionary, me: String) -> float:
	match String(card.get("kind", "")):
		"COMBAT":
			return float(card.get("defenderGoldLoss", 0)) if String(card.get("defenderId", "")) == me else 0.0
		"COMBAT_GROUP":
			return float(card.get("defenderGoldLoss", 0)) if String(card.get("role", "")) == "DEFENDER" else 0.0
	return 0.0


## Insurgent camps one card took: a camp is the Insurgents' only garrisoned tile (cardCampsTaken).
static func _camps(card: Dictionary, me: String) -> int:
	match String(card.get("kind", "")):
		"COMBAT":
			return 1 if String(card.get("attackerId", "")) == me and bool(card.get("attackerWon", false)) and bool(card.get("targetWasSettled", false)) and String(card.get("defenderId", "")).begins_with("barbarian") else 0
		"COMBAT_GROUP":
			return int(card.get("campsTaken", 0)) if String(card.get("role", "")) == "ATTACKER" else 0
	return 0


static func _count(n: float) -> String:
	return HudScreenBase.num(floorf(n))


static func _plural(n: int, noun: String) -> String:
	return "%d %s%s" % [n, noun, "" if n == 1 else "s"]


static func _names(list: Array) -> String:
	if list.size() <= 1:
		return String(list[0]) if list.size() == 1 else ""
	return "%s and %s" % [", ".join(PackedStringArray(list.slice(0, -1))), list[-1]]


static func _tiles(n: int) -> String:
	return "%s tile%s" % [_count(n), "" if n == 1 else "s"]


## chronicleHeadlineTally + chronicleHeadlineParts: up to four statements, each [text, figure] parts.
static func events(s: HudScreenChronicle, timeline: Dictionary) -> Array:
	var me := s.session.self_id
	var since := s.news_since()
	var recent: Array = HudScreenBase.as_array(timeline.get("cards")).filter(func(card: Variant) -> bool: return card is Dictionary and float(card.get("occurredAt", 0)) > since)
	var whole := since <= float(timeline.get("from", 0))
	var ground := [0, 0, 0]
	var counts := {}
	var raided := 0.0
	var camps := 0
	var towns: Array = []
	var attack_cost := 0.0
	for card: Dictionary in recent:
		var moved := _ground(card, me)
		for at in 3:
			ground[at] += moved[at]
		var kind := String(card.get("kind", ""))
		counts[kind] = int(counts.get(kind, 0)) + 1
		raided += _raided(card, me)
		camps += _camps(card, me)
		if kind == "TOWN_CAPTURED":
			towns.append(String(card.get("townName", "")))
		if (kind == "COMBAT" and String(card.get("attackerId", "")) == me) or (kind == "COMBAT_GROUP" and String(card.get("role", "")) == "ATTACKER"):
			attack_cost += float(card.get("manpowerLoss", 0))
	var summary := HudScreenBase.as_dict(timeline.get("summary"))
	var lost: int = int(summary.get("tilesLost", 0)) if whole else ground[0]
	var gained: int = int(summary.get("tilesClaimed", 0)) if whole else ground[1]
	var towns_lost: int = maxi(int(summary.get("townsLost", 0)), int(counts.get("TOWN_LOST", 0))) if whole else int(counts.get("TOWN_LOST", 0))
	var towns_taken: int = maxi(int(summary.get("townsCaptured", 0)), int(counts.get("TOWN_CAPTURED", 0))) if whole else int(counts.get("TOWN_CAPTURED", 0))
	var afcs: int = maxi(_afcs(summary.get("featuresLost")), ground[2]) if whole else ground[2]
	var built: int = maxi(int(summary.get("buildingsCompleted", 0)), int(counts.get("BUILDING_COMPLETED", 0))) if whole else int(counts.get("BUILDING_COMPLETED", 0))
	var waystations: int = maxi(int(summary.get("waystationsActivated", 0)), int(counts.get("WAYSTATION_ACTIVATED", 0))) if whole else int(counts.get("WAYSTATION_ACTIVATED", 0))
	var coin: float = roundf(float(timeline.get("goldRaidedFromYou", 0)) if whole else raided)
	var lines: Array = []
	var results: Array = []
	var opens := func(verb: String) -> Array: return [" · %s " % verb if not results.is_empty() else "%s " % verb.capitalize(), ""]
	if camps > 0:
		results.append_array([opens.call("took"), ["an Insurgent camp" if camps == 1 else "%d Insurgent camps" % camps, "camps"]])
	if built > 0:
		results.append_array([opens.call("built"), [_plural(built, "structure"), "built"]])
	if waystations > 0:
		results.append_array([opens.call("activated"), [_plural(waystations, "waystation"), "waystations"]])
	var won: Array = []
	if gained > 0:
		won.append([_tiles(gained), "gained"])
	if towns_taken > 0:
		won.append([towns[0] if towns_taken == 1 and towns.size() == 1 and towns[0] != "" else _plural(towns_taken, "town"), "towns_taken"])
	if not won.is_empty():
		results.append(opens.call("gained"))
		results.append_array(HudScreenChronicleFigures.joined(won))
	if not results.is_empty():
		lines.append(results + [[".", ""]])
	lines.append_array(HudScreenChronicleMarches.lines(HudScreenChronicleMarches.open(s.session, s.started_at, since), attack_cost))
	var gone: Array = []
	if lost > 0:
		gone.append([_tiles(lost), "lost"])
	if towns_lost > 0:
		gone.append([_plural(towns_lost, "town"), "towns_lost"])
	if afcs > 0:
		gone.append(["your AFC" if afcs == 1 else "%d AFCs" % afcs, "afcs"])
	if not gone.is_empty():
		lines.append([["Lost ", ""]] + HudScreenChronicleFigures.joined(gone) + [[".", ""]])
	var notice := HudScreenBase.as_dict(s.session.player.get("respawnNotice"))
	if String(notice.get("reasonCode", "")) == "eliminated" and float(notice.get("at", 0)) > since:
		var spawn := String(notice.get("spawnTileKey", "")).split(",")
		if spawn.size() == 2 and spawn[0].is_valid_int() and spawn[1].is_valid_int():
			lines.append([["Wiped out · ", ""], ["new start at (%s, %s)" % [spawn[0], spawn[1]], "at:%s,%s" % [spawn[0], spawn[1]]], [".", ""]])
		else:
			lines.append([["Wiped out · new start given.", ""]])
	if coin > 0.0:
		lines.append([["%s coin raided" % _count(coin), "raided"], [".", ""]])
	return lines


## awayDurationText: "45m", "9h", "2d 3h".
static func away_text(ms: float) -> String:
	var minutes := maxi(1, roundi(ms / 60000.0))
	if minutes < 60:
		return "%dm" % minutes
	var hours := minutes / 60
	if hours < 24:
		return "%dh" % hours
	return "%dd %dh" % [hours / 24, hours % 24] if hours % 24 > 0 else "%dd" % (hours / 24)


## welcomeBackLines, when the summary came after the read watermark.
static func welcome(s: HudScreenChronicle) -> Array:
	var back := s.session.welcome_back
	if back.is_empty() or float(back.get("at", 0)) <= s.away_since:
		return []
	var parts := PackedStringArray()
	for entry: Array in [["goldEarned", "+%s coin"], ["manpowerRefilled", "+%s manpower"], ["flagsDrawn", "%s manpower to flags"]]:
		if float(back.get(entry[0], 0)) >= 1.0:
			parts.append(String(entry[1]) % _count(float(back[entry[0]])))
	var lines: Array = []
	if not parts.is_empty():
		lines.append("Away %s: %s." % [away_text(maxf(0.0, float(back.get("elapsedMs", 0)))), " · ".join(parts)])
	if back.get("incomeCapped") == true:
		lines.append("Coin stopped after 24h away.")
	lines.append_array(land_lines(HudScreenBase.as_dict(back.get("land")), s.session.name_of))
	lines.append_array(manifest_line(float(s.session.player.get("gold", 0)), _next_manifest_cost(s.session), float(back.get("goldEarned", 0))))
	return lines


## awayNewsSince (client-welcome-back.ts): after a night away the news starts when the player left, so their own
## work from the evening before doesn't open it.
static func news_since(since: float, back: Dictionary) -> float:
	var at := float(back.get("at", 0))
	var elapsed := float(back.get("elapsedMs", 0))
	return maxf(since, at - elapsed) if at > since and elapsed >= 8.0 * 3600000.0 else since


## awayNewsUntil: when the player came back, so what they did since isn't "while away". INF when the news runs from the last look.
static func news_until(since: float, back: Dictionary) -> float:
	return float(back.get("at", 0)) if news_since(since, back) > since else INF


## manifestLine: the coin that came in while away made the difference.
static func manifest_line(gold: float, cost: float, earned: float) -> Array:
	return ["Coin now covers the next Manifest."] if cost >= 0.0 and gold >= cost and gold - earned < cost else []


## nextManifestCost: every Manifest costs the same at any moment. -1 when none can be commissioned.
static func _next_manifest_cost(session: LiveSession) -> float:
	var owned := HudScreenBase.as_array(session.player.get("techIds"))
	var choices := HudScreenBase.as_array(session.tech_choices)
	# All locked: there is no next one to cover (commissionableManifestCost).
	if not session.tech_catalog.any(func(tech: Variant) -> bool: return tech is Dictionary and HudScreenManifestData.state_of(tech, owned, choices) == "available"):
		return -1.0
	for tech: Variant in session.tech_catalog:
		if tech is Dictionary and String(tech.get("id", "")) not in owned:
			return float(HudScreenManifestData.needs(tech).get("gold", -1))
	return -1.0


## longAbsenceUnseen (client-welcome-back.ts): news since `seen`, a night away, and something came in.
static func long_absence(back: Dictionary, seen: float) -> bool:
	return float(back.get("at", 0)) > seen and float(back.get("elapsedMs", 0)) >= 8.0 * 3600000.0 and (float(back.get("goldEarned", 0)) >= 1.0 or float(back.get("manpowerRefilled", 0)) >= 1.0)


## quietNightLine: a night away with no fight and nothing lost, while the timeline covers all of it.
static func quiet_night(timeline: Dictionary, since: float, back: Dictionary, happened: Array) -> Array:
	if not long_absence(back, since) or float(back.get("elapsedMs", 0)) > float(timeline.get("to", 0)) - float(timeline.get("from", 0)):
		return []
	if happened.any(func(line: String) -> bool: return line.begins_with("Lost") or line.begins_with("Wiped") or line.contains("coin raided")):
		return []
	for card: Variant in timeline.get("cards", []):
		if card is Dictionary and float(card.get("occurredAt", 0)) > since and String(card.get("kind", "")) in ["COMBAT", "COMBAT_GROUP", "SIEGE", "TOWN_LOST"]:
			return []
	return ["Nobody attacked you."]


## awayLandLines: what the whole absence cost and who took it ({} until away for more than 36h).
static func land_lines(land: Dictionary, name_of: Callable) -> Array:
	if land.is_empty():
		return []
	var parts := PackedStringArray()
	if int(land.get("tilesBefore", 0)) != int(land.get("tilesNow", 0)):
		parts.append("land %s → %s tiles" % [_count(float(land.get("tilesBefore", 0))), _count(float(land.get("tilesNow", 0)))])
	if int(land.get("townsBefore", 0)) != int(land.get("townsNow", 0)):
		parts.append("towns %d → %d" % [int(land.get("townsBefore", 0)), int(land.get("townsNow", 0))])
	var lines: Array = [] if parts.is_empty() else ["Since you left: %s." % " · ".join(parts)]
	var takers: Array = []
	for entry: Variant in land.get("takenBy", []):
		if entry is Dictionary:
			var id := String(entry.get("playerId", ""))
			var known := String(name_of.call(id))
			takers.append("%s (%s)" % ["a rival House" if known == id else known, _count(float(entry.get("tiles", 0)))])
	if not takers.is_empty():
		lines.append("Taken since you left by %s." % _names(takers))
	return lines


## timelineSpanText: "36 hours", how far back this timeline reaches.
static func span_text(timeline: Dictionary) -> String:
	var hours := maxi(1, roundi((float(timeline.get("to", 0)) - float(timeline.get("from", 0))) / 3600000.0))
	return "%d hour%s" % [hours, "" if hours == 1 else "s"]


## "Since you last looked", unless the timeline starts later than that: then
## how long the player was gone, or what it covers (chronicleHeadlineTitle).
static func headline_title(timeline: Dictionary, since: float, back: Dictionary) -> String:
	var from := float(timeline.get("from", 0))
	var to := float(timeline.get("to", 0))
	# The night fits in the timeline: what came before it, the player was there for, however long ago they last looked.
	var left := news_since(since, back)
	if left > since and left >= from:
		return "While you were away"
	if since >= from:
		return "Since you last looked"
	var elapsed := float(back.get("elapsedMs", 0))
	if float(back.get("at", 0)) > since and elapsed > to - from:
		return "You were away %s" % away_text(elapsed)
	return "Last %s only · last looked %s ago" % [span_text(timeline), away_text(to - since)] if since > 0.0 else "Last %s only" % span_text(timeline)


## The timeline without what the player did after coming back, when the headline is about the night away.
static func night_of(timeline: Dictionary, since: float, back: Dictionary) -> Dictionary:
	if headline_title(timeline, since, back) != "While you were away":
		return timeline
	var until := news_until(since, back)
	var night := timeline.duplicate()
	night["cards"] = HudScreenBase.as_array(timeline.get("cards")).filter(func(card: Variant) -> bool: return card is Dictionary and float(card.get("occurredAt", 0)) <= until)
	return night


## .v2c-headline, or null when there is nothing to say.
static func headline(s: HudScreenChronicle, whole: Dictionary) -> Control:
	var timeline := night_of(whole, s.away_since, s.session.welcome_back)
	var told := events(s, timeline)
	var happened: Array = told.map(HudScreenChronicleFigures.line_text)
	happened = happened + quiet_night(timeline, s.news_since(), s.session.welcome_back, happened)
	var away := welcome(s)
	var title := headline_title(timeline, s.away_since, s.session.welcome_back)
	var lines := away + (["Last %s:" % span_text(timeline)] if title.begins_with("You were away") and not happened.is_empty() else []) + happened
	if lines.is_empty():
		return null
	# A march still short of its target is no gain, so a night of losses keeps its alarm colour.
	var news := happened.filter(func(line: String) -> bool: return not line.begins_with("March on "))
	var first := String((happened if news.is_empty() else news)[0]) if not happened.is_empty() else ""
	var land := HudScreenBase.as_dict(s.session.welcome_back.get("land")) if not away.is_empty() else {}
	var loss_only := first.begins_with("Lost") or first.begins_with("Wiped") or (first == "" and float(land.get("tilesNow", 0)) < float(land.get("tilesBefore", 0)))
	var column := HudKit.column(4)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(s.text(title, HudKit.title_font, 13, HudKit.TEXT, true, 1.3, 0.78))
	var behind := HudScreenChronicleFigures.cards_behind(timeline, s.session.self_id, s.news_since())
	for at: int in lines.size():
		# The events close the list, a quiet night's line after them.
		var event := at - (lines.size() - happened.size())
		var parts: Array = told[event] if event >= 0 and event < told.size() else [[lines[at], ""]]
		column.add_child(HudScreenChronicleFigures.line(s, parts, behind))
	var box := s.pad(column, [12, 10, 12, 10], HudKit.CHIP, HudKit.EDGE, HudKit.RED_HI if loss_only else HudKit.GOLD)
	return s.pad(box, [14, 10, 14, 8])


# ---- victory-path progress ----

## selfShare (client-hud-v2-ranks.ts): the player's way to the win line, 0..1, or -1.
static func share(objective: Dictionary, me: String) -> float:
	if String(objective.get("leaderPlayerId", "")) == me:
		if objective.get("conditionMet") == true:
			return 1.0
		return clampf(float(objective["progress"]), 0.0, 1.0) if HudScreenTownsData.number(objective.get("progress")) else -1.0
	return clampf(float(objective["selfProgress"]), 0.0, 1.0) if HudScreenTownsData.number(objective.get("selfProgress")) else -1.0


static func _key(session: LiveSession) -> String:
	var season := String(session.season().get("seasonId", ""))
	return "%s|%s" % [season, session.self_id] if season != "" and session.self_id != "" else ""


static func _snapshot(session: LiveSession, now: float) -> Dictionary:
	var paths := {}
	for objective: Variant in session.season_victory:
		if objective is Dictionary:
			var mine := share(objective, session.self_id)
			if mine >= 0.0:
				paths[String(objective.get("id", ""))] = mine
	var out := {"at": now, "paths": paths}
	var rank := HudRankNotice.own_rank(session.leaderboard, session.self_id)
	if rank > 0:
		out["rank"] = rank
		var score: Variant = HudRankNotice.own_entry(session.leaderboard, session.self_id).get("score")
		if score != null:
			out["score"] = float(score)
	return out


## chronicleRankMove: [before, now] against the end of the last visit, or [] when unchanged or unknown.
static func rank_move(session: LiveSession) -> Array:
	if String(_visit.get("key", "")) != _key(session) or not (_visit.get("baseline") is Dictionary):
		return []
	var before := int(_visit["baseline"].get("rank", 0))
	var now := HudRankNotice.own_rank(session.leaderboard, session.self_id)
	return [] if before <= 0 or now <= 0 or before == now else [before, now]


## rankScoreText (client-hud-v2-chronicle-progress.ts): why, as far as the scores say, or "".
static func rank_why(session: LiveSession) -> String:
	var move := rank_move(session)
	var entry := HudRankNotice.own_entry(session.leaderboard, session.self_id)
	if move.is_empty() or not _visit["baseline"].has("score") or entry.get("score") == null:
		return ""
	var before := float(_visit["baseline"]["score"])
	var now := float(entry["score"])
	var was := HudScreenTownText.fmt(before)
	var current := HudScreenTownText.fmt(now)
	var text := "Your score is still %s" % current if was == current else "Your score %s → %s" % [was, current]
	return text + " · other Houses grew faster" if int(move[1]) > int(move[0]) and now >= before else text


static func _path(key: String) -> String:
	return STORE % key.md5_text()


## recordVisitProgress: remembers the figures about once a minute; after a gap
## of VISIT_GAP_MS the newest remembered figures become the baseline.
static func record(session: LiveSession) -> void:
	var key := _key(session)
	var now := session.now_ms()
	# The standings can arrive after the victory race: whichever comes second is remembered at once.
	var rank_is_news := HudRankNotice.own_rank(session.leaderboard, session.self_id) > 0 and not HudScreenBase.as_dict(_visit.get("latest")).has("rank")
	var race_is_news := _recorded_without_race and not session.season_victory.is_empty()
	if key == "" or (String(_visit.get("key", "")) == key and not rank_is_news and not race_is_news and now >= _recorded_at and now - _recorded_at < RECORD_EVERY_MS):
		return
	var current := _snapshot(session, now)
	# A House on no victory path still has a rank to remember.
	var no_paths := (current["paths"] as Dictionary).is_empty()
	if no_paths and not current.has("rank"):
		return
	var held: Dictionary = _visit if String(_visit.get("key", "")) == key else _load(key)
	if String(held.get("key", "")) != key:
		held = {"key": key}
	var latest: Variant = held.get("latest")
	if latest is Dictionary and now - float(latest.get("at", 0)) > VISIT_GAP_MS:
		held = {"key": key, "baseline": latest}
	# The victory race can arrive after the standings: remembered figures stay until it does.
	if no_paths and latest is Dictionary:
		current["paths"] = HudScreenBase.as_dict(latest.get("paths"))
	held["latest"] = current
	_visit = held
	_recorded_at = now
	_recorded_without_race = session.season_victory.is_empty()
	var file := FileAccess.open(_path(key), FileAccess.WRITE)
	if file != null:
		file.store_string(JSON.stringify(held))


static func _load(key: String) -> Dictionary:
	if not FileAccess.file_exists(_path(key)):
		return {}
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(_path(key)))
	return parsed if parsed is Dictionary and String(parsed.get("key", "")) == key else {}


## progressDeltas: paths whose whole percent moved since the baseline, biggest first.
static func deltas(session: LiveSession) -> Array:
	if String(_visit.get("key", "")) != _key(session) or not (_visit.get("baseline") is Dictionary):
		return []
	var before_paths := HudScreenBase.as_dict(_visit["baseline"].get("paths"))
	var out: Array = []
	for objective: Variant in session.season_victory:
		if not (objective is Dictionary):
			continue
		var id := String(objective.get("id", ""))
		var now_share := share(objective, session.self_id)
		if not before_paths.has(id) or now_share < 0.0:
			continue
		var before := roundi(float(before_paths[id]) * 100.0)
		var now := roundi(now_share * 100.0)
		if before != now:
			out.append({"name": String(objective.get("name", id)), "before": before, "now": now})
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return absi(a["now"] - a["before"]) > absi(b["now"] - b["before"]))
	return out.slice(0, PROGRESS_CAP)


## .v2c-progress: one button that opens Ranks, or null when no path moved.
static func progress(s: HudScreenChronicle) -> Control:
	var moved := deltas(s.session)
	if moved.is_empty():
		return null
	var column := HudKit.column(2)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(s.text(PROGRESS_HEADING, HudKit.mono_font, 10, HudKit.MUTED, true, 1.3, 1.2))
	for entry: Dictionary in moved:
		var line := HudKit.row(8)
		line.mouse_filter = Control.MOUSE_FILTER_IGNORE
		line.add_child(s.text(String(entry["name"]), HudKit.body_regular_font, 13, HudKit.TEXT, true, 1.35))
		var gain: bool = int(entry["now"]) > int(entry["before"])
		line.add_child(s.text("%d%% → %d%%" % [entry["before"], entry["now"]], HudKit.mono_bold_font, 13, HudKit.GREEN_HI if gain else HudKit.RED_HI, false, 1.35))
		column.add_child(line)
	return _opens_ranks(s, column)


## .v2c-rank-move: the rank move in one row right under the headline, or null. Under every unread result it was missed.
static func rank_row(s: HudScreenChronicle) -> Control:
	var ranked := rank_move(s.session)
	if ranked.is_empty():
		return null
	var place := HudKit.row(8)
	place.mouse_filter = Control.MOUSE_FILTER_IGNORE
	place.add_child(s.text("Rank since your last visit", HudKit.body_regular_font, 13, HudKit.TEXT, true, 1.35))
	place.add_child(s.text("#%d → #%d" % ranked, HudKit.mono_bold_font, 13, HudKit.GREEN_HI if int(ranked[1]) < int(ranked[0]) else HudKit.RED_HI, false, 1.35))
	var why := rank_why(s.session)
	if why == "":
		return _opens_ranks(s, place)
	var column := HudKit.column(2)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(place)
	column.add_child(s.text(why, HudKit.body_regular_font, 12, HudKit.MUTED, true, 1.35))
	return _opens_ranks(s, column)


static func _opens_ranks(s: HudScreenChronicle, content: Control) -> Control:
	var box := s.pad(content, [12, 8, 12, 8], HudKit.CHIP, HudKit.EDGE, HudScreenChronicle.AETHER)
	box.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	box.tooltip_text = "Open Ranks"
	box.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
			s.host.open("Ranks"))
	return s.pad(box, [14, 8, 14, 8])
