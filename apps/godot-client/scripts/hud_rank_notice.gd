class_name HudRankNotice
extends RefCounted
## "#36 → #33 · past Umberly" on the Ranks bubble after our rank improves during a visit
## (client-rank-notice.ts). One notice per run of captures: a new rank has to
## hold before it counts. The first rank after an INIT is only the starting
## point, so signing in or reconnecting never shows one.

const GAIN_SETTLE_MS := 12000
const DROP_SETTLE_MS := 60000
const SHOW_MS := 10000
const PASSED_NAME_MAX := 16

var _settled := 0
var _latest := 0
## Our score at the settled rank and now; -1 while unknown.
var _settled_score := -1.0
var _score := -1.0
var _latest_since := 0
var _text := ""
var _until := 0
var _started := false
var _announced := false
## Ids above us at the settled rank and now, and the best-placed House passed since.
var _ahead := {}
var _ahead_now := {}
var _passed := ""


func start(session: LiveSession) -> void:
	if _started:
		return
	_started = true
	session.raw.connect(func(type: String, body: Dictionary) -> void: take(type, body, session.self_id, Time.get_ticks_msec()))


func take(type: String, body: Dictionary, me: String, now: int) -> void:
	if type in ["INIT", "SEASON_ROLLOVER"]:
		_settled = 0
		_text = ""
		_announced = false
	elif type == "GLOBAL_STATUS_UPDATE" and body.get("leaderboard") is Dictionary:
		var rank := own_rank(body["leaderboard"], me)
		if rank < 1:
			return
		_ahead_now = _houses(body["leaderboard"], me, rank)
		_passed = _past(body["leaderboard"], rank)
		_score = float(own_entry(body["leaderboard"], me).get("score", -1.0))
		if _settled == 0:
			_ahead = _ahead_now
			_settled = rank
			_settled_score = _score
			_latest = rank
			_latest_since = now
		elif rank != _latest:
			_latest = rank
			_latest_since = now


static func _houses(board: Dictionary, me: String, rank: int) -> Dictionary:
	var out := {}
	for row: Variant in board["overall"] if board.get("overall") is Array else []:
		if row is Dictionary and String(row.get("id", "")) != me and int(row.get("rank", 0)) < rank:
			out[String(row.get("id", ""))] = true
	return out


## passedHouse: above us at the settled rank, below us now.
func _past(board: Dictionary, rank: int) -> String:
	var best := {}
	for row: Variant in board["overall"] if board.get("overall") is Array else []:
		if row is Dictionary and _ahead.has(String(row.get("id", ""))) and int(row.get("rank", 0)) > rank and (best.is_empty() or int(row["rank"]) < int(best["rank"])):
			best = row
	var name := String(best.get("name", "")).trim_prefix("House ")
	return name.left(PASSED_NAME_MAX - 1) + "…" if name.length() > PASSED_NAME_MAX else name


static func own_rank(board: Dictionary, me: String) -> int:
	return int(own_entry(board, me).get("rank", 0))


static func own_entry(board: Dictionary, me: String) -> Dictionary:
	var rows: Array = [board.get("selfOverall")]
	if board.get("overall") is Array:
		rows.append_array(board["overall"])
	for row: Variant in rows:
		if row is Dictionary and String(row.get("id", "")) == me:
			return row
	return {}


## The notice to show now, or "". Settles a rank that has held long enough.
func text(now: int) -> String:
	if _settled == 0:
		return ""
	var held := now - _latest_since
	if _latest < _settled and held >= GAIN_SETTLE_MS:
		_text = "#%d → #%d%s" % [_settled, _latest, " · past %s" % _passed if _passed != "" else ""]
		_ahead = _ahead_now
		_until = now + SHOW_MS
		_settled = _latest
		_settled_score = _score
		_announced = true
	elif _latest > _settled and held >= DROP_SETTLE_MS:
		if _announced:  # a rank we announced is corrected, or Ranks contradicts it
			var outgrown := _score >= 0.0 and _settled_score >= 0.0 and _score >= _settled_score
			_text = "#%d → #%d%s" % [_settled, _latest, " · others grew faster" if outgrown else ""]
			_until = now + SHOW_MS
		_ahead = _ahead_now
		_settled = _latest
		_settled_score = _score
	return _text if now < _until else ""
