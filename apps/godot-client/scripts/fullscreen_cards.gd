class_name FullscreenCards
extends Node
## One full-screen card at a time (client-fullscreen-card-queue.ts): Town
## Captured, Waystation Activated, the occupation survey and the unlock
## celebration line up here; the next shows once the one on screen closes.
## While a screen, side panel or confirm sheet is open, or the player is
## mid-tap, no new card shows (client-notice-gate.ts); the queue looks again
## every 250 ms. Also owns the watchers that raise the cards from server
## messages, and the waystation Activate toasts over the map.

const HOLD_RETRY_MS := 250
## NOTICE_QUIET_MS: a card does not arrive under a tap.
const QUIET_MS := 700
const STORE := "user://fullscreen_cards.cfg"

static var current: FullscreenCards

var game: LiveGame
var session: LiveSession
var hud: Hud
var captures: TownCaptureWatch
var waystations: WaystationWatch
var unlocks: UnlockWatch
var survey: OccupationSurvey
var toasts: WaystationToasts
var pins: SurveyPins
## [{key, show: Callable -> FullscreenCard or null}], at most one per key.
var _queue: Array = []
var _active: FullscreenCard
var _active_key := ""
var _pressing := false
var _pressed_at := -100000
var _retry_at := 0
var _store: ConfigFile


static func attach(live_game: LiveGame) -> void:
	var cards := FullscreenCards.new()
	cards.game = live_game
	live_game.add_child(cards)


## activeFullscreenCard() !== undefined: the scout pill and other map
## chrome step aside while one is up.
static func showing() -> bool:
	return current != null and is_instance_valid(current._active)


## Whether a later town capture should carry the plate's capture mark: false
## for a capture that showed (or queued) the full card instead.
static func wants_mark(index: int) -> bool:
	return current == null or current.captures == null or current.captures.wants_mark(index)


## The plate's capture mark: opens that town's capture card. False when the
## town has no capture to show.
static func open_capture(index: int) -> bool:
	return current != null and current.captures != null and current.captures.open(index)


func _ready() -> void:
	current = self
	session = game.session
	hud = game.host.hud
	_store = ConfigFile.new()
	_store.load(STORE)
	captures = TownCaptureWatch.new(self)
	waystations = WaystationWatch.new(self)
	unlocks = UnlockWatch.new(self)
	survey = OccupationSurvey.new(self)
	waystations.seed()
	survey.seed()
	unlocks.seed()
	toasts = WaystationToasts.new()
	toasts.cards = self
	hud.add_child(toasts)
	# Over the map and its plates, under every HUD panel (the web's toast layer in the map box).
	var labels := hud.get_node_or_null("MapLabels")
	hud.move_child(toasts, labels.get_index() + 1 if labels != null else 0)
	pins = SurveyPins.new()
	pins.cards = self
	hud.add_child(pins)
	hud.move_child(pins, toasts.get_index() + 1)  # map-tip-pin-layer: over the toasts' map layer
	session.raw.connect(_on_raw)
	session.tiles_changed.connect(unlocks.tiles_changed)
	var args: Dictionary = game.host.get("_args")
	if args.has("cards-test"):
		FullscreenCardsTest.run(self, String(args["cards-test"]))


func _exit_tree() -> void:
	if current == self:
		current = null


func _on_raw(type: String, body: Dictionary) -> void:
	captures.take(type, body)
	waystations.take(type, body)
	unlocks.take(type, body)
	survey.take(type, body)


func read(section: String, key: String, fallback: Variant) -> Variant:
	return _store.get_value(section, key, fallback)


func write(section: String, key: String, value: Variant) -> void:
	_store.set_value(section, key, value)
	_store.save(STORE)


# ---- the queue ----------------------------------------------------------------

## enqueueFullscreenCard: shows now if the slot is free, else waits; a newer
## card of the same key replaces one still waiting.
func enqueue(key: String, show: Callable) -> void:
	for i in _queue.size():
		if _queue[i]["key"] == key:
			_queue[i] = {"key": key, "show": show}
			_flush()
			return
	_queue.append({"key": key, "show": show})
	_flush()


## tryClaimFullscreenCard: a card the player asked for (a pin tap) takes the
## slot only when nothing is showing or waiting; it skips the notice hold.
func try_claim(key: String, card: FullscreenCard, requested := false) -> bool:
	_flush()
	if showing() or not _queue.is_empty() or (not requested and held()):
		return false
	_mount(key, card)
	return true


func active_key() -> String:
	return _active_key if is_instance_valid(_active) else ""


func queued() -> int:
	return _queue.size()


## noticesHeld (client-notice-gate.ts): a press now or within 700 ms, a
## screen (Manifest, Diplomacy, a deal being drafted, Chronicle...), a side
## panel, or a sheet or dialog (confirm, profile edit, settings). The flight
## report is read first too (client-post-bootstrap-installs.ts).
func held() -> bool:
	if _pressing or Time.get_ticks_msec() - _pressed_at < QUIET_MS:
		return true
	if hud._screen != "" or HudChronicleBadge.briefing_due() or report_up(game):
		return true
	if game.screens != null and game.screens.has_method("is_open") and game.screens.call("is_open"):
		return true
	var flow := FlowGame.current
	if flow == null:
		return false
	if flow.settings != null and flow.settings.open:
		return true
	for node: Node in hud.get_children():
		if node is FlowDialog and (node as FlowDialog).is_open:
			return true
	return _modal_up(flow.found)


## The scout drone's report card is on the map.
static func report_up(live_game: LiveGame) -> bool:
	return report_on(live_game.orders.select.scout if live_game != null and live_game.orders != null and live_game.orders.select != null else null)


static func report_on(scout: OrdersScout) -> bool:
	return scout != null and scout.card_up()


## isPopupBlocked (client-popup-gate.ts, isMapUnobstructed): an auto-opening
## dialog covers the map — the founding card, the contest lobby, the
## fallen notice, the season end or its recap, the AFC-offline notice, the
## Chronicle (Activity and What's New live there). The Waystation Activated card waits
## for it; the survey's pins (and an open clue card) go meanwhile.
func popup_blocked() -> bool:
	if hud._screen == "Chronicle":  # the Activity dashboard, and What's New inside it
		return true
	var flow := FlowGame.current
	if flow == null:
		return false
	if flow.afc != null and flow.afc.is_open:
		return true
	if flow.season_end != null and flow.season_end.recap != null and flow.season_end.recap.open:
		return true
	for node: Control in [flow.found, flow.lobby, flow.fallen, flow.season_end]:
		if _modal_up(node):
			return true
	return false


static func _modal_up(node: Control) -> bool:
	if node == null:
		return false
	var modal: Variant = node.get("_modal")
	return modal is Control and (modal as Control).is_visible_in_tree()


func _flush() -> void:
	if is_instance_valid(_active):
		return
	_active = null
	_active_key = ""
	while not _queue.is_empty():
		if held():
			_retry_at = Time.get_ticks_msec() + HOLD_RETRY_MS
			return
		var next: Dictionary = _queue.pop_front()
		var card: Variant = (next["show"] as Callable).call()
		if card is FullscreenCard:
			_mount(next["key"], card)
			return


func _mount(key: String, card: FullscreenCard) -> void:
	_active = card
	_active_key = key
	hud.add_child(card)
	card.move_to_front()
	hud.blockers.append(card.backdrop)
	card.closed.connect(func() -> void:
		hud.blockers.erase(card.backdrop)
		if _active == card:
			_active = null
			_active_key = ""
		_flush.call_deferred())


func _process(_delta: float) -> void:
	unlocks.look()
	if _retry_at > 0 and Time.get_ticks_msec() >= _retry_at:
		_retry_at = 0
		_flush()
	if is_instance_valid(_active):
		_active.move_to_front()  # stays over panels that open later


func _input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		_pressing = event.pressed
		_pressed_at = Time.get_ticks_msec()
	elif event is InputEventScreenTouch:
		_pressing = event.pressed
		_pressed_at = Time.get_ticks_msec()


# ---- shared jumps -------------------------------------------------------------

## Camera to the tile and select it, as the web's onJumpToTown.
func jump(index: int) -> void:
	game.fly_to(index)
	game.host.call("_select_tile", Vector2i(index % session.world.width, index / session.world.width))
