class_name HudScreenPlayer
extends HudScreenBase
## Another House's profile (S10; renderProfile in client-hud-v2-screens.ts,
## client-hud-v2-profile.ts with a rival's input): the crest card (no pact /
## ally / truce / at war, rank, Diplomacy ▸, Show on map) beside this
## contest's numbers (gross coin, no Attack or Defense), career, trophies,
## galactic holdings, their pacts and charge cards. The Insurgents get their
## explainer instead (client-hud-v2-insurgents-profile.ts). Opened with
## HudScreenPlayer.show() from a tile owner's name, a Ranks row or the deal's
## "Profile ▸"; closing returns to the screen it came from (profileReturn).

const P := preload("res://scripts/hud_screen_profile_parts.gd")
const H := preload("res://scripts/hud_screen_player_parts.gd")
## PROFILE_RETURNS and the back label each shows (TITLES in client-hud-v2-screens.ts).
const RETURNS := {"Manifest": "Manifest", "AFC": "AFC Upgrades", "Diplomacy": "Diplomacy", "Deal": "Diplomacy", "Messages": "Diplomacy", "Ranks": "The Duke's Seat", "Chronicle": "Chronicle"}

## The House shown, and the screen to reopen when it closes ("" = the map).
static var target := ""
static var came_from := ""

var state: SocialState
var api: GalaxyApi
var help_open := false
var _wired := false
var _seen := -2  # one of their tiles we hold in view (-1 none); scanned once per open


## Opens `id`'s profile over whatever screen `screens` shows; your own id opens Your Empire.
static func show(screens: HudScreens, id: String) -> void:
	if id == "" or screens == null:
		return
	if id == screens.session.self_id:
		screens.open("Profile")
		return
	var from := screens._name if screens.is_open() else ""
	target = id
	if from == "Player":
		screens.refresh()
		return
	came_from = from if RETURNS.has(from) else ""
	screens.open("Player")


## The back button's word: where closing goes.
func back_label() -> String:
	return String(RETURNS.get(came_from, "Map"))


## Read by HudScreens on close: the screen to reopen, once.
func back_to() -> String:
	var back := came_from
	came_from = ""
	return back


func title() -> String:
	return "Insurgents" if insurgents() else "Profile"


func hint() -> String:
	return ""


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


func listens() -> Array:
	return ["player", "standings", "social"]


func insurgents() -> bool:
	return target.begins_with("barbarian")


func opened() -> void:
	state = SocialState.of(session)
	api = GalaxyApi.of(session)
	help_open = false
	_seen = -2
	if target == "" and game != null:  # --screen=Player --player-profile=<player id>: test shots
		target = String(game.host._args.get("player-profile", ""))
	if not _wired:
		_wired = true
		api.changed.connect(func(key: String) -> void:
			if key.begins_with("player-") and host.is_open():
				host.refresh())
	if insurgents():
		return  # no House: nothing to load (fetchActivePlayerProfileData)
	var id := target.uri_encode()
	api.need("player-career-" + target, "/hq/career/by-player/%s" % id, 60000.0, false)
	api.need("player-holdings-" + target, "/hq/galaxy/by-player/%s" % id, 60000.0, false)
	api.need("player-cards-" + target, "/hq/house-charges/cards/by-player/%s" % id, 60000.0, false)
	api.need("player-social-" + target, "/hq/social/by-player/%s" % id, 60000.0, false)


## A fetched reply: null while loading, else its body or {} when it failed.
func fetched(kind: String) -> Variant:
	var key := "player-%s-%s" % [kind, target]
	if not api.has(key):
		return null
	return api.body(key) if api.code(key) == 200 else {}


func shown_name() -> String:
	var named := player_name(target)
	return named if named != "" else "Empire"


## Their row in the standings, or {}.
func entry() -> Dictionary:
	for row: Variant in as_array(session.leaderboard.get("overall")):
		if row is Dictionary and String(row.get("id", "")) == target:
			return row
	return {}


## profileRelation: [words, kind] for the chip under the name.
func relation() -> Array:
	if target in state.allies():
		return [state.ally_label(target), "ally"]
	var truce := state.truce_with(target)
	if not truce.is_empty() and float(truce.get("endsAt", 0)) > session.now_ms():
		return ["Truce · %s left" % SocialTerms.remaining(float(truce["endsAt"]), session.now_ms()), "truce"]
	if state.war != null and target in state.war.opponents():
		return ["At war", "war"]
	return ["No pact", ""]


## hasDealContact: a House you haven't met takes no deal yet.
func met() -> bool:
	return state.contact_ids().has(target)


## hasSeenEmpireTile / nearestSeenEmpireTile: their held tile nearest the camera, or -1.
func seen_tile() -> int:
	if _seen != -2:
		return _seen
	_seen = -1
	var width := session.world.width
	var cam := Vector2(width * 0.5, session.world.height * 0.5)
	if game != null and game.host != null and game.host.get("rig") != null:
		var focus: Vector3 = game.host.rig.focus
		cam = Vector2(focus.x, focus.z)
	var best := INF
	for index: int in session.tiles:
		if String(session.tiles[index].get("ownerId", "")) != target:
			continue
		var d := Vector2(index % width, index / width).distance_squared_to(cam)
		if d < best:
			best = d
			_seen = index
	return _seen


## "Show on map": straight to the map (closeScreen toMap), on their nearest tile.
func show_on_map() -> void:
	var at := seen_tile()
	if at < 0:
		_seen = -2
		host.refresh()
		return
	came_from = ""
	fly(at)


func open_diplomacy() -> void:
	came_from = ""
	state.focus_id = target
	state.draft = {}
	host.open("Deal")


func build(body: VBoxContainer) -> void:
	var phone := host.is_phone()
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(scroll.get_v_scroll_bar())
	var width := host.body_width() if phone else host.body_width() - 340.0
	var main := HudKit.column(14)
	main.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if insurgents():
		main.add_child(P.grid(H.insurgent_panels(), width))
	else:
		_fill_main(main, width, phone)
	var hero := H.insurgent_hero(self) if insurgents() else H.hero(self)
	if phone:
		var page := HudKit.column(10)
		page.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		page.add_child(hero)
		page.add_child(main)
		scroll.add_child(page)
		body.add_child(scroll)
		return
	var line := HudKit.row(20)
	line.size_flags_vertical = Control.SIZE_EXPAND_FILL
	hero.custom_minimum_size.x = 320
	hero.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	line.add_child(hero)
	scroll.add_child(main)
	line.add_child(scroll)
	body.add_child(line)


func _fill_main(main: VBoxContainer, width: float, phone: bool) -> void:
	main.add_child(P.heading("This Sector Contest"))
	main.add_child(P.stats(_stat_cells(), 3 if phone else 5, width))
	var social: Variant = fetched("social")
	var panels := [H.career(self, fetched("career")), H.trophies(fetched("holdings")), H.holdings(fetched("holdings")), H.pacts(self, social)]
	var breaks := as_array(social.get("truceBreaksThisSeason")) if social is Dictionary else []
	if not breaks.is_empty():
		var lines: Array = []
		for row: Variant in breaks:
			if row is Dictionary:
				lines.append(P.list_row(String(row.get("targetPlayerName", "")), "", "", HudKit.MUTED, "", false, HudKit.RED_HI))
		var made := P.panel("Broken truces")
		made[1].add_child(P.list(lines))
		panels.append(made[0])
	main.add_child(P.grid(panels, width))
	main.add_child(P.heading("Charge Cards"))
	var cards: Variant = fetched("cards")
	if cards == null:
		main.add_child(P.none("Loading…"))
	elif as_array(cards.get("cards")).is_empty():
		main.add_child(P.none("No charge cards yet."))
	else:
		main.add_child(P.cards(as_array(cards.get("cards")).slice(0, 500), width))


## statsHtml without combat: a rival's coin is the leaderboard's gross figure.
func _stat_cells() -> Array:
	var row := entry()
	var has := not row.is_empty()
	var score := {"label": "Score", "value": "—"}
	if has:
		var coin := float(row.get("incomePerMinute", 0)) * HudScreenProfile.SCORE_INCOME_WEIGHT
		var manifests := float(row.get("techs", 0)) * HudScreenProfile.SCORE_MANIFEST_WEIGHT
		score = {"label": "Score", "value": num(float(row.get("score", 0))), "parts": ["Tiles %s · Coin %.1f · Manifests %s" % [num(float(row.get("tiles", 0))), coin, num(manifests)], "Frontier scores once garrisoned"]}
	return [score,
		{"label": "Garrisoned tiles", "value": num(float(row.get("tiles", 0))) if has else "—"},
		{"label": "Gross coin / day", "value": "%.1f" % (float(row.get("incomePerMinute", 0)) * 1440.0) if has else "—", "tip": "Coin income per day before upkeep"},
		{"label": "Manifests", "value": num(float(row.get("techs", 0))) if has else "—"},
		{"label": "Manpower cap", "value": num(float(row.get("manpowerCap", 0))) if has else "—"}]
