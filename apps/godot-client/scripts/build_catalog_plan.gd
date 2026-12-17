class_name BuildCatalogPlan
extends Node
## The development queue's "planned" tier (client-development-queue.ts
## queueDevelopmentAction, shared dev-queue.ts): the server holds the first
## DEV_QUEUE_SERVER_CAP entries; up to DEV_QUEUE_CLIENT_CAP more wait on this
## device (the web keeps them in localStorage) and go to the server, oldest
## first, as its queue frees. Kept per player in user://.

const SERVER_CAP := 20  # DEV_QUEUE_SERVER_CAP
const CLIENT_CAP := 40  # DEV_QUEUE_CLIENT_CAP
const CHECK_EVERY := 1.0

var session: LiveSession
var entries: Array = []
var _owner_id := ""
var _clock := 0.0


## The plan for this session, attached under it on first use.
## Hook: live_game.gd setup, so planned entries drain without the Town screen open.
static func of(live: LiveSession) -> BuildCatalogPlan:
	var found := live.get_node_or_null("BuildCatalogPlan") as BuildCatalogPlan
	if found == null:
		found = BuildCatalogPlan.new()
		found.name = "BuildCatalogPlan"
		found.session = live
		live.add_child(found)
	found._load()
	return found


static func server_queue(live: LiveSession) -> Array:
	var queue: Variant = live.player.get("devQueue")
	return queue if queue is Array else []


## Sends DEV_QUEUE_ENQUEUE, or keeps the entry planned when the server's tier is
## full (or entries already wait here). "" when both tiers are full or it is
## already queued; "planned" when kept here.
static func enqueue(live: LiveSession, entry: Dictionary) -> String:
	var plan := of(live)
	var key := String(entry.get("tileKey", ""))
	for each: Variant in server_queue(live) + plan.entries:
		if each is Dictionary and String(each.get("tileKey", "")) == key and String(each.get("kind", "")) == String(entry.get("kind", "")):
			return ""
	if server_queue(live).size() < SERVER_CAP and plan.entries.is_empty():
		return live.command("DEV_QUEUE_ENQUEUE", entry)
	if plan.entries.size() >= CLIENT_CAP:
		return ""
	plan.entries.append(entry.duplicate())
	plan._save()
	return "planned"


func planned_at(key: String) -> int:
	for i in entries.size():
		if String(entries[i].get("tileKey", "")) == key:
			return i
	return -1


## moveQueuedEntryToFront for a planned entry: first of the planned tier, and
## moved to the front of the server's queue (DEV_QUEUE_MOVE_TO_FRONT) once sent.
func front(key: String) -> void:
	var at := planned_at(key)
	if at >= 0:
		var entry: Dictionary = entries[at]
		entries.remove_at(at)
		entry["front"] = true
		entries.push_front(entry)
		_save()


func cancel(key: String) -> void:
	var at := planned_at(key)
	if at >= 0:
		entries.remove_at(at)
		_save()


func _process(delta: float) -> void:
	_clock += delta
	if _clock < CHECK_EVERY or session == null or session.self_id == "":
		return
	_clock = 0.0
	_load()
	var changed := false
	# isQueuedDevelopmentActionStillValid, in short: the tile must still be ours.
	for i in range(entries.size() - 1, -1, -1):
		var tile: Dictionary = session.tile(session.world.width * int(entries[i].get("y", 0)) + int(entries[i].get("x", 0))) if session.world != null else {}
		if not tile.is_empty() and String(tile.get("ownerId", "")) != session.self_id:
			entries.remove_at(i)
			changed = true
	var room := SERVER_CAP - server_queue(session).size()
	while room > 0 and not entries.is_empty() and session.player.has("devQueue"):
		var entry: Dictionary = entries.pop_front()
		var front := bool(entry.get("front", false))
		entry.erase("front")
		session.command("DEV_QUEUE_ENQUEUE", entry)
		if front:
			session.command("DEV_QUEUE_MOVE_TO_FRONT", {"tileKey": entry["tileKey"]})
		room -= 1
		changed = true
	if changed:
		_save()


func _file() -> String:
	return "user://dev_plan_%s.json" % session.self_id.validate_filename()


func _load() -> void:
	if session == null or session.self_id == "" or _owner_id == session.self_id:
		return
	_owner_id = session.self_id
	entries = []
	if FileAccess.file_exists(_file()):
		var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(_file()))
		if saved is Array:
			entries = saved.filter(func(e: Variant) -> bool: return e is Dictionary)


func _save() -> void:
	if session == null or session.self_id == "":
		return
	var file := FileAccess.open(_file(), FileAccess.WRITE)
	if file != null:
		file.store_string(JSON.stringify(entries))
