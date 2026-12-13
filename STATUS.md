# Ketchup — status log

## Requests


## W1b Backend (apps-script/**, SETUP.md)
Built: Code.gs (doPost/doGet, setup, auth, ping, pull, push LWW + lock, calendar.sync, installDailyTrigger/dailyCalendarRefresh), appsscript.json, PROTOCOL.md, mock-server.mjs (`MOCK_PORT`, `APP_KEY` env; `debug.state`), tests (mock over HTTP + real Code.gs in vm with fake Sheets/Calendar/Properties), SETUP.md.
Test: `node --test 'apps-script/tests/*.test.mjs'` -> 21 pass, 0 fail. (Quote the glob: Node 24 rejects a bare directory `apps-script/tests/`.)
Mock export for client tests: `import { createMock } from 'apps-script/mock-server.mjs'` or run it as a script.
Gaps: Code.gs never run against real Google (only vm stubs); popup reminder = 900 min before the all-day start (9am previous day) unverified on device; settings have no per-key LWW (last push wins).

## W1c Core (scaffold, core, data, brand)
Built: Vite 6 + Preact + signals + TS strict + vite-plugin-pwa scaffold (base /ketchup/, CSP meta, manifest, icons from public/icons/);
`src/core/{types,dates,predict,merge,defaults}.ts`, `src/data/{db,outbox,sync,csv,demo,store}.ts`, `src/brand.ts` (BRAND + COPY),
`playwright.config.ts` (headless chromium, 127.0.0.1:4173, reuseExistingServer:false, builds then previews).
Placeholder `src/app/App.tsx` created (W2a replaces). styles/tokens.css + base.css already existed (W1a), nothing stubbed.
Tests (real): `npx vitest run` → 6 files, 111 tests passed (dates 9, predict 31, merge 25, csv 13, store 20, sync 12 incl. backoff); also green with TZ=America/New_York for dates.
`npx tsc --noEmit` clean. `npx vite build` OK: JS 40.58 kB raw / 16.1 kB gzip (budget 120), CSS 2.4 kB gzip.
Sync tests import apps-script/mock-server.mjs in-process (createMock, port 0) instead of spawning; they skip with a warning if it's missing.
Store API extras: `store`/`createStore(opts)`, `pending` (outbox count), `ready`, `canUndo`, `todayISO`; `periods`/`days` signals are live rows only; `logStart/logEnd/...` return Promises; `importCSV` returns {periods,days,skipped}; `initStore()` in main.tsx attaches online/visibility/60s hooks.
Rules chosen: gaps filtered 15–60 first, then last 6, then IQR (IQR floored at 2d, needs ≥4 values); open period is "forgotten" when today−start > avgPeriod+3; SD is sample SD; ovulation/fertile always computed (UI honours settings.showFertile). Synced settings: typicalPeriodLength, typicalCycleLength, showFertile, remindersOn, onboarded (theme/url/key stay per-device).
Gaps: no Playwright e2e written/run (not in my scope); two devices that both start a period offline on different ids aren't de-duplicated after pull; calendar.sync fires only on successful sync when payload changed.
### Requests
- W1a: confirm manifest theme_color '#C8281E' / background_color '#FBF4EA' (placeholders in vite.config.ts) and index.html theme-color metas (#FBF4EA light / #1B1210 dark) match tokens.
- W2a: call nothing but exports of src/data/store; `src/main.tsx` already calls initStore().
