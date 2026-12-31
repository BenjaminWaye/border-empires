class_name HudChronicleBadge
extends RefCounted
## The Chronicle bubble's count from session start (chronicleBadgeCount):
## timeline cards newer than lastActivitySeenAt plus unseen release notes.
## Like the web it asks for the personal timeline once, on the session's first
## INIT (client-network.ts), and then follows every timeline and seen
## acknowledgement the server sends, whoever asked for it.

var _timeline: Variant = null
var _seen_at := 0.0
var _started := false
## True once per session: the player has unread activity, so the Chronicle opens itself (applyPersonalActivityTimelineMessage).
var opens := false
var _first_login := false
var _session: LiveSession
## How long anything waits for the report before going ahead without it (POPUP_PENDING_DASHBOARD_GRACE_MS).
const BRIEFING_GRACE_MS := 10000
static var _due_until := 0


## The login's report is still on its way, or about to open.
static func briefing_due() -> bool:
	return Time.get_ticks_msec() < _due_until


func start(session: LiveSession) -> void:
	if _started or session.init.is_empty():
		return
	_started = true
	_session = session
	var seen: Variant = session.init.get("activitySeen")
	if seen is Dictionary:
		_seen_at = float(seen.get("lastActivitySeenAt", 0))
	# A season's first login stays quiet; the server remembers it, so later ones open the report on any device.
	var season := String(session.season().get("seasonId", ""))
	var player: Variant = session.init.get("player")
	_first_login = season != "" and String((player as Dictionary).get("dashboardQuietedSeasonId", "") if player is Dictionary else "") != season
	if _first_login:
		session.send("SET_HINT_STATE", {"dashboardQuietedSeasonId": season})
	_due_until = Time.get_ticks_msec() + BRIEFING_GRACE_MS
	session.raw.connect(_on_raw)
	session.send("REQUEST_PERSONAL_ACTIVITY")


func _on_raw(type: String, body: Dictionary) -> void:
	if type == "PERSONAL_ACTIVITY_TIMELINE" and body.get("timeline") is Dictionary:
		var first := _timeline == null
		_timeline = body["timeline"]
		if first:
			opens = not _first_login and (unread() > 0 or HudScreenChronicleAway.long_absence(_session.welcome_back, _seen_at))
			if not opens:
				_due_until = 0
	elif type == "ACTIVITY_SEEN_ACKNOWLEDGED" and (body.get("lastActivitySeenAt") is float or body.get("lastActivitySeenAt") is int):
		_seen_at = float(body["lastActivitySeenAt"])


## Whether to open the Chronicle now; true once, and whatever waited for it may go on once that screen is closed.
func take_open() -> bool:
	if not opens:
		return false
	opens = false
	_due_until = 0
	return true


## activityDashboardUnreadCount.
func unread() -> int:
	var total := 0
	if _timeline is Dictionary and _timeline.get("cards") is Array:
		for card: Variant in _timeline["cards"]:
			if card is Dictionary and float(card.get("occurredAt", 0)) > _seen_at:
				total += 1
	return total


## activityDashboardUnreadCount + unseenClientChangelogEntries.
func count() -> int:
	return unread() + HudScreenChronicle.unseen_updates(HudScreenChronicle.updates_seen_at()).size()
