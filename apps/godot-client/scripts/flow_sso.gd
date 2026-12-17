class_name FlowSso
extends Node
## Google, Apple, Twitch and Discord sign-in for the app (the web's
## signInWithPopup buttons, client-auth-flow-sso.ts). A native app has no
## popup, so it hands sign-in to the system browser (RFC 8252):
##   1. listen on a random port on 127.0.0.1 only;
##   2. open <web client>/native-signin.html?provider=…&port=…&state=…
##      (packages/client/src/client-native-signin/), which runs the same
##      Firebase popup sign-in as the web game;
##   3. that page sends the browser to http://127.0.0.1:<port>/callback with
##      the session in the URL fragment; the page served here posts it back
##      to this listener and wipes it from the address bar;
##   4. the refresh token is kept only when its state matches this run's.

signal done(refresh_token: String, error: String)

const TIMEOUT_S := 300.0
const PROVIDERS := {"Google": "google.com", "Apple": "apple.com", "Twitch": "oidc.twitch", "Discord": "oidc.discord"}
const MAX_REQUEST := 16384
const CALLBACK_PAGE := """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Border Empires</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#140e08;color:#e2d8c4;font:18px Georgia,serif;text-align:center">
<p id="s">Finishing sign-in...</p>
<script>
const s = document.getElementById("s"), h = location.hash.slice(1);
history.replaceState(null, "", "/callback");
const fail = () => { s.textContent = "Sign-in didn't finish. Start again from the app."; };
fetch("/token", {method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded"}, body: h})
	.then((r) => { if (r.ok) s.textContent = "Signed in. Return to Border Empires. You can close this tab."; else fail(); }, fail);
</script></body></html>"""

## The run waiting for a browser; a new one cancels it.
static var current: FlowSso

var _server := TCPServer.new()
var _peers: Array[Dictionary] = []
var _state := ""
var _deadline := 0.0
var _finished := false
## Opens the sign-in page; tests replace it so no browser starts.
var open_url: Callable = func(url: String) -> int: return OS.shell_open(url)


## Signs `auth` in with the provider named by `label` ("Google", ...) through
## the browser. "" on success; "cancelled" when another run replaced this
## one; else a sentence for the status line.
static func sign_in(host: Node, auth: FlowAuth, label: String, web_origin: String) -> String:
	if current != null:
		current.finish("", "cancelled")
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
static func respond(request: Dictionary, state: String, port: int) -> Dictionary:
	var method := String(request.get("method", ""))
	var path := String(request.get("path", ""))
	if method == "GET" and path == "/callback":
		return {"reply": _reply(200, "text/html; charset=utf-8", CALLBACK_PAGE), "token": ""}
	if method == "POST" and path == "/token":
		var origin := String(request.get("headers", {}).get("origin", ""))
		var fields := parse_form(String(request.get("body", "")))
		var token := String(fields.get("refresh_token", ""))
		if origin == "http://127.0.0.1:%d" % port and state != "" and String(fields.get("state", "")) == state and token != "":
			return {"reply": _reply(200, "text/plain", "ok"), "token": token}
		return {"reply": _reply(400, "text/plain", "refused"), "token": ""}
	return {"reply": _reply(404, "text/plain", "not found"), "token": ""}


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
	while _server.is_connection_available():
		_peers.append({"peer": _server.take_connection(), "data": PackedByteArray()})
	for entry in _peers.duplicate():
		var peer: StreamPeerTCP = entry["peer"]
		peer.poll()
		if peer.get_status() != StreamPeerTCP.STATUS_CONNECTED:
			_peers.erase(entry)
			continue
		var available := peer.get_available_bytes()
		if available > 0:
			entry["data"].append_array(peer.get_data(available)[1])
		var request := parse_request(entry["data"])
		if request.is_empty() and entry["data"].size() < MAX_REQUEST:
			continue
		var answer := respond(request, _state, _server.get_local_port())
		peer.put_data(String(answer["reply"]).to_utf8_buffer())
		peer.disconnect_from_host()
		_peers.erase(entry)
		if String(answer["token"]) != "":
			DisplayServer.window_move_to_foreground()
			finish(String(answer["token"]), "")
			return
