class_name SocialState
extends Node
## Everything the server tells this player about other Houses beyond the
## treaties LiveSession keeps: House threads and their unread counts, AI
## stances and prices, resource trade offers, gifts, cosmetics, hint and guide
## state, and who has been met. It lives under the session and follows
## `session.raw`; nothing is applied before the server says so.

const DATA_PATH := "res://data/social.json"
const SYNC_EVERY_MS := 300000.0
const MET_MAX := 500
const SOCIAL_ERRORS := [
	"DIPLOMACY_NOT_MET", "RESOURCE_TRADE_FAILED", "TRUCE_LOCKED_OUT", "TRUCE_BONDED", "TRUCE_OFFER_COOLDOWN", "ALLIANCE_OFFER_COOLDOWN",
	"TRUCE_REQUEST_PENDING", "ALLIANCE_REQUEST_PENDING", "TRUCE_EXISTS", "ALLIANCE_EXISTS", "TRUCE_EXTENSION_CAP", "TRUCE_REQUEST_INVALID",
	"ALLIANCE_REQUEST_INVALID", "DIPLOMACY_OFFER_WITHDRAWN", "DIPLOMACY_SETTLEMENT_FAILED", "OFFER_SETTLING", "OFFER_MISSING",
	"RESOURCE_TERMS_CONFIRMATION_REQUIRED", "GUEST_DIPLOMACY_LOCKED", "COURT_TRUCE_BINDING", "OFFER_NOTE_REFUSED",
	"COSMETIC_INVALID", "COSMETIC_NOT_OWNED", "COSMETIC_LIMIT", "COSMETIC_RATE_LIMITED",
	"COLOR_INVALID", "COLOR_TAKEN", "DISPLAY_NAME_LIMIT", "COLOR_LIMIT", "NAME_TAKEN",
]

static var _data := {}

var session: LiveSession
var screens: Node
var envoy: SocialEnvoy
## Fealty accepts on their way, and the second tap a second liege asks for.
var fealty := SocialFealty.new()
var war: SocialWar
var test_act := ""
var guide: SocialGuide
## The House the Deal and Messages screens are about, and a deal to start from.
var focus_id := ""
var draft := {}
## The House whose envoy truce was just accepted (client-ai-envoy-accepted.ts), until the server confirms it, and
## when: after ACCEPT_NOTE_MS it is a leftover of a refused send, not this request.
const ACCEPT_NOTE_MS := 30000
var _envoy_note := {}
## House id -> {entries, canMessage, blockedReason, blockedByMe}.
var threads := {}
var unread := {}
var activity := {}
var refusal := {}
var pending_text := {}
var report_notice := {}
var on_screen := ""
## House id -> the server's DIPLOMACY_STANCE reply.
var stances := {}
var offers: Array = []
var gift_result := {}
var cosmetics := {"owned": [], "selected": {}, "crestChangeUsed": false, "loaded": false}
var player_cosmetics := {}
## dismissedHints, hintsMuted, guideStatus, guideSteps, guideSeasonId...
var hints := {}
var met := {}
var alliance_breaks: Array = []
var truce_breaks: Array = []
var cooldowns: Array = []
## The last refusal in this area: {code, message, at}.
var last_error := {}
var _met_sent := -1
var _synced_at := -1.0e12
var _scan := 0.0


static func of(live: LiveSession) -> SocialState:
	var found := live.get_node_or_null("SocialState") as SocialState
	if found != null:
		return found
	var made := SocialState.new()
	made.name = "SocialState"
	made.session = live
	live.add_child(made)
	return made


## The exported tables (crests, cosmetics, achievements, tips, envoy lines).
static func data() -> Dictionary:
	if _data.is_empty() and FileAccess.file_exists(DATA_PATH):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(DATA_PATH))
		_data = parsed if parsed is Dictionary else {}
	return _data


func _ready() -> void:
	session.raw.connect(_on_raw)
	envoy = SocialEnvoy.new()
	envoy.state = self
	add_child(envoy)
	war = SocialWar.new(self)
	guide = SocialGuide.new()
	guide.state = self
	add_child(guide)
	SocialNotices.attach(self)
	if not session.init.is_empty():
		_take_init(session.init)


## Called once the HUD's screen host exists: the first-contact card and the
## guide's hint cards are drawn over the HUD beside it.
func attach_ui(screen_host: Node) -> void:
	screens = screen_host
	var card := SocialEnvoyCard.new()
	screen_host.get_parent().add_child(card)
	card.setup(self)
	var game: Variant = screen_host.get("game")
	var guide_card := SocialGuideCard.new()
	screen_host.get_parent().add_child(guide_card)
	screen_host.get_parent().move_child(guide_card, card.get_index())
	var blockers: Variant = game.host.hud.blockers if game != null and game.host != null and game.host.hud != null else null
	guide_card.setup(self, blockers)
	var dock := SocialOfferDock.new()
	screen_host.get_parent().add_child(dock)
	screen_host.get_parent().move_child(dock, guide_card.get_index())
	dock.setup(self, blockers)
	if game != null and game.host != null and game.host.hud != null:
		game.host.hud.blockers.append(card)
		# --house=<player id>: the House the Deal / Messages test shots open on.
		focus_id = String(game.host._args.get("house", ""))
		# --draft=<json> fills the Deal screen; --act=send presses its send button, --act=say:<text> sends a letter;
		# --press=<label>|<label> presses those buttons in turn (social_press.gd).
		var given := String(game.host._args.get("draft", ""))
		var parsed: Variant = JSON.parse_string(given) if given != "" else null
		draft = parsed if parsed is Dictionary else {}
		test_act = String(game.host._args.get("act", ""))
		SocialPress.run(self, String(game.host._args.get("press", "")))


func season_id() -> String:
	return String(session.season().get("seasonId", ""))


func supports(type: String) -> bool:
	var list: Variant = session.init.get("supportedMessageTypes")
	return not (list is Array) or type in list


func _take_init(body: Dictionary) -> void:
	var player: Dictionary = body.get("player", {})
	_take_hints(player)
	player_cosmetics = (body.get("playerCosmetics", {}) as Dictionary).duplicate(true) if body.get("playerCosmetics") is Dictionary else {}
	alliance_breaks = body.get("activeAllianceBreaks", []) if body.get("activeAllianceBreaks") is Array else []
	truce_breaks = body.get("truceBreaksThisSeason", []) if body.get("truceBreaksThisSeason") is Array else []
	if supports("REQUEST_COSMETICS"):
		session.send("REQUEST_COSMETICS")
	if supports("RESOURCE_TRADE_SYNC"):
		session.send("RESOURCE_TRADE_SYNC")
	sync_threads(true)


func _take_hints(source: Dictionary) -> void:
	for key: String in ["dismissedHints", "hintsMuted", "onboardingChecklistCompleted", "musterUnlockedSeasonId", "dashboardQuietedSeasonId", "guideStatus", "guideSteps", "guideSeasonId", "metPlayerIds", "metPlayersSeasonId"]:
		if source.has(key):
			hints[key] = source[key]
	if String(hints.get("metPlayersSeasonId", "")) == season_id():
		for id: Variant in hints.get("metPlayerIds", []):
			met[String(id)] = true
		if _met_sent < 0:
			_met_sent = met.size()


func _process(delta: float) -> void:
	mark_visit(DisplayServer.window_get_mode() != DisplayServer.WINDOW_MODE_MINIMIZED)
	_scan += delta
	if _scan < 2.0 or session.init.is_empty():
		return
	_scan = 0.0
	refresh_met()
	if session.now_ms() - _synced_at > SYNC_EVERY_MS:
		sync_threads(true)


## Dates this visit for "While you were away". Before INIT the clock is still this device's own.
func mark_visit(visible: bool) -> void:
	if not session.init.is_empty():
		HudScreenChronicleLapsed.beat(session.now_ms(), visible)


func touched() -> void:
	session.social_changed.emit()


# ---- contact ---------------------------------------------------------------

func allies() -> Array:
	var ids: Array = []
	for entry: Variant in session.social.get("allies", []):
		var id := String(entry.get("id", entry.get("playerId", ""))) if entry is Dictionary else String(entry)
		if id != "":
			ids.append(id)
	return ids


func truce_with(id: String) -> Dictionary:
	for entry: Variant in session.social.get("activeTruces", []):
		if entry is Dictionary and String(entry.get("otherPlayerId", "")) == id:
			return entry
	return {}


func agreements() -> Array:
	var rows: Variant = session.player.get("resourceTradeAgreements")
	return rows if rows is Array else []


## Grows the met set from land in view and every pact or offer either way, as
## the web client's client-met-players.ts does, and stores it on the account.
func refresh_met() -> void:
	var before := met.size()
	var me := session.self_id
	var add := func(id: Variant) -> void:
		var text := String(id) if id != null else ""
		if text != "" and text != me and not text.begins_with("barbarian") and met.size() < MET_MAX:
			met[text] = true
	for id: String in envoy.seen_owners:
		add.call(id)
	for id: Variant in allies():
		add.call(id)
	for key: String in ["activeTruces"]:
		for row: Variant in session.social.get(key, []):
			if row is Dictionary:
				add.call(row.get("otherPlayerId"))
	for row: Variant in truce_breaks:
		if row is Dictionary:
			add.call(row.get("targetPlayerId"))
	for row: Variant in alliance_breaks:
		if row is Dictionary:
			add.call(row.get("otherPlayerId"))
	for key: String in ["allianceRequests", "outgoingAllianceRequests", "truceRequests", "outgoingTruceRequests"]:
		for row: Variant in session.social.get(key, []):
			if row is Dictionary:
				add.call(row.get("fromPlayerId"))
				add.call(row.get("toPlayerId"))
	for id: String in threads:
		if not (threads[id].get("entries", []) as Array).is_empty():
			add.call(id)
	if met.size() != before:
		touched()
	if met.size() != _met_sent and met.size() > 0 and season_id() != "" and supports("SET_HINT_STATE"):
		_met_sent = met.size()
		session.send("SET_HINT_STATE", {"metPlayerIds": met.keys(), "metPlayersSeasonId": season_id()})


## Houses a deal can be offered to (the gateway refuses the rest).
func contact_ids() -> Dictionary:
	var ids := met.duplicate()
	for id: Variant in allies():
		ids[String(id)] = true
	for row: Variant in session.social.get("activeTruces", []):
		if row is Dictionary:
			ids[String(row.get("otherPlayerId", ""))] = true
	for row: Variant in offers:
		ids[String(row.get("fromPlayerId", ""))] = true
		ids[String(row.get("toPlayerId", ""))] = true
	for row: Variant in agreements():
		if row is Dictionary:
			ids[String(row.get("proposerId", ""))] = true
			ids[String(row.get("targetId", ""))] = true
	ids.erase(session.self_id)
	ids.erase("")
	return ids


## Our side with a House as the gateway recorded it: "SWEAR", "DEMAND" or "".
func fealty_with(id: String) -> String:
	return SocialFealty.recorded(session.social, allies(), session.self_id, id)


## The side a deal with a House starts on; sizes only pick it for a new offer.
func starting_fealty(id: String) -> String:
	var by_size := "DEMAND" if tiles_of(session.self_id) > tiles_of(id) else "SWEAR"
	return SocialFealty.starting_side(session.social, allies(), session.self_id, id, by_size)


func sworn_elsewhere(id: String) -> bool:
	return not SocialFealty.lieges(session.social, allies(), session.self_id, id).is_empty()


## "Already sworn to Ada. Accepting adds another liege.", or "".
func second_liege_note(request: Dictionary) -> String:
	return fealty.second_liege_note(session.social, allies(), session.self_id, request, session.name_of, session.now_ms())


func tiles_of(id: String) -> int:
	for entry: Variant in session.leaderboard.get("overall", []):
		if entry is Dictionary and String(entry.get("id", "")) == id:
			return int(entry.get("tiles", 0))
	var own: Variant = session.leaderboard.get("selfOverall")
	return int(own.get("tiles", 0)) if own is Dictionary and String(own.get("id", "")) == id else -1


## {kind, label, ending} as empireStance() gives it. War is not derived here.
func stance(id: String) -> Dictionary:
	var now := session.now_ms()
	if id in allies():
		return {"kind": "ally", "label": ally_label(id), "ending": false}
	var truce := truce_with(id)
	if not truce.is_empty():
		if SocialTerms.ending_soon(truce, now):
			return {"kind": "truce", "label": "Truce ends %s" % SocialTerms.remaining(float(truce.get("endsAt", 0)), now), "ending": true}
		return {"kind": "truce", "label": "Truce %s" % SocialTerms.remaining(float(truce.get("endsAt", 0)), now), "ending": false}
	if war != null and id in war.opponents():
		return {"kind": "war", "label": "War", "ending": false}
	return {"kind": "met", "label": "Met", "ending": false}


func ally_label(id: String) -> String:
	return SocialFealty.ally_label(fealty_with(id))


func crest_of(id: String) -> String:
	var look: Variant = player_cosmetics.get(id)
	return String(look.get("crest", "")) if look is Dictionary else ""


# ---- threads ---------------------------------------------------------------

func sync_threads(force := false) -> void:
	if not supports("HOUSE_THREADS_SYNC") or (not force and session.now_ms() - _synced_at < 30000.0):
		return
	_synced_at = session.now_ms()
	session.send("HOUSE_THREADS_SYNC")


func open_thread(id: String) -> void:
	on_screen = id
	unread.erase(id)
	session.send("HOUSE_THREAD_OPEN", {"targetPlayerId": id})


func total_unread() -> int:
	var sum := 0
	for id: String in unread:
		sum += int(unread[id])
	return sum


func send_message(id: String, text: String) -> void:
	pending_text[id] = text
	refusal.erase(id)
	session.send("HOUSE_THREAD_SEND", {"targetPlayerId": id, "text": text})


func request_stance(id: String) -> void:
	session.send("DIPLOMACY_STANCE_REQUEST", {"targetPlayerName": session.name_of(id), "targetPlayerId": id})
	if supports("RESOURCE_TRADE_SYNC"):
		session.send("RESOURCE_TRADE_SYNC")


func set_hint_state(fields: Dictionary) -> void:
	session.send("SET_HINT_STATE", fields)


# ---- server messages -------------------------------------------------------

func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"INIT":
			_take_init(body)
			if on_screen != "":
				open_thread(on_screen)
			if focus_id != "":
				request_stance(focus_id)
		"HOUSE_THREADS_SUMMARY":
			var counts: Dictionary = body.get("unread", {})
			var keep := {}
			for id: String in counts:
				if id != on_screen and int(counts[id]) > 0:
					keep[id] = int(counts[id])
			unread = keep
			activity = body.get("activity", {})
		"HOUSE_THREAD":
			var id := String(body.get("otherPlayerId", ""))
			threads[id] = {"entries": body.get("entries", []), "canMessage": bool(body.get("canMessage", false)), "blockedReason": String(body.get("blockedReason", "")), "blockedByMe": bool(body.get("blockedByMe", false))}
			unread.erase(id)
		"HOUSE_THREAD_ENTRY":
			var id := String(body.get("otherPlayerId", ""))
			var entry: Dictionary = body.get("entry", {})
			if threads.has(id):
				var rows: Array = threads[id]["entries"]
				rows.append(entry)
				while rows.size() > 50:
					rows.pop_front()
			var mine := String(entry.get("fromPlayerId", "")) == session.self_id
			if mine:
				refusal.erase(id)
				pending_text.erase(id)
			elif String(entry.get("kind", "")) == "message":
				if on_screen == id and screens != null and screens.call("is_open"):
					session.send("HOUSE_THREAD_READ", {"targetPlayerId": id})
				else:
					unread[id] = int(unread.get(id, 0)) + 1
		"HOUSE_THREAD_REFUSED":
			refusal[String(body.get("otherPlayerId", ""))] = String(body.get("message", ""))
		"HOUSE_REPORT_RESULT":
			report_notice[String(body.get("otherPlayerId", ""))] = String(body.get("message", ""))
		"DIPLOMACY_STANCE":
			var id := String(body.get("targetPlayerId", ""))
			if id != "":
				stances[id] = body
		"DIPLOMACY_GIFT_RESULT":
			gift_result = body.duplicate()
			gift_result["at"] = session.now_ms()
		"RESOURCE_TRADE_UPDATE":
			offers = body.get("offers", []) if body.get("offers") is Array else []
		"ALLIANCE_UPDATE":
			alliance_breaks = body.get("activeAllianceBreaks", alliance_breaks)
		"TRUCE_UPDATE":
			truce_breaks = body.get("truceBreaksThisSeason", truce_breaks)
			cooldowns = body.get("offerCooldowns", cooldowns)
		"COSMETICS_STATE":
			cosmetics["owned"] = body.get("owned", [])
			cosmetics["selected"] = body.get("selected", {})
			if body.has("crestChangeUsed"):
				cosmetics["crestChangeUsed"] = bool(body["crestChangeUsed"])
			cosmetics["loaded"] = true
		"PLAYER_STYLE":
			if body.get("cosmetics") is Dictionary:
				player_cosmetics[String(body.get("playerId", ""))] = body["cosmetics"]
			else:
				return
		"HINT_STATE_SET":
			_take_hints(body)
		"ERROR":
			if not (String(body.get("code", "")) in SOCIAL_ERRORS):
				return
			last_error = {"code": String(body.get("code", "")), "message": String(body.get("message", "")), "at": session.now_ms()}
		_:
			return
	touched()


func note_envoy_accepted(treaty: String, id: String) -> void:
	_envoy_note = {"treaty": treaty, "house": id, "at": Time.get_ticks_msec()}


## True when this confirmed request is an envoy's terms just accepted, however often it is repeated.
func envoy_accepted(treaty: String, request: Dictionary) -> bool:
	if String(_envoy_note.get("treaty", "")) != treaty or String(_envoy_note.get("house", "")) != String(request.get("toPlayerId", "")):
		return false
	if _envoy_note.has("request"):
		return _envoy_note["request"] == String(request.get("id", ""))
	if Time.get_ticks_msec() - int(_envoy_note["at"]) >= ACCEPT_NOTE_MS:
		return false
	_envoy_note["request"] = String(request.get("id", ""))
	return true
