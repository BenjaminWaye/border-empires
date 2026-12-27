class_name HudRankNotice
extends RefCounted
## "#36 → #33" on the Ranks bubble after our rank improves during a visit
## (client-rank-notice.ts). One notice per run of captures: a new rank has to
## hold before it counts. The first rank after an INIT is only the starting
## point, so signing in or reconnecting never shows one.

const GAIN_SETTLE_MS := 12000
const DROP_SETTLE_MS := 60000
const SHOW_MS := 10000

var _settled := 0
var _latest := 0
var _latest_since := 0
var _text := ""
var _until := 0
var _started := false


func start(session: LiveSession) -> void:
	if _started:
		return
	_started = true
	session.raw.connect(func(type: String, body: Dictionary) -> void: take(type, body, session.self_id, Time.get_ticks_msec()))


func take(type: String, body: Dictionary, me: String, now: int) -> void:
	if type in ["INIT", "SEASON_ROLLOVER"]:
		_settled = 0
		_text = ""
	elif type == "GLOBAL_STATUS_UPDATE" and body.get("leaderboard") is Dictionary:
		var rank := own_rank(body["leaderboard"], me)
		if rank < 1:
			return
		if _settled == 0:
			_settled = rank
			_latest = rank
			_latest_since = now
		elif rank != _latest:
			_latest = rank
			_latest_since = now


static func own_rank(board: Dictionary, me: String) -> int:
	var rows: Array = [board.get("selfOverall")]
	if board.get("overall") is Array:
		rows.append_array(board["overall"])
	for row: Variant in rows:
		if row is Dictionary and String(row.get("id", "")) == me:
			return int(row.get("rank", 0))
	return 0


## The notice to show now, or "". Settles a rank that has held long enough.
func text(now: int) -> String:
	if _settled == 0:
		return ""
	var held := now - _latest_since
	if _latest < _settled and held >= GAIN_SETTLE_MS:
		_text = "#%d → #%d" % [_settled, _latest]
		_until = now + SHOW_MS
		_settled = _latest
	elif _latest > _settled and held >= DROP_SETTLE_MS:
		_settled = _latest
	return _text if now < _until else ""
