class_name FlowSso
extends Node
## Google, Apple, Twitch and Discord sign-in for the app (the web's
## signInWithPopup buttons, client-auth-flow-sso.ts). A native app has no
## popup, so it hands sign-in to the system browser (RFC 8252):
##   1. listen on a random port on 127.0.0.1 only;
##   2. open <web client>/native-signin.html?provider=…&port=…&state=…
##      (packages/client/src/client-native-signin/), which runs the same
##      Firebase popup sign-in as the web game;
##   3. that page form-POSTs the session to http://127.0.0.1:<port>/callback,
##      so it is never in a URL (address bar, history, Referer);
##   4. the refresh token is kept only when the state matches this run's and
##      the post came from that web client's origin.
## Phones pause the app while the browser is in front, so this runs on
## desktop builds only (`available`).

signal done(refresh_token: String, error: String)

const TIMEOUT_S := 300.0
const PROVIDERS := {"Google": "google.com", "Apple": "apple.com", "Twitch": "oidc.twitch", "Discord": "oidc.discord"}
const MAX_REQUEST := 16384
## Connections served at once, and how long one may take to send its request.
const MAX_PEERS := 8
const PEER_TIMEOUT_S := 10.0
const PAGE := """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Border Empires</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#140e08;color:#e2d8c4;font:18px Georgia,serif;text-align:center"><p>%s</p></body></html>"""

## The run waiting for a browser; a new one cancels it.
static var current: FlowSso

var _server := TCPServer.new()
var _peers: Array[Dictionary] = []
var _state := ""
var _origin := ""
var _deadline := 0.0
var _finished := false
## Opens the sign-in page; tests replace it so no browser starts.
var open_url: Callable = func(url: String) -> int: return OS.shell_open(url)


## Signs `auth` in with the provider named by `label` ("Google", ...) through
## the browser. "" on success; "cancelled" when another run replaced this
## one; else a sentence for the status line.
## Desktop only: a phone pauses the app while its browser is in front.
static func available() -> bool:
	return not OS.has_feature("mobile")


## Stops the run waiting for a browser, if any (another sign-in started).
static func cancel() -> void:
	if current != null:
		current.finish("", "cancelled")


## A start-screen provider button's action (flow_start.gd); none on phones.
static func press(screen: FlowStart, label: String) -> Callable:
	return _press.bind(screen, label) if available() else Callable()


static func _press(screen: FlowStart, label: String) -> void:
	if screen._busy:
		return
	if screen.auth.signed_in() and screen.auth.guest:
		# Signing in elsewhere would replace the guest account and lose its empire.
		screen._set_status("You're playing as a guest. Save your empire in Settings first.", true)
		return
	screen._set_status("Finish signing in with %s in your browser." % label)
	var failed := await sign_in(screen, screen.auth, label, String(FlowStore.chosen_server().get("web", "")))
	if failed == "cancelled":
		return
	if failed != "":
		screen._set_status(failed, true)
		return
	FlowStore.write("auth", "returning", true)
	screen._connect_account()


static func sign_in(host: Node, auth: FlowAuth, label: String, web_origin: String) -> String:
	cancel()
	var run := FlowSso.new()
	run.name = "FlowSso"
	host.add_child(run)
	current = run
	var failed := run.begin(String(PROVIDERS.get(label, "")), web_origin)
	var result: Array = ["", failed] if failed != "" else await run.done
	if current == run:
		current = null
	run.queue_free()
	if String(result[1]) != "":
		return String(result[1])
	var refused := await auth.adopt(String(result[0]))
	return "" if refused == "" else FlowAuth.error_text(refused)


static func page_url(web_origin: String, provider: String, port: int, state: String) -> String:
	return "%s/native-signin.html?provider=%s&port=%d&state=%s" % [web_origin.trim_suffix("/"), provider.uri_encode(), port, state]


## A complete request as {method, path, headers, body}; {} while more is to come.
static func parse_request(data: PackedByteArray) -> Dictionary:
	var text := data.get_string_from_utf8()
	var split := text.find("\r\n\r\n")
	if split < 0:
		return {}
	var lines := text.substr(0, split).split("\r\n")
	var first := lines[0].split(" ")
	if first.size() < 3:
		return {"method": "", "path": "", "headers": {}, "body": ""}
	var headers := {}
	for i in range(1, lines.size()):
		var colon := lines[i].find(":")
		if colon > 0:
			headers[lines[i].substr(0, colon).strip_edges().to_lower()] = lines[i].substr(colon + 1).strip_edges()
	var body := text.substr(split + 4)
	if body.to_utf8_buffer().size() < int(headers.get("content-length", "0")):
		return {}
	return {"method": first[0], "path": first[1].split("?")[0], "headers": headers, "body": body}


## What to send back for one request, and the refresh token it delivered ("" if none).
static func respond(request: Dictionary, state: String, web_origin: String) -> Dictionary:
	if String(request.get("method", "")) != "POST" or String(request.get("path", "")) != "/callback":
		return {"reply": _reply(404, "text/plain", "not found"), "token": ""}
	var origin := String(request.get("headers", {}).get("origin", ""))
	var fields := parse_form(String(request.get("body", "")))
	var token := String(fields.get("refresh_token", ""))
	if web_origin != "" and origin == web_origin.trim_suffix("/") and state != "" and String(fields.get("state", "")) == state and token != "":
		return {"reply": _reply(200, "text/html; charset=utf-8", PAGE % "Signed in. Return to Border Empires. You can close this tab."), "token": token}
	return {"reply": _reply(400, "text/html; charset=utf-8", PAGE % "Sign-in didn't finish. Start again from the app."), "token": ""}


static func parse_form(body: String) -> Dictionary:
	var out := {}
	for pair in body.split("&", false):
		var eq := pair.find("=")
		if eq > 0:
			out[pair.substr(0, eq).uri_decode()] = pair.substr(eq + 1).replace("+", " ").uri_decode()
	return out


static func _reply(status: int, kind: String, body: String) -> String:
	var reason := {200: "OK", 400: "Bad Request", 404: "Not Found"}
	return "HTTP/1.1 %d %s\r\nContent-Type: %s\r\nContent-Length: %d\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n%s" % [
		status, reason[status], kind, body.to_utf8_buffer().size(), body]


func begin(provider: String, web_origin: String) -> String:
	if provider == "" or web_origin == "":
		return "This sign-in method isn't available here."
	if _server.listen(0, "127.0.0.1") != OK:
		return "Could not start sign-in on this device."
	_state = Crypto.new().generate_random_bytes(24).hex_encode()
	_origin = web_origin.trim_suffix("/")
	_deadline = Time.get_ticks_msec() / 1000.0 + TIMEOUT_S
	if int(open_url.call(page_url(web_origin, provider, _server.get_local_port(), _state))) != OK:
		_server.stop()
		return "Could not open the browser."
	return ""


func finish(token: String, error: String) -> void:
	if _finished:
		return
	_finished = true
	_server.stop()
	for entry in _peers:
		(entry["peer"] as StreamPeerTCP).disconnect_from_host()
	_peers.clear()
	done.emit(token, error)


func _process(_delta: float) -> void:
	if _finished or not _server.is_listening():
		return
	if Time.get_ticks_msec() / 1000.0 > _deadline:
		finish("", "Sign-in timed out. Try again.")
		return
	var now := Time.get_ticks_msec() / 1000.0
	while _server.is_connection_available():
		var incoming := _server.take_connection()
		if _peers.size() >= MAX_PEERS:
			incoming.disconnect_from_host()
			continue
		_peers.append({"peer": incoming, "data": PackedByteArray(), "until": now + PEER_TIMEOUT_S})
	for entry in _peers.duplicate():
		var peer: StreamPeerTCP = entry["peer"]
		peer.poll()
		if peer.get_status() != StreamPeerTCP.STATUS_CONNECTED or now > float(entry["until"]):
			peer.disconnect_from_host()
			_peers.erase(entry)
			continue
		var available := peer.get_available_bytes()
		if available > 0:
			entry["data"].append_array(peer.get_data(available)[1])
		var request := parse_request(entry["data"])
		if request.is_empty() and entry["data"].size() < MAX_REQUEST:
			continue
		var answer := respond(request, _state, _origin)
		peer.put_data(String(answer["reply"]).to_utf8_buffer())
		peer.disconnect_from_host()
		_peers.erase(entry)
		if String(answer["token"]) != "":
			DisplayServer.window_move_to_foreground()
			finish(String(answer["token"]), "")
			return
