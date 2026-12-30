class_name WelcomeBackStore
extends RefCounted
## Keeps the newest WELCOME_BACK (client-welcome-back.ts). The server sends it
## once, so an app closed and opened again moments later lost the night, and
## the Chronicle opened with the player's own work from the evening before.
## One small file for each contest and House.

const STORE := "user://welcome_back_%s.json"
const LONG_ABSENCE_MS := 8.0 * 3600000.0
## A few minutes' absence this soon after a night's is the same visit: it must not replace the night.
const SAME_VISIT_MS := 30.0 * 60000.0
const RELOAD_ABSENCE_MS := 5.0 * 60000.0

var _key := ""
var _unsaved := false


func take(session: LiveSession, type: String, body: Dictionary) -> void:
	_identify(session)
	if type != "WELCOME_BACK":
		return
	var next := body.duplicate()
	next["at"] = float(body.get("at", session.now_ms()))
	if not replaces(session.welcome_back, next):
		return
	session.welcome_back = next
	_unsaved = true
	_save(session)


static func replaces(held: Dictionary, next: Dictionary) -> bool:
	if held.is_empty():
		return true
	var gap := float(next["at"]) - float(held.get("at", -1.0))
	if gap <= 0.0:
		return false
	return not (float(held.get("elapsedMs", 0)) >= LONG_ABSENCE_MS and float(next.get("elapsedMs", 0)) < RELOAD_ABSENCE_MS and gap < SAME_VISIT_MS)


## Once the contest and House are known: this House's kept summary, unless a newer one is already here.
func _identify(session: LiveSession) -> void:
	var key := HudScreenChronicleAway._key(session)
	if key == "" or key == _key:
		return
	var known := _key != ""
	_key = key
	if known and not _unsaved:
		session.welcome_back = {}
	var kept := _load()
	if not kept.is_empty() and (session.welcome_back.is_empty() or not replaces(kept, session.welcome_back)):
		session.welcome_back = kept
	_save(session)


func _path() -> String:
	return STORE % _key.md5_text()


func _load() -> Dictionary:
	if not FileAccess.file_exists(_path()):
		return {}
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(_path()))
	return parsed if parsed is Dictionary else {}


func _save(session: LiveSession) -> void:
	if _key == "" or not _unsaved:
		return
	_unsaved = false
	var file := FileAccess.open(_path(), FileAccess.WRITE)
	if file != null:
		file.store_string(JSON.stringify(session.welcome_back))
