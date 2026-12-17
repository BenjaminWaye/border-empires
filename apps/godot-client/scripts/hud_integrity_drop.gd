class_name HudIntegrityDrop
extends RefCounted
## The Integrity drop notice for the whole session (client-integrity-drop-notice.ts
## and -tracker.ts): fed by every PLAYER_UPDATE that carries the server's
## integrityPct, it keeps only drops of MIN_PTS or more from the last level
## shown (or reached), batched for BATCH_MS so a run of captures gives one
## notice, at most one per COOLDOWN_MS. An INIT starts a new baseline. The
## Integrity panel shows `notice` as its "Why it fell" card.

signal changed

const MIN_PTS := 3.0
const BATCH_MS := 5000.0
const COOLDOWN_MS := 120000.0

## The latest notice (HudIntegrityDropCause.notice), empty until one is raised.
var notice: Dictionary = {}
var _session: LiveSession
## The level a drop is measured from: {pct, owned, garrisoned, open}.
var _baseline: Variant = null
var _drop_seen_at: Variant = null
var _last_notice_at := -INF
## Hole and thin-line keys at the baseline.
var _baseline_keys: Variant = null
var _fresh := false
## Bumped to drop a pending wait timer.
var _wait := 0


func start(session: LiveSession) -> void:
	if _session == session:
		return
	_session = session
	session.raw.connect(_on_raw)
	session.player_changed.connect(_on_player)


func _on_raw(type: String, body: Dictionary) -> void:
	if type == "INIT":
		reset()
	elif type == "PLAYER_UPDATE" and (body.get("integrityPct") is float or body.get("integrityPct") is int):
		_fresh = true


## Runs after the update is applied, so T/Ts/Es are this update's.
func _on_player() -> void:
	if _fresh:
		_fresh = false
		_observe()


## resetIntegrityDropTracking: the next fresh value is a new baseline, never a drop.
func reset() -> void:
	_baseline = null
	_drop_seen_at = null
	_last_notice_at = -INF
	_baseline_keys = null
	_fresh = false
	_wait += 1


func _snapshot() -> Variant:
	var player := _session.player
	var pct: Variant = player.get("integrityPct")
	if not player.has("T") or not (pct is float or pct is int) or is_nan(float(pct)):
		return null
	return {"pct": float(pct), "owned": int(player["T"]), "garrisoned": int(player.get("Ts", 1)), "open": float(player.get("Es", 4))}


func _observe() -> void:
	var snapshot: Variant = _snapshot()
	if snapshot == null or _session.world == null:
		return
	var had_baseline := _baseline != null
	var now := _session.now_ms()
	var decision := _decide(snapshot, now)
	if not had_baseline:
		_baseline_keys = HudIntegrityDropCause.keys(HudIntegrityDropCause.scan(HudPanelIntegrityShape.new(_session)))
	if decision["kind"] == "wait":
		_wait += 1
		var ticket := _wait
		Engine.get_main_loop().create_timer(float(decision["ms"]) / 1000.0).timeout.connect(func() -> void:
			if ticket == _wait:
				_observe())
		return
	if decision["kind"] != "notice":
		return
	var found := HudIntegrityDropCause.scan(HudPanelIntegrityShape.new(_session))
	notice = HudIntegrityDropCause.notice(decision["before"], decision["after"], found, _baseline_keys, now)
	_baseline_keys = HudIntegrityDropCause.keys(found)
	changed.emit()


## observeIntegrity: "none", "wait" (ms) or "notice" (before, after).
func _decide(snapshot: Dictionary, now: float) -> Dictionary:
	if _baseline == null or snapshot["pct"] >= _baseline["pct"]:
		_baseline = snapshot
		_drop_seen_at = null
		return {"kind": "none"}
	if _baseline["pct"] - snapshot["pct"] < MIN_PTS:
		return {"kind": "none"}
	if _drop_seen_at == null:
		_drop_seen_at = now
	var ready_at := maxf(float(_drop_seen_at) + BATCH_MS, _last_notice_at + COOLDOWN_MS)
	if now < ready_at:
		return {"kind": "wait", "ms": ready_at - now}
	var before: Dictionary = _baseline
	_baseline = snapshot
	_drop_seen_at = null
	_last_notice_at = now
	return {"kind": "notice", "before": before, "after": snapshot}
