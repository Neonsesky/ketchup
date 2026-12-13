# Ketchup — status log

## Requests


## W1b Backend (apps-script/**, SETUP.md)
Built: Code.gs (doPost/doGet, setup, auth, ping, pull, push LWW + lock, calendar.sync, installDailyTrigger/dailyCalendarRefresh), appsscript.json, PROTOCOL.md, mock-server.mjs (`MOCK_PORT`, `APP_KEY` env; `debug.state`), tests (mock over HTTP + real Code.gs in vm with fake Sheets/Calendar/Properties), SETUP.md.
Test: `node --test 'apps-script/tests/*.test.mjs'` -> 21 pass, 0 fail. (Quote the glob: Node 24 rejects a bare directory `apps-script/tests/`.)
Mock export for client tests: `import { createMock } from 'apps-script/mock-server.mjs'` or run it as a script.
Gaps: Code.gs never run against real Google (only vm stubs); popup reminder = 900 min before the all-day start (9am previous day) unverified on device; settings have no per-key LWW (last push wins).
