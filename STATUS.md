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
- (done) manifest + theme-color metas aligned to tokens.css (#C92A18, #FBF3E6, dark #1D1210).
- W2a: call nothing but exports of src/data/store; `src/main.tsx` already calls initStore().

## W1a Brand (done)
- Direction "Diner counter": tomato #C92A18 on cream, ink brown, mustard accent; Bagel Fat One (display) + Figtree (UI), OFL in public/fonts/OFL.txt. Rationale: brand/BRAND.md, brand/board.html.
- Built: brand/{board.html,brand-sheet.html,logo-*.svg,app-icon.svg,BRAND.md,shots/}, public/icons/* (favicon.svg, 32, 180, 192, 512, maskable-512), src/styles/{tokens,base}.css, src/ui/icons.tsx (36 icons + `Icon name=` lookup, exports `icons`, `IconName`, `IconProps`).
- Tests run: sloplint --scope component --render on brand-sheet.html: 0 FAIL, 0 WARN (1 waived: 39b, 64px primary Today button). tsc --strict (jsxImportSource preact) on icons.tsx clean. Contrast of all token pairs computed >= 4.9:1 in both themes. Screenshots at 390 and 1280 reviewed; no horizontal overflow.
- Usage: dark via `data-theme="dark"` on any element (or `auto` on :root follows OS). base.css font urls are `/fonts/...` (Vite adds /ketchup/). Import tokens.css before base.css. Use `.btn`, `.btn--secondary`, `.btn--quiet`, `.visually-hidden`, `.display`.
- Gaps: not tested inside the real Vite build (no app shell yet); Figtree 600 file shipped but base.css loads 400/500/600/700; PNG icons rendered with Chrome, not run through an optimiser; tokens "auto" block duplicates dark values (CSS can't share them).
- Requests: index.html needs `<link rel="icon" href="icons/favicon.svg">`, apple-touch-icon, and manifest icons (192, 512, maskable-512); theme-color light #FBF3E6 / dark #1D1210.

## W2c Insights + Settings + Onboarding (branch w2c)
Built: src/screens/Insights (SVG cycle bars + avg line, period dot ladder, ranked symptoms, mood mix, history, empty + low-confidence states), Settings (sync, reminders, cycle steppers, fertile, theme segmented, CSV export/import with preview, install per platform with iOS drawings, double-confirm erase, How-to-connect sheet, About), Onboarding (3 skippable steps, dots, seeds first period via logStart/logEnd).
Verified headless at 320/390/1280, light+dark, demo+empty; flows (onboarding, export, import, sheets, iOS UA install) scripted in shots/flows.mjs. tsc, vitest (111), vite build pass.
Requests (strings still local consts, marked TODO(brand.ts)): insights headline/regularity words/mood title/legend; settings "How to connect" steps, import preview/erase step 2, "Installed", "Made for Shady"; onboarding "Hi Shady", promise, chip labels, "Keep it in sync?", "Later — keep it on this phone".
Notes: Settings "Replay intro" sets onboarded=false (copy key COPY.settings.replayIntro). Erase clears the IDB via openDB('ketchup').clear() + localStorage then reloads; not tested on a real device. Not tested on real iOS hardware.
