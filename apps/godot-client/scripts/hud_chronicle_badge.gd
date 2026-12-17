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


func start(session: LiveSession) -> void:
	if _started or session.init.is_empty():
		return
	_started = true
	var seen: Variant = session.init.get("activitySeen")
	if seen is Dictionary:
		_seen_at = float(seen.get("lastActivitySeenAt", 0))
	session.raw.connect(_on_raw)
	session.send("REQUEST_PERSONAL_ACTIVITY")


func _on_raw(type: String, body: Dictionary) -> void:
	if type == "PERSONAL_ACTIVITY_TIMELINE" and body.get("timeline") is Dictionary:
		_timeline = body["timeline"]
	elif type == "ACTIVITY_SEEN_ACKNOWLEDGED" and (body.get("lastActivitySeenAt") is float or body.get("lastActivitySeenAt") is int):
		_seen_at = float(body["lastActivitySeenAt"])


## activityDashboardUnreadCount + unseenClientChangelogEntries.
func count() -> int:
	var unread := 0
	if _timeline is Dictionary and _timeline.get("cards") is Array:
		for card: Variant in _timeline["cards"]:
			if card is Dictionary and float(card.get("occurredAt", 0)) > _seen_at:
				unread += 1
	return unread + HudScreenChronicle.unseen_updates(HudScreenChronicle.updates_seen_at()).size()
