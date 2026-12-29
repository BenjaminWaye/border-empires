class_name ChargeState
extends Node
## This House's charges as the client keeps them (client-house-charges-state.ts
## and the flags in client-house-charges-bubble.ts / -profile-tip.ts): the last
## HOUSE_CHARGES push, the keep choice's draft, the charge Show on map
## highlights, and what the player has already been told. Child of the
## LiveSession; ChargeState.of(session) finds or makes it. Nothing is applied
## before the server confirms a keep.

signal changed

const SECTION := "charges"
const KINDS := ["CHARTER", "SEAT", "SURVEY", "DESERT", "TUNDRA", "RELIC", "CORRECTION", "METROPOLIS"]
const RARITIES := ["COMMON", "RARE", "MYTHIC"]
const CALLOUT_MS := 6000.0
const POINTER_MS := 8000.0

var session: LiveSession
var game: LiveGame
## The last HOUSE_CHARGES message (dealtAt, choiceClosesAt, charges); null before the deal.
var payload: Variant = null
## Ids ticked in the keep choice but not yet saved; null when there is no draft.
var draft: Variant = null
## The charge Show on map highlights ("" for none).
var focus_id := ""
var callout_until := 0.0
## dealtAt of the deal whose cards were opened in this session (the guide's charges step).
var opened_deal := -1.0
## The charge on the map when the cards were last seen open (focusWhileOpen, tutorial-guide-charges-step.ts).
var _focus_while_open := ""
var _handled := false
var _handled_for := -1.0
var _pointer_until := 0.0
var _pointer_seen := false
var _pointer_for := -1.0
var _tip_pending: Variant = null
var _revision := 0


static func of(live: LiveSession) -> ChargeState:
	var found := live.get_node_or_null("ChargeState") as ChargeState
	if found != null:
		return found
	var made := ChargeState.new()
	made.name = "ChargeState"
	made.session = live
	live.add_child(made)
	live.raw.connect(made._on_raw)
	return made


func _on_raw(type: String, body: Dictionary) -> void:
	if type == "HOUSE_CHARGES":
		apply(body)


## Applies one HOUSE_CHARGES message; false (state untouched) for a malformed one.
func apply(body: Dictionary) -> bool:
	if not (body.get("charges") is Array) or not _number(body.get("dealtAt")) or not _number(body.get("choiceClosesAt")):
		return false
	var charges: Array = []
	for entry: Variant in body["charges"]:
		var parsed := _parse(entry)
		if not parsed.is_empty():
			charges.append(parsed)
	payload = {"dealtAt": float(body["dealtAt"]), "choiceClosesAt": float(body["choiceClosesAt"]), "charges": charges}
	_revision += 1
	if draft is Array and _key(draft) == _key(kept_ids()):
		draft = null
	changed.emit()
	return true


static func _number(value: Variant) -> bool:
	return (value is float or value is int) and is_finite(float(value))


static func _parse(value: Variant) -> Dictionary:
	if not (value is Dictionary) or not (value.get("id") is String) or not (value.get("title") is String):
		return {}
	var circle: Variant = value.get("searchCircle")
	if not (String(value.get("kind", "")) in KINDS) or not (String(value.get("rarity", "")) in RARITIES) or not (circle is Dictionary):
		return {}
	if not _number(circle.get("x")) or not _number(circle.get("y")) or not _number(circle.get("radius")):
		return {}
	var out: Dictionary = value.duplicate()
	var targets: Array = []
	for target: Variant in value.get("targets", []) if value.get("targets") is Array else []:
		if target is Dictionary and target.get("key") is String and target.get("name") is String and _number(target.get("x")) and _number(target.get("y")):
			targets.append(target)
	out["targets"] = targets
	out["renown"] = float(value["renown"]) if _number(value.get("renown")) else 1.0
	out["kept"] = value.get("kept") == true
	out["held"] = value.get("held") == true
	out["size"] = float(value["size"]) if _number(value.get("size")) else 0.0
	return out


static func _key(ids: Array) -> String:
	var sorted := ids.duplicate()
	sorted.sort()
	return "|".join(PackedStringArray(sorted))


# ---- reading ---------------------------------------------------------------

func has_payload() -> bool:
	return payload is Dictionary


func now() -> float:
	return session.now_ms()


## The charges, each rival House under the name the client knows it by now.
func charges() -> Array:
	if not has_payload():
		return []
	var out: Array = []
	for charge: Dictionary in payload["charges"]:
		out.append(_live_named(charge))
	return out


func _live_named(charge: Dictionary) -> Dictionary:
	if String(charge.get("kind", "")) != "CORRECTION" or (charge["targets"] as Array).is_empty():
		return charge
	var first: Dictionary = charge["targets"][0]
	var key := String(first.get("key", ""))
	if not key.begins_with("house:"):
		return charge
	var live := _known_name(key.substr(6))
	if live == "" or live == String(first["name"]):
		return charge
	var out := charge.duplicate()
	var targets: Array = (charge["targets"] as Array).duplicate()
	var renamed: Dictionary = first.duplicate()
	renamed["name"] = live
	targets[0] = renamed
	out["targets"] = targets
	out["title"] = ChargeText.title_for("CORRECTION", targets)
	return out


func _known_name(id: String) -> String:
	for entry: Variant in session.init.get("playerStyles", []) if session.init.get("playerStyles") is Array else []:
		if entry is Dictionary and String(entry.get("id", "")) == id and String(entry.get("name", "")).strip_edges() != "":
			return String(entry["name"]).strip_edges()
	if session.territory != null and session.territory.ids.has(id):
		return session.name_of(id)
	return ""


func kept_ids() -> Array:
	var out: Array = []
	for charge: Dictionary in charges():
		if charge["kept"] == true:
			out.append(charge["id"])
	return out


func wanted() -> int:
	return mini(ChargeText.KEPT, charges().size())


## The keep choice is open: before it closes, with more charges than can be kept.
func choosing() -> bool:
	return has_payload() and now() < float(payload["choiceClosesAt"]) and charges().size() > wanted()


func current_draft() -> Array:
	return draft if draft is Array else kept_ids()


func draft_changed() -> bool:
	return _key(current_draft()) != _key(kept_ids())


## Once the choice closes a charge that was not kept is discarded from the deck.
func in_deck(charge: Dictionary) -> bool:
	if not has_payload():
		return false
	if charge["kept"] == true or now() < float(payload["choiceClosesAt"]):
		return true
	for entry: Dictionary in payload["charges"]:
		if entry["kept"] == true:
			return false
	return true


func deck() -> Array:
	var all := charges()
	if choosing():
		return all
	return all.filter(func(charge: Dictionary) -> bool: return in_deck(charge))


func focused() -> Dictionary:
	if focus_id == "":
		return {}
	for charge: Dictionary in charges():
		if charge["id"] == focus_id:
			return charge if in_deck(charge) else {}
	return {}


## Changes whenever the payload or the highlight does; map layers key their rebuilds on it.
func revision() -> int:
	return _revision


# ---- the keep choice -------------------------------------------------------

## The draft after a tap on `id`. While the server keeps its default pair (the first cards dealt) and the player
## has not touched the cards, a tap on a card set aside starts their own pick from that card.
func pick(id: String) -> void:
	var all := charges()
	var kept := kept_ids()
	var want := wanted()
	var next: Array
	if draft == null and not (id in kept) and kept.size() == want:
		var defaults := all.slice(0, want).map(func(charge: Dictionary) -> Variant: return charge["id"])
		if defaults.all(func(entry: Variant) -> bool: return entry in kept):
			next = [id]
			draft = next
			changed.emit()
			return
	next = current_draft().duplicate()
	if id in next:
		next.erase(id)
	else:
		next.append(id)
	draft = next
	changed.emit()


## Sends the keep; the draft stays until the server's push confirms it.
func save() -> bool:
	if not (draft is Array) or session.client == null or not session.client.is_open():
		return false
	_tip_pending = {"dealtAt": float(payload["dealtAt"]), "key": _key(draft)} if str(FlowStore.read(SECTION, _scoped("tip"), "")) != str(int(payload["dealtAt"])) else null
	session.command("CHOOSE_HOUSE_CHARGES", {"keptIds": draft})
	return true


## The "Charges kept" tip shows once the server's kept list is the one saved, with nothing unsaved.
func tip_shown() -> bool:
	return _tip_pending is Dictionary and not draft_changed() and draft == null and _tip_pending["dealtAt"] == float(payload["dealtAt"]) and _tip_pending["key"] == _key(kept_ids())


func dismiss_tip() -> void:
	if _tip_pending is Dictionary:
		FlowStore.write(SECTION, _scoped("tip"), str(int(_tip_pending["dealtAt"])))
	_tip_pending = null
	changed.emit()


func request_callout() -> void:
	callout_until = Time.get_ticks_msec() + CALLOUT_MS


func callout_active() -> bool:
	return Time.get_ticks_msec() < callout_until


# ---- Show on map -----------------------------------------------------------

func show_on_map(charge: Dictionary) -> void:
	_focus_while_open = ""
	focus_id = String(charge["id"])
	_revision += 1
	ChargeFit.frame(self, charge)
	changed.emit()


func clear_focus() -> void:
	focus_id = ""
	_revision += 1
	changed.emit()


# ---- what the player has been told ----------------------------------------

func _scoped(key: String) -> String:
	return "%s:%s" % [key, session.self_id]


## The server keeps the first two charges until the House chooses, so any other kept set is a keep it made.
func keep_chosen() -> bool:
	var all := charges()
	for i in all.size():
		if (all[i]["kept"] == true) != (i < ChargeText.KEPT):
			return true
	return false


## The House has a keep to make that it has not looked at.
func unhandled() -> bool:
	return has_payload() and choosing() and not _is_handled()


func _is_handled() -> bool:
	var dealt := float(payload["dealtAt"])
	if _handled_for != dealt:
		_handled_for = dealt
		_handled = keep_chosen() or str(FlowStore.read(SECTION, _scoped("handled"), "")) == str(int(dealt))
	return _handled


func mark_handled() -> void:
	if not has_payload():
		return
	_is_handled()
	_handled = true
	FlowStore.write(SECTION, _scoped("handled"), str(int(payload["dealtAt"])))


## The Charges screen opened on this deal.
func note_opened() -> void:
	if has_payload():
		opened_deal = float(payload["dealtAt"])
		_focus_while_open = focus_id


## guideChargesStage (tutorial-guide-charges-step.ts): how far the keep choice has got, `open` while the cards are up.
## Closing the cards with nothing unsaved accepts the pair the server keeps, unless Show on map closed them;
## opening them again and closing does.
func guide_stage(open: bool) -> String:
	if not has_payload():
		return "undealt"
	if not choosing() or keep_chosen():
		return "settled"
	if open:
		note_opened()  # also when the deal arrives with the screen already open
		if not draft_changed():
			return "choosing"
		return "save" if current_draft().size() == wanted() else "picking"
	if opened_deal != float(payload["dealtAt"]):
		return "sealed"
	return "away" if draft_changed() or (focus_id != "" and focus_id != _focus_while_open) else "settled"


func handled() -> bool:
	return has_payload() and _is_handled()


## Docked once there is nothing new to announce: the charges were opened, or the choice is over.
func docked() -> bool:
	return has_payload() and not (payload["charges"] as Array).is_empty() and not unhandled()


## Whether the crest pointer shows now: the first call after the charges were put away starts it, once per deal.
func pointer_showing() -> bool:
	var dealt := float(payload["dealtAt"])
	if _pointer_for != dealt:
		_pointer_for = dealt
		_pointer_seen = str(FlowStore.read(SECTION, _scoped("pointer"), "")) == str(int(dealt))
		_pointer_until = 0.0
	if not _pointer_seen:
		_pointer_seen = true
		_pointer_until = Time.get_ticks_msec() + POINTER_MS
		FlowStore.write(SECTION, _scoped("pointer"), str(int(dealt)))
	return Time.get_ticks_msec() < _pointer_until


func pointer_active() -> bool:
	return Time.get_ticks_msec() < _pointer_until


## Whether the docked cards show the Show on map note.
func focus_shown() -> bool:
	return not focused().is_empty()
