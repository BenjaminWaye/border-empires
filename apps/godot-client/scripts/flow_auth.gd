class_name FlowAuth
extends Node
## Firebase sign-in over the Auth REST API, as the web client does through the
## Firebase SDK (client-auth-flow.ts, client-guest-play.ts,
## client-authenticate-socket.ts): email + password, new account, guest
## (anonymous), and a refresh token kept on the device so the ID token the
## game server wants is renewed before it runs out and on every reconnect.
##
## Google, Apple, Twitch and Discord sign-in run in the system browser
## (FlowSso), which hands back a refresh token for `adopt`. Saving a guest's
## empire to one of them still needs the guest's session in that browser
## (see `provider_requirements`).

signal changed

const IDENTITY := "https://identitytoolkit.googleapis.com/v1/accounts:"
const SECURE_TOKEN := "https://securetoken.googleapis.com/v1/token"
## Renew when less than this is left (Firebase ID tokens last an hour).
const RENEW_MARGIN_S := 300.0
## REST error code -> the code the Firebase SDK reports for it.
const SDK_CODES := {
	"INVALID_LOGIN_CREDENTIALS": "auth/invalid-credential", "EMAIL_NOT_FOUND": "auth/user-not-found",
	"INVALID_PASSWORD": "auth/wrong-password", "EMAIL_EXISTS": "auth/email-already-in-use",
	"WEAK_PASSWORD": "auth/weak-password", "INVALID_EMAIL": "auth/invalid-email",
	"MISSING_PASSWORD": "auth/missing-password", "MISSING_EMAIL": "auth/missing-email",
	"USER_DISABLED": "auth/user-disabled", "TOO_MANY_ATTEMPTS_TRY_LATER": "auth/too-many-requests",
	"OPERATION_NOT_ALLOWED": "auth/operation-not-allowed", "ADMIN_ONLY_OPERATION": "auth/admin-restricted-operation",
	"TOKEN_EXPIRED": "auth/user-token-expired", "USER_NOT_FOUND": "auth/user-token-expired",
	"INVALID_REFRESH_TOKEN": "auth/user-token-expired", "NETWORK": "auth/network-request-failed",
}
## Codes after which the stored session is no use and the player signs in again.
const SESSION_DEAD := ["auth/user-token-expired", "auth/user-disabled"]

var id_token := ""
var refresh_token := ""
var uid := ""
var email := ""
var display_name := ""
var guest := false
## Unix seconds at which `id_token` stops working.
var expires_at := 0.0
## (url, headers, body) -> {status: int, json: Variant}. Tests replace it; the
## default speaks HTTPS.
var transport: Callable = _http
var api_key := FlowStore.FIREBASE_API_KEY


func _ready() -> void:
	restore()


## Reads the session saved by an earlier run; true if there is one.
func restore() -> bool:
	refresh_token = String(FlowStore.read("auth", "refresh_token", ""))
	uid = String(FlowStore.read("auth", "uid", ""))
	email = String(FlowStore.read("auth", "email", ""))
	display_name = String(FlowStore.read("auth", "name", ""))
	guest = bool(FlowStore.read("auth", "guest", false))
	return signed_in()


func signed_in() -> bool:
	return refresh_token != ""


## What the player is called on "Signed in as" lines (authLabelForUser).
func label() -> String:
	if display_name != "":
		return display_name
	if email != "":
		return email
	return "Guest" if guest else ""


static func request_for(kind: String, key: String, fields := {}) -> Dictionary:
	if kind == "refresh":
		return {
			"url": "%s?key=%s" % [SECURE_TOKEN, key],
			"headers": PackedStringArray(["Content-Type: application/x-www-form-urlencoded"]),
			"body": "grant_type=refresh_token&refresh_token=%s" % String(fields.get("refresh_token", "")).uri_encode(),
		}
	var endpoints := {"sign_in": "signInWithPassword", "sign_up": "signUp", "guest": "signUp", "update": "update", "link": "update", "reset": "sendOobCode", "lookup": "lookup"}
	var body := {}
	match kind:
		"sign_in", "sign_up":
			body = {"email": fields.get("email", ""), "password": fields.get("password", ""), "returnSecureToken": true}
		"guest":
			body = {"returnSecureToken": true}
		"update":
			body = {"idToken": fields.get("id_token", ""), "displayName": fields.get("name", ""), "returnSecureToken": false}
		"link":
			body = {"idToken": fields.get("id_token", ""), "email": fields.get("email", ""), "password": fields.get("password", ""), "returnSecureToken": true}
		"reset":
			body = {"requestType": "PASSWORD_RESET", "email": fields.get("email", "")}
		"lookup":
			body = {"idToken": fields.get("id_token", "")}
	return {
		"url": "%s%s?key=%s" % [IDENTITY, endpoints[kind], key],
		"headers": PackedStringArray(["Content-Type: application/json"]),
		"body": JSON.stringify(body),
	}


## "" when the reply is a success; else the SDK-style code ("auth/...").
static func error_code(reply: Dictionary) -> String:
	var status := int(reply.get("status", 0))
	var body: Variant = reply.get("json")
	if status == 200 and body is Dictionary:
		return ""
	if status == 0:
		return SDK_CODES["NETWORK"]
	var message := ""
	if body is Dictionary and body.get("error") is Dictionary:
		message = String(body["error"].get("message", ""))
	# "WEAK_PASSWORD : Password should be at least 6 characters".
	var code := message.split(" ")[0].strip_edges()
	return String(SDK_CODES.get(code, "auth/internal-error"))


## The sentence the Firebase SDK puts in Error.message, which the web shows.
static func error_text(code: String) -> String:
	return "Firebase: Error (%s)." % code


## Normalises the two reply shapes (identity toolkit, secure token).
static func session_from(body: Dictionary, now_s: float) -> Dictionary:
	var out := {
		"id_token": String(body.get("idToken", body.get("id_token", ""))),
		"refresh_token": String(body.get("refreshToken", body.get("refresh_token", ""))),
		"uid": String(body.get("localId", body.get("user_id", ""))),
		"expires_at": now_s + float(String(body.get("expiresIn", body.get("expires_in", "3600")))),
	}
	if body.has("email"):
		out["email"] = String(body["email"])
	if body.has("displayName"):
		out["name"] = String(body["displayName"])
	return out


func sign_in(address: String, password: String) -> String:
	return await _enter("sign_in", {"email": address.strip_edges(), "password": password}, false)


## Creates an account, then sets its display name (createUserWithEmailAndPassword + updateProfile).
func sign_up(address: String, password: String, name: String) -> String:
	var failed := await _enter("sign_up", {"email": address.strip_edges(), "password": password}, false)
	if failed == "" and name.strip_edges() != "":
		await set_display_name(name.strip_edges())
	return failed


## signInAnonymously: a guest account that lives on this device only.
func sign_in_guest() -> String:
	return await _enter("guest", {}, true)


func set_display_name(name: String) -> String:
	var token := await token_for_server()
	if token == "":
		return SDK_CODES["TOKEN_EXPIRED"]
	var failed := error_code(await _call("update", {"id_token": token, "name": name}))
	if failed == "":
		display_name = name
		_save()
	return failed


## Gives a guest account an email and password, keeping its empire
## (linkWithCredential with an email credential).
func link_email(address: String, password: String) -> String:
	var token := await token_for_server()
	if token == "":
		return SDK_CODES["TOKEN_EXPIRED"]
	var reply: Dictionary = await _call("link", {"id_token": token, "email": address.strip_edges(), "password": password})
	var failed := error_code(reply)
	if failed != "":
		return failed
	guest = false
	email = address.strip_edges()
	_take(session_from(reply["json"], Time.get_unix_time_from_system()))
	return ""


## Takes over a session signed in elsewhere (FlowSso's browser sign-in):
## renews it at once, then reads the account's email and name.
func adopt(token: String) -> String:
	var reply: Dictionary = await _call("refresh", {"refresh_token": token})
	var failed := error_code(reply)
	if failed != "":
		return failed
	guest = false
	email = ""
	display_name = ""
	_take(session_from(reply["json"], Time.get_unix_time_from_system()))
	var info: Dictionary = await _call("lookup", {"id_token": id_token})
	var users: Variant = info["json"].get("users") if error_code(info) == "" else null
	if users is Array and not (users as Array).is_empty() and users[0] is Dictionary:
		email = String(users[0].get("email", ""))
		display_name = String(users[0].get("displayName", ""))
		_save()
		changed.emit()
	return ""


func send_password_reset(address: String) -> String:
	return error_code(await _call("reset", {"email": address.strip_edges()}))


## The ID token to put in AUTH: the one in hand while it has time left, else a
## renewed one. "" when the player must sign in again or the network is down
## (`last_error` says which).
var last_error := ""


func token_for_server(force := false) -> String:
	last_error = ""
	if not signed_in():
		return ""
	if not force and id_token != "" and Time.get_unix_time_from_system() < expires_at - RENEW_MARGIN_S:
		return id_token
	var reply: Dictionary = await _call("refresh", {"refresh_token": refresh_token})
	last_error = error_code(reply)
	if last_error != "":
		if last_error in SESSION_DEAD:
			sign_out()
		return ""
	_take(session_from(reply["json"], Time.get_unix_time_from_system()))
	return id_token


func sign_out() -> void:
	id_token = ""
	refresh_token = ""
	uid = ""
	email = ""
	display_name = ""
	guest = false
	expires_at = 0.0
	FlowStore.erase_section("auth")
	changed.emit()


## What a native build must add for the sign-in methods REST cannot do.
static func provider_requirements() -> String:
	return "Saving a guest's empire to Google or Apple links the provider to the guest account, which needs the guest's own session where the provider sign-in runs. The browser sign-in (FlowSso) starts a fresh session, so this still needs the platform sign-in sheet or a linking step on native-signin.html. Email + password linking works now."


func _enter(kind: String, fields: Dictionary, as_guest: bool) -> String:
	var reply: Dictionary = await _call(kind, fields)
	var failed := error_code(reply)
	if failed != "":
		return failed
	guest = as_guest
	email = ""
	display_name = ""
	_take(session_from(reply["json"], Time.get_unix_time_from_system()))
	return ""


func _take(session: Dictionary) -> void:
	id_token = session["id_token"]
	expires_at = session["expires_at"]
	if session["refresh_token"] != "":
		refresh_token = session["refresh_token"]
	if session["uid"] != "":
		uid = session["uid"]
	if session.has("email"):
		email = session["email"]
	if session.has("name"):
		display_name = session["name"]
	_save()
	changed.emit()


func _save() -> void:
	FlowStore.write("auth", "refresh_token", refresh_token)
	FlowStore.write("auth", "uid", uid)
	FlowStore.write("auth", "email", email)
	FlowStore.write("auth", "name", display_name)
	FlowStore.write("auth", "guest", guest)


func _call(kind: String, fields: Dictionary) -> Dictionary:
	var request := request_for(kind, api_key, fields)
	return await transport.call(request["url"], request["headers"], request["body"])


func _http(url: String, headers: PackedStringArray, body: String) -> Dictionary:
	var http := HTTPRequest.new()
	http.timeout = 20.0
	add_child(http)
	if http.request(url, headers, HTTPClient.METHOD_POST, body) != OK:
		http.queue_free()
		return {"status": 0, "json": null}
	var result: Array = await http.request_completed
	http.queue_free()
	if int(result[0]) != HTTPRequest.RESULT_SUCCESS:
		return {"status": 0, "json": null}
	var text := (result[3] as PackedByteArray).get_string_from_utf8()
	return {"status": int(result[1]), "json": JSON.parse_string(text) if text.strip_edges() != "" else null}
