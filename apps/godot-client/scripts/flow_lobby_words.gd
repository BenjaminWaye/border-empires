class_name FlowLobbyWords
extends RefCounted
## The join card's wording and figures, apart from the card so they can be
## checked: client-join-season-late-join.ts, client-join-now-html.ts,
## client-season-lobby-panel.ts, client-sector-list/.

const DAY_MS := 86400000.0
const LANDING_MANPOWER_RESERVE := 2000.0
## STARTING_CAPITAL_MANPOWER_REGEN_PER_MINUTE (packages/shared/src/config.ts).
const CATCH_UP_PER_MINUTE := 0.4
const SLOW_HINT_S := 10

static func wait_hint(elapsed_s: int) -> String:
	return ("Taking longer than usual, still working... %ds" if elapsed_s >= SLOW_HINT_S else "Usually takes just a few seconds... %ds") % maxi(elapsed_s, 0)


static func countdown(remaining_ms: float) -> String:
	var total := maxi(ceili(remaining_ms / 1000.0), 0)
	if total >= 3600:
		return "%d:%02d:%02d" % [total / 3600, total % 3600 / 60, total % 60]
	return "%d:%02d" % [total / 60, total % 60]


## "low", "moderate" or "high" (contestDifficulty). `leader_tiles` < 0: unknown.
static func difficulty(day: int, leader_tiles: float) -> String:
	if leader_tiles >= 0.0:
		if leader_tiles >= 500.0:
			return "high"
		return "moderate" if leader_tiles >= 150.0 or maxi(day, 1) >= 8 else "low"
	if day <= 0:
		return "high"
	return "high" if day >= 8 else ("moderate" if day >= 3 else "low")


## The late-join paragraphs (lateJoinWarningHtml); ** marks bold.
static func warning_lines(now_ms: float, started_ms: float, single: bool, leader_tiles: float) -> Array:
	var lines := []
	var day := 0
	if started_ms > 0.0:
		day = int(floor(maxf(0.0, now_ms - started_ms) / DAY_MS)) + 1
		var catch_up := floorf(maxf(0.0, now_ms - started_ms) / 60000.0 * CATCH_UP_PER_MINUTE)
		lines.append("This Sector Contest is on **day %d**." % day)
		var extra := " (%s landing reserve plus %s for the time you missed)" % [FlowKit.number(LANDING_MANPOWER_RESERVE), FlowKit.number(catch_up)] if catch_up > 0.0 else ""
		lines.append("You land with **%s extra manpower**%s." % [FlowKit.number(LANDING_MANPOWER_RESERVE + catch_up), extra])
	var level := difficulty(day, leader_tiles)
	var leader := "" if leader_tiles < 0.0 else " The largest House holds %s tiles." % FlowKit.number(leader_tiles)
	var line := "**Difficulty: low.** The contest is young and the Houses are still small."
	if level == "moderate":
		line = "**Difficulty: moderate.**%s Expect border fights." % leader
	elif level == "high":
		line = "**Difficulty: high.**%s Expect to fight to hold ground." % leader
	if not single and level != "low":
		line += " You can wait for the next Sector Contest instead."
	lines.append(line)
	return lines


## One sector-list row from a /sector/board reply (boardRow).
static func board_row(key: String, name: String, board: Dictionary, here: bool, action: String) -> Dictionary:
	var number := int(board.get("sectorNumber", 0))
	var houses := int(board.get("houses", 0))
	var cap := int(board.get("maxHouses", 0))
	var detail := "%d of %d player Houses" % [houses, cap] if cap > 0 else "%d player Houses" % houses
	if int(board.get("aiHouses", 0)) > 0:
		detail += " + %d AI" % int(board["aiHouses"])
	var full := bool(board.get("full", false))
	var no_site := bool(board.get("noLandingSite", false))
	return {
		"key": key, "title": ("Sector #%03d · %s" % [number, name]) if number > 0 else name, "detail": detail, "here": here,
		"full": full, "noLandingSite": no_site,
		"fullReason": "" if not full else ("Full: no landing site left" if no_site else "Full: every House place is taken"),
		"action": "none" if full else action, "board": board,
	}
