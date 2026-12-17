class_name FlowStore
extends RefCounted
## What the client remembers between runs (the web client's localStorage):
## the Firebase refresh token, the chosen server, sound settings, and the
## last respawn notice seen. Kept in user://flow.cfg.

const PATH := "user://flow.cfg"
## The web client's public Firebase config
## (packages/client/src/client-app-runtime-env/client-app-runtime-env.ts).
const FIREBASE_API_KEY := "AIzaSyCJP6fuxWLAHykFOTWDyxnkaNVnVAlNX8g"
## Gateways, as createClientSocketSetup picks them by hostname, and the web
## client beside each (where FlowSso's browser sign-in page lives). A native
## build has no hostname: release builds use production; development builds
## may pick.
const SERVERS := [
	{"id": "prod", "label": "Production", "url": "wss://api.borderempires.com/ws", "web": "https://play.borderempires.com"},
	{"id": "staging", "label": "Staging", "url": "wss://api-staging.borderempires.com/ws", "web": "https://staging.borderempires.com"},
	{"id": "local", "label": "Local dev server", "url": "ws://127.0.0.1:3101/ws", "web": "http://localhost:5173"},
]
const DEFAULT_VOLUME := 0.35
const DISCORD_URL := "https://discord.gg/KaKSnaH5T"
const SHARE_URL := "https://play.borderempires.com?utm_source=share"
const PRIVACY_URL := "https://play.borderempires.com/privacy.html"
const TERMS_URL := "https://play.borderempires.com/terms.html"
const SUPPORT_URL := "https://play.borderempires.com/support.html"

static var _file: ConfigFile
## Set by tests so nothing is written to the player's real settings.
static var path := PATH
## --snap runs (tests) start muted whatever is stored.
static var snap := false
## How this run got in: {url, token, hosted, mode: "account"|"guest"|"dev"|"args"}.
## Survives a scene reload, so a reconnect does not ask again.
static var entry := {}


static func _open() -> ConfigFile:
	if _file == null:
		_file = ConfigFile.new()
		_file.load(path)
	return _file


static func reset_for_tests(test_path: String) -> void:
	path = test_path
	_file = null
	entry = {}


static func read(section: String, key: String, fallback: Variant = null) -> Variant:
	return _open().get_value(section, key, fallback)


static func write(section: String, key: String, value: Variant) -> void:
	_open().set_value(section, key, value)
	_open().save(path)


static func erase_section(section: String) -> void:
	if _open().has_section(section):
		_open().erase_section(section)
		_open().save(path)


static func server(id: String) -> Dictionary:
	for entry_server: Dictionary in SERVERS:
		if entry_server["id"] == id:
			return entry_server
	return SERVERS[0]


## Development builds may choose; a release build always plays production.
static func can_pick_server() -> bool:
	return OS.is_debug_build()


static func chosen_server() -> Dictionary:
	if not can_pick_server():
		return SERVERS[0]
	return server(String(read("server", "id", "local" if OS.has_feature("editor") else "prod")))


static func muted() -> bool:
	return true if snap else bool(read("audio", "muted", false))


static func volume() -> float:
	return clampf(float(read("audio", "volume", DEFAULT_VOLUME)), 0.0, 1.0)


## "wss://host/ws" -> "https://host" (httpOriginOfWsUrl).
static func http_origin(ws_url: String) -> String:
	var rest := ws_url.replace("wss://", "https://").replace("ws://", "http://")
	var slash := rest.find("/", rest.find("://") + 3)
	return rest if slash < 0 else rest.substr(0, slash)
