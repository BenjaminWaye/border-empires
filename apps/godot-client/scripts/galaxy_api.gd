class_name GalaxyApi
extends Node
## The gateway's HTTP side for everything above one sector: /hq/galaxy/*,
## /sector/*, /hosting/* and /hq/house-charges/*. Replies are kept by key so
## the galaxy sheets draw from them; nothing is changed here before the server
## answers.

## A reply landed (or failed) for this key.
signal changed(key: String)

const NAME := "GalaxyApi"

var origin := ""
var token := ""
## key -> {"code": int, "body": Variant, "at": float (ms)}; code 0 = no reply.
var replies := {}
var _loading := {}


## The one instance for a session, made on first use.
static func of(session: LiveSession) -> GalaxyApi:
	var found := session.get_node_or_null(NAME)
	if found != null:
		return found as GalaxyApi
	var made := GalaxyApi.new()
	made.name = NAME
	made.origin = origin_of(String(session.get_meta("url", "ws://127.0.0.1:3101/ws")))
	made.token = String(session.get_meta("token", ""))
	session.add_child(made)
	return made


## "wss://host/ws?x=1" -> "https://host".
static func origin_of(ws_url: String) -> String:
	var url := ws_url.replace("wss://", "https://").replace("ws://", "http://")
	var scheme_end := url.find("://")
	var path := url.find("/", scheme_end + 3 if scheme_end >= 0 else 0)
	return url.substr(0, path) if path >= 0 else url


## GETs `path` unless a reply younger than `max_age_ms` is held.
func need(key: String, path: String, max_age_ms := 15000.0, authed := true) -> void:
	if _loading.has(key):
		return
	if replies.has(key) and Time.get_ticks_msec() - float(replies[key]["at"]) < max_age_ms:
		return
	_loading[key] = true
	request(HTTPClient.METHOD_GET, path, null, func(code: int, body: Variant) -> void:
		_loading.erase(key)
		replies[key] = {"code": code, "body": body, "at": float(Time.get_ticks_msec())}
		changed.emit(key), authed)


## Drops held replies so the next need() asks again.
func forget(keys: Array) -> void:
	for key: String in keys:
		replies.erase(key)


func has(key: String) -> bool:
	return replies.has(key)


func code(key: String) -> int:
	return int(replies[key]["code"]) if replies.has(key) else -1


func body(key: String) -> Dictionary:
	if replies.has(key) and replies[key]["body"] is Dictionary:
		return replies[key]["body"]
	return {}


## One call; `done(code, body)` runs with code 0 when the server was not reached.
func request(method: int, path: String, payload: Variant, done: Callable, authed := true) -> void:
	var http := HTTPRequest.new()
	http.timeout = 12.0
	add_child(http)
	var headers := PackedStringArray(["Accept: application/json"])
	if authed and token != "":
		headers.append("Authorization: Bearer %s" % token)
	var text := ""
	if payload != null:
		headers.append("Content-Type: application/json")
		text = JSON.stringify(payload)
	http.request_completed.connect(func(result: int, status: int, _headers: PackedStringArray, raw: PackedByteArray) -> void:
		http.queue_free()
		var parsed: Variant = JSON.parse_string(raw.get_string_from_utf8()) if raw.size() > 0 else null
		done.call(status if result == HTTPRequest.RESULT_SUCCESS else 0, parsed))
	if http.request(origin + path, headers, method, text) != OK:
		http.queue_free()
		done.call(0, null)


func post(path: String, payload: Variant, done: Callable) -> void:
	request(HTTPClient.METHOD_POST, path, payload if payload != null else {}, done)


func delete(path: String, done: Callable) -> void:
	request(HTTPClient.METHOD_DELETE, path, null, done)
