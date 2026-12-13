# Ketchup wire protocol (as implemented)

Server: `Code.gs` (Google Apps Script web app) and `mock-server.mjs` (same protocol, in memory).
SPEC §5 is the brief; this file is the contract as built.

## Transport
- `POST <syncUrl>`, `Content-Type: text/plain;charset=utf-8` (a "simple" request, so no CORS preflight; Apps Script can't answer one).
- Body is JSON: `{ "key": "<APP_KEY>", "action": "<name>", ...payload }`.
- Apps Script answers with a 302 to `script.googleusercontent.com`; `fetch` follows it (`redirect: 'follow'`). HTTP status is always 200; read `ok`.
- `GET <syncUrl>` (no key) is a health check: `{ "ok": true }` and nothing else (no app name or version to fingerprint).
- Failure shape: `{ "ok": false, "error": "unauthorized" | "bad_request" | "server" | "locked", "message": "..." }`. Messages are fixed strings; input is never echoed back.
- Auth: `key` must equal Script Property `APP_KEY` (constant-time compare). Every action needs it, including `ping`.
- `server` / `Run setup() — passphrase not set or too short`: APP_KEY missing or under 24 chars. Nothing is served (not even a wrong-key reply) until `setup()` is run. `setup()` makes a 32+ char key from `Utilities.getUuid()` ×2. `var PRESET_KEY = ''` at the top of Code.gs lets an owner choose their own (≥24 chars); leave empty to generate.
- Lockout: each wrong key adds one to a counter in CacheService (script cache, 1 hour). At 10, every request, even with the right key, gets `locked` / `Too many wrong tries. Locked for an hour.` until the hour ends; correct requests do not reset the counter and wrong ones during the lock do not extend it. Log rows `auth_fail` (`count=N`) and `locked` hold counts only, never the key.
- Bodies over 1 MB, non-JSON bodies and unknown actions get `bad_request`.
- The mock adds `Access-Control-Allow-Origin: *`, answers OPTIONS with 204, takes the key from env `APP_KEY` (default is a 24+ char test key, see `DEFAULT_KEY`) and port from `MOCK_PORT` (default 8787). `createMock({ key, clock })` takes an injectable clock for lockout tests.

## Sheet
Tabs `Periods`, `Days`, `Settings`, `Log`; columns found by header name; all cells text (`@`).
- Periods: `id, start, end, source, note, created_at, updated_at, deleted, server_updated_at`
- Days: `date, flow, symptoms (JSON array text), mood, note, updated_at, deleted, server_updated_at`
- Settings: `key, value, updated_at, server_updated_at`
- Log: `timestamp, action, detail` (one row per push / calendar.sync / daily refresh; counts only, no health data)

`server_updated_at` = server clock at last write, strictly what `pull.since` filters on, so a phone with a wrong clock can't hide changes.

## Actions

### ping
`{ "key": "K", "action": "ping" }` -> `{ "ok": true, "server_time": "2026-12-13T08:00:00.000Z", "version": "1.1.0" }` (only after a valid key)

### auth.check
`{ "key": "K", "action": "auth.check" }` -> `{ "ok": true }` when the key is valid. Touches no sheet. Used by Settings and onboarding to say exactly why a URL + passphrase pair works or not (`unauthorized`, `locked`, `server`, or no answer at all).

### pull
`{ "key": "K", "action": "pull", "since": null }` (or an ISO string = previous `server_time`)
```json
{ "ok": true, "server_time": "2026-12-13T08:00:00.000Z",
  "periods": [{ "id": "p1", "start": "2026-02-01", "end": null, "source": "tap", "note": "",
                "created_at": "...", "updated_at": "...", "deleted": false, "server_updated_at": "..." }],
  "days": [{ "date": "2026-02-02", "flow": "light", "symptoms": ["cramps"], "mood": null, "note": "",
             "updated_at": "...", "deleted": false, "server_updated_at": "..." }],
  "settings": { "typicalCycleLength": "29" } }
```
Rows with `server_updated_at > since` (all when null). Deleted rows are included (`deleted: true`). Empty `end`/`flow`/`mood` come back as `null`. Settings values are strings; only settings changed since `since` are returned.

### push
```json
{ "key": "K", "action": "push", "ops": [
  { "kind": "period", "row": { "id": "p1", "start": "2026-02-01", "end": null, "source": "tap", "note": "",
                               "created_at": "...", "updated_at": "...", "deleted": false } },
  { "kind": "day", "row": { "date": "2026-02-02", "flow": "light", "symptoms": [], "mood": null, "note": "",
                            "updated_at": "...", "deleted": false } },
  { "kind": "setting", "key": "theme", "value": "dark" } ] }
```
-> `{ "ok": true, "server_time": "...", "applied": 3, "rejected": 0 }`
- Upsert by `id` (periods), `date` (days), `key` (settings). Last-write-wins on `updated_at`: an incoming row strictly older than the stored one is `rejected`; equal or newer wins. Settings always apply (server stamps `updated_at`).
- If one batch holds the same id twice, the newest survives.
- Any malformed op rejects the whole request with `bad_request` (nothing written).
- Writes run under `LockService.getScriptLock()`.

### calendar.sync
`{ "key": "K", "action": "calendar.sync", "nextStart": "2026-12-20", "windowStart": "2026-12-19", "windowEnd": "2026-12-22", "lateBy": 0, "remindersOn": true }`
-> `{ "ok": true, "created": 1, "removed": 0 }`
- Uses own calendar "Ketchup" (created if missing). Only events tagged `ketchup` are ever touched.
- Keeps exactly one all-day "Ketchup is due" event windowStart..windowEnd inclusive, popup reminder 15 h before midnight = 9am the day before.
- `lateBy > 0`: one all-day "Ketchup is running late" event today.
- `remindersOn: false`: all Ketchup events removed.
- Idempotent: an identical second call returns `created: 0, removed: 0`.
- The last prediction is saved in Script Properties; `installDailyTrigger()` runs `dailyCalendarRefresh()` at ~8am, recomputing `lateBy` from the stored window.

### debug.state (mock only)
`{ "key": "<mock key>", "action": "debug.state" }` -> `{ ok, periods, days, settings, calendar: { calls, current }, log }`. Real Code.gs answers `bad_request`.

## Tests
`node --test 'apps-script/tests/*.test.mjs'` (quote the glob; Node 24 doesn't accept a bare directory). Runs the same cases against the mock over HTTP and against the real `Code.gs` in a vm with fake Google services.
