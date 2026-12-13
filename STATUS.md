# Ketchup — status log

## Requests

- [Orchestrator → W3c] Desktop ≥900px: the side rail background stops at ~800px tall (screenshot shots/final/today-demo-dark-1280.png); it must fill full viewport height (sticky, 100dvh). Fix it.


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

## W2a App shell + Today (src/app/**, src/screens/Today/**, src/ui/CycleDial*)
Built: App (waits for `ready`, Onboarding when !onboarded, hash router `#/today|calendar|insights|settings`), TabBar (bottom on phone, 240px rail ≥900px), theme application (data-theme + theme-color meta), Toast (`showToast(msg,{undo:true})`, `haptic()` in src/app/toast.ts), Sheet primitive (`<Sheet open onClose title>` in src/app/Sheet.tsx: bottom sheet / centred dialog ≥700px, drag-down, Esc, focus trap, scroll lock), CycleDial (+ exported `classify`), Today (greeting, dial + draw-on once per load, hero button start/end → LogSheet Today/Yesterday/Pick, quick-log autosave with "Saved", sync chip, late card, fertile line, empty state).
Shell contract for screens: each screen renders inside `.shell__main` (max 520+gutters, bottom padding for nav). `.card` class is defined in Today.css (global once Today is bundled).
Tests: `npx tsc --noEmit` clean; `npx vitest run` 7 files / 114 passed (added tests/unit/dial.test.ts, 3 tests); `npx vite build` ok. Screenshots in shots/today/ (320/390/1280, light+dark, demo+empty, sheet, started+toast) reviewed.
Gaps: placeholders for Calendar/Insights/Settings/Onboarding (take theirs on merge); toast Undo uses the store's global last-action undo; focus trap/drag not covered by e2e; late-state and ≥14-day-late copy not screenshotted; haptics unverified on device.
### Requests (W1c / brand.ts)
- Add to COPY.today: greeting(h), `hi`, startedToast "Logged. Take it easy today.", ofYourPeriod "of your period", periodLasts(n), emptyTitle "Nothing logged yet", emptyLine, quickTitle "How's today?", addNote, saved, logIt, pickDate; user name "Shady" → BRAND/COPY. Currently local in src/screens/Today/strings.ts.
## W2b Calendar (src/screens/Calendar/**)
Built: default-export `Calendar` (index.tsx). Month grid (Mon start, role=grid, per-day aria-labels, roving tabindex, arrows/Home/End/PageUp/PageDown), pill bands with caps across rows, dashed expected days (next 3 cycles), fertile dots (only if showFertile), today ring, DayLog dot, legend; swipe between months (touch pointer events, 1:1 tracking, velocity/distance release, reduced-motion = instant); day sheet (Start/End here, Not a period day = trim/split via `planRemoveDay`, flow/symptoms/mood/note editor); add-past two-tap range mode + confirm sheet "Save period (Dec 8 – Dec 10)" + Undo toast; Periods list (last 12) with edit sheet (dates, still going, delete) and delete + Undo.
Tests (real): `npx tsc --noEmit` clean; `npx vitest run` 7 files, 118 tests pass (new tests/unit/calendar-helpers.test.ts, 7); `npx vite build` OK (Calendar not yet routed, so bundle unchanged).
Headless Playwright (system Chrome) on demo + empty at 320/390/1280, light/dark: shots/calendar/*.png; scripted interaction run verified split + undo, swipe both ways, keyboard focus crossing, add-past, edit sheet.
Gaps: local Sheet.tsx + Toast.tsx exist because src/app had none (W3a: swap for app primitives, and unify DayEditor chips with Today). Cells are ~42px wide at 320 (48px tall). "Not a period day" on a split = 2 store actions (Undo toast rewinds both). Opening a sheet dismisses the toast. Not tested on a real touch device; no e2e.
### Requests
- brand.ts COPY.calendar: move strings from src/screens/Calendar/strings.ts (startHere, endHere, notPeriod, periodsTitle, pickFirst/pickLast, savePeriod(range), editTitle, overlap...).
- core/merge: a `removePeriodDay(periods, date, today)` helper (logic lives in Calendar/helpers.ts `planRemoveDay`).
- App shell: mount Calendar via `import Calendar from 'src/screens/Calendar'`; it pads for the tab bar with --nav-h and positions its toast above it.
## W2c Insights + Settings + Onboarding (branch w2c)
Built: src/screens/Insights (SVG cycle bars + avg line, period dot ladder, ranked symptoms, mood mix, history, empty + low-confidence states), Settings (sync, reminders, cycle steppers, fertile, theme segmented, CSV export/import with preview, install per platform with iOS drawings, double-confirm erase, How-to-connect sheet, About), Onboarding (3 skippable steps, dots, seeds first period via logStart/logEnd).
Verified headless at 320/390/1280, light+dark, demo+empty; flows (onboarding, export, import, sheets, iOS UA install) scripted in shots/flows.mjs. tsc, vitest (111), vite build pass.
Requests (strings still local consts, marked TODO(brand.ts)): insights headline/regularity words/mood title/legend; settings "How to connect" steps, import preview/erase step 2, "Installed", "Made for Shady"; onboarding "Hi Shady", promise, chip labels, "Keep it in sync?", "Later — keep it on this phone".
Notes: Settings "Replay intro" sets onboarded=false (copy key COPY.settings.replayIntro). Erase clears the IDB via openDB('ketchup').clear() + localStorage then reloads; not tested on a real device. Not tested on real iOS hardware.

## W3a — Integration + polish (done)
- One Sheet/Toast (src/app); Calendar/Settings private Sheet/Toast deleted. One DayEditor (src/ui/DayEditor.tsx + .css) used by Today card and Calendar day sheet.
- All screen strings now in src/brand.ts (COPY.<screen>.ui); Today/Calendar strings.ts deleted. Nickname lives once: BRAND.nickname.
- core: removePeriodDay + dedupePeriods (merge.ts); store applies dedupe after every pull and queues folded rows. Tests added in merge, store, sync (two devices offline).
- Undo is token-based: store actions return an UndoToken; showToast({undo: token}) reverts exactly that action without clobbering later edits. store.batch() groups a day-sheet save + period change into one step.
- showFertile default false (demo sets true). Fertile = diamond (--fertile-mark), ovulation = ring; "has log" = round dot. Legend/dots absent when off (verified 0 nodes).
- Calendar cells 44px wide at 320 (measured). Insights bars color-mix primary 70%. Section h2s unified to fs-lg display.
- SW: registerType 'prompt' + toast "New version ready · Refresh" (main.tsx). Press scale .97 on hero/tab/chips.
- Routing: hash routes; vite preview --base /ketchup/ serves index, sw.js, manifest, #/calendar OK. No 404.html needed.
- Worktrees removed; scripts kept in shots/ (final.mjs, flows-final.mjs, shoot-calendar.mjs). shots/**/*.png gitignored.
- Gaps: no real-device check; SW update toast not exercised in a browser.

## W3c Quality gate
- Hallmark sloplint (app scope, --render via system Chrome headless + puppeteer-core in scratch): 16 FAIL / 12 REFLEX / 7 WARN -> 0 FAIL / 0 REFLEX / 3 WARN left. Fixes: stamp on every CSS file (gate 20), no width animation/transition (10a), disabled inputs get fill+ink+cursor (39a), focus ring no longer transitions box-shadow (15), colour literals moved to tokens (48), quick-saved no longer hidden-at-rest (62), dash removed from Insights copy (19), spacing off-scale gaps snapped to the 4px scale (24b), side-stripe on .late replaced with hairline border, coin dropped on .cal-add__icon, text-wrap: balance on h1-h3.
- Left as WARN: F5 .hero-btn__icon (white coin on the one big red button is the signature); F4 Calendar index.tsx:165 (false positive: prev/next month icon buttons, nothing filled).
- Lighthouse mobile (headless): Performance 100, Accessibility 100, Best Practices 100, SEO 100 on / and /?demo=1. LCP 1.2 s, TBT 0, CLS 0. shots/lh.json, shots/lh-demo.json. PWA: manifest standalone, scope /ketchup/, 192/512 + maskable-512 icons, SW precache 21 entries.
- Lighthouse a11y initially flagged label-content-name-mismatch on the hero button (aria-label differed from visible text): aria-label removed.
- break-ui (shots/qa/qa.mjs, 320px, screenshots in shots/qa/, 43/43 checks): 0 periods, 1 period, open 40 days, 15/60-day mix, 100 periods (renders ~1.16 s incl. 700 ms settle), 2000-char note without spaces, double-tap start/end, future start (picker blocked, calendar future day cannot start), sync garbage URL (clear error), wrong key ("Check passphrase" chip), offline log -> outbox -> online flush to mock server. No horizontal overflow anywhere, no page errors.
- Bugs fixed: (1) forgotten-end period (open 40 d): dial painted the whole ring as period; Today now passes start + avgPeriod - 1 as the assumed end (test added in dial.test.ts). (2) screen-in animation used fill-mode both, which left opacity 0 in the first paint and made Lighthouse report NO_FCP intermittently; now backwards (same for onboarding).
- Left: after "It's over" on the same day the hero button still reads "It's over" (period counts as ongoing while end >= today); tapping again is idempotent. Calendar shows a stale open period as logged through today.
- Tests: tsc clean, vitest 138 pass, playwright 1 pass (tests/e2e/smoke.spec.ts, headless), build green, JS 44 KB gz.

## W3d Final fixes
- Ongoing = `end === null` (and not forgotten). predict.currentPeriod no longer treats end >= today as current, so after "It's over" the hero returns to "Ketchup's here" and the dial says "Last day today" (COPY.today.ui.lastDay) with "Due in N days" beneath.
- Stale open period (end null, older than avgPeriod+3): calendar draws start..start+avg-1 (helpers.periodEnd, shared by grid/labels/day sheet); Today shows the card "Did your last period end? It started Dec 1." with "Ended around <date>" (logEnd at start+avg-1, undo toast) and "Pick end date" (end sheet, min = start). New `staleOpenPeriod()` in predict.ts; COPY.stale.
- Desktop rail: `.tabbar` is now sticky, 100dvh, in a 240px/1fr grid. Verified headless at 1280x1400 and 1280x2400 incl. scrolled (shots/final/rail-*.png, shots/rail.mjs): rail height == viewport, top 0. final.mjs grows the viewport for desktop full-page shots (100dvh would otherwise be 800).
- Tests: tsc clean; vitest 143 pass (new: ongoing/stale in predict, calendar stale ranges; two old assertions flipped to the new rule); playwright 2 pass (smoke asserts hero + "Last day today" after ending; new stale-card flow); build green, JS 44.3 KB gz; sloplint --scope app: 0 FAIL, 5 WARN (all pre-existing kinds).
- Screenshots refreshed: shots/final/today-*, calendar-*, plus today-stale-dark-320 / calendar-stale-dark-320.
- Gap: Calendar periods list row still reads "Dec 1 – now · Day 13 · still going" for a stale open period (PeriodsList, not changed). No real-device check.

## W4 Security hardening
- Server (Code.gs 1.1.0 + mock, in sync): 10-wrong-keys/hour lockout in CacheService (locks even the right key, log rows counts only); refuses to serve when APP_KEY missing or <24 chars; setup() makes a 32+ char key; `var PRESET_KEY = ''` kept; doGet is `{ok:true}`; >1 MB / unknown action / non-JSON = bad_request, nothing echoed; new action `auth.check`. PROTOCOL.md updated.
- Client: PIN lock (4–6 digits, PBKDF2-SHA256 210k, salted verifier only), lock screen with drop mark + 64px keys + haptics + shake, escalating delay persisted, auto-lock Immediately/1/5 min, optional WebAuthn Face ID/fingerprint (local convenience; PIN still required after restart because the data key is memory-only, no PRF claim), AES-GCM encryption of all IndexedDB rows with migration both ways, change/remove PIN re-wraps, Forgot PIN wipes + Restore from my Sheet in onboarding, PIN offered as last onboarding step, privacy cover on hidden, noindex meta, masked passphrase (Show needs PIN), precise connect result (Connected / doesn't match / locked / needs setup() / can't reach Google), real server reason under the sync status, demo disabled when PIN set.
- Docs: SECURITY.md (new), SETUP.md (update flow, APP_KEY, new messages).
- Tests: tsc clean; vitest 163 pass (+20: vault, connect/restore, demo isolation); node --test 38 pass; playwright 5 pass (new: PIN set → reload → locked → wrong shakes → right unlocks → data intact + ciphertext at rest; privacy cover; forgot PIN → restore from mock Sheet); build green, JS 52.6 KB gz; sloplint --scope app 0 FAIL / 5 WARN (pre-existing kinds).
- Screenshots: shots/final/lock-{320,390}-{light,dark}.png (script shots/qa/lock-shots.mjs), reviewed.
- Gaps: Lighthouse a11y not run (no tool installed; added roles/labels but unmeasured). WebAuthn and the real Apps Script CacheService only tested with mocks/fakes. Existing phone: Shady must paste new Code.gs + New version, and the old key is kept only if ≥24 chars.
## W5 — Personal insights + lower-risk days (branch w5, worktree ../ketchup-w5)
- src/core/learn.ts: backtest, milestones, phases, patterns (>=3 cycles and >=50%), forYou, glance, yearly/period trend, logging stats. src/core/lowrisk.ts: Ogino-Knaus lower-risk days with all safety stops. src/core/cycles.ts shared helpers.
- predict(): recency-weighted (half-life 4) over last 12 valid cycles once >=3 cycles; older rule below that.
- UI: Today (For you card, lower-risk line, aqua dial arc), Calendar (water drop, legend, honest line, day sheet), Insights (Learning, Patterns, Glance, LongView in Insights/Learning.tsx), Settings toggle. Demo seed has habits so patterns appear.
- Tests: vitest 229/229 (10 files), tsc clean. Screenshots: shots/w5/.
- Merge-sensitive: src/core/types.ts, defaults.ts, predict.ts, brand.ts (COPY.learn + COPY.lowRisk), tokens.css, icons.tsx, Settings/index.tsx (+settings.css), data/demo.ts, Calendar/*, Today/*, CycleDial.*, Insights/index.tsx.
- Gaps: showLowRisk is per-device (not synced); JS bundle is ~52 kB gzip total vs 120 budget (OK). Water drop is small on 320px cells.

## W6 Breathing-room pass
- Calendar: no boxed card, 56px rows (52px at <=360), 8px between weeks, 17px day numbers, 40px period pills, marker lane under each number (log dot, fertile diamond, lower-risk emoji). Legend + honesty line moved behind an (i) "What the marks mean" sheet. "Add a past period" is a secondary button. Periods list: last 3 as 64px tap rows (tap = edit sheet, delete lives there), "See all periods" sheet. Today chip sits beside the year, only off-month.
- Today: 32px between blocks; status cards share one .scard style, max 2 shown + "N more"; flow chips 2x2 at <=360; symptoms show 4 + "More"; wider gaps in How's today.
- Insights/Settings: 32px section rhythm, 64px rows, 20px card padding; removed the doubled gutter. Tokens: gutter 20px, --block-gap, --section-gap, --card-pad.
- Marker: lower-risk = native emoji (src/ui/Aubergine.tsx, aria-hidden; cell aria-label "lower-risk day"); aqua water drop, aqua dial arc and --lowrisk tokens removed. Brand strings updated.
- Tests: vitest 249/249 (12 files), tsc clean, playwright 5/5, build ok (59 kB gzip JS), Lighthouse a11y 100 (Today, demo).
- Shots: shots/w6/before and shots/w6/after (320/390/430/1280 light, 390 dark); script shots/w6/shoot.mjs.
- Gaps: sloplint not installed here, so not run. Emoji not checked on a real Android device (CSS stack lists Noto Color Emoji). Lighthouse only on Today.

## W7 Reminder notifications "from Nirsh"
- Lower-risk tests rewritten for the contiguous rule (+ consecutive 20/21/22 test); lowRisk gained `nextRunStart`. Committed separately.
- Code.gs: `REMINDERS` pools at top; timed 15-min events at reminder hour, popup 0, tagged `ketchup`/`ketchup_kind`; kinds due/arrived/late/checkin/end/lowrisk; one per day, 21-day horizon; rotation (no repeat of last 3) in Script Properties; payload stored (`LAST_PAYLOAD`) for the 8am refresh; `reminder.test` action. Mock server reuses the real planner.
- Client: `src/data/reminders.ts` payload builder, `sendTestReminder`, Settings → Reminders (time, per-kind toggles with examples, test button, iPhone/Android setup copy). SETUP.md + PROTOCOL.md updated.
- Tests: vitest 262 pass; apps-script node --test 66 pass; tsc clean; build ok; playwright 5 pass.
- Gaps: real CalendarApp untested (fake calendar only) — redeploy script and use the test button on her phone. reminderHour is per device (not in synced settings). The test-sent note shows at the bottom of Settings.

## W8: comfort messages from Nirsh
- The sweet-treat line was removed everywhere; 'due' line is now "...Hugs and kisses on standby 💋" (Code.gs, brand.ts). A node test greps src, apps-script, tests and top-level docs for it.
- New kind `comfort` (default on): Code.gs `COMFORT_SLOTS` 11:00 / 15:00 / 20:30 on pain days (period days 1-2 from the open period, latest start, or the predicted start unless already logged; plus client `painDays`, 4 per cycle max). 11:00 and 20:30 use pool `comfort`, 15:00 `textme`. Last-6 no-repeat per pool. New REMINDERS pools `comfort` and `textme`.
- Client: `painDays` and `cycleStart` and `partnerPhone` in the calendar.sync payload (src/data/reminders.ts, reuses learn.ts findPatterns for cramps); Settings toggle "Little notes from Nirsh", "Nirsh's number" field (synced setting `partnerPhone`; description gets sms: and wa.me links only when set).
- `reminder.test` takes optional `kind` (Settings button sends `textme`); new `reminder.testNow` (1 min ahead, default kind textme). mock-server mirrors both.
- Tests: tsc clean; vitest 268 pass; node --test 80 pass; playwright 5 pass; build ok.
- Gaps: "never two from the same pool in a row" is enforced within a day (comfort, textme, comfort) and by the last-6 line memory, not across the 20:30 -> next 11:00 boundary. Existing protocol/reminders tests set comfort:false in their base payloads so they keep checking the old kinds. Redeploy of Code.gs needed.

## W9 — Easter eggs for Shady + tiny 🍆 (done)
- Calendar: lower-risk marker now 9px, top-right of the cell, opacity .85, on every lower-risk day (24 in view in demo at 320 and 390); legend unchanged.
- src/eggs/**: letter (long-press logo/wordmark), blush x7, anniversary greeting + once-a-day burst, long-press greeting = love clock, hearts rain (shake or triple-tap dial), 11:11 wish, day-one sweet toast, credits (5 taps on version), "Secrets found: n/6" row after first find. Mounted inside the unlocked shell only. All copy in COPY.eggs (brand.ts; letter marked "Nirsh: write your own letter here").
- Phone number is NOT in src: Text/WhatsApp buttons read settings.partnerPhone and hide when unset. iOS shake permission is requested only from the "Allow shake" button in the secrets row.
- Reduced motion: still hearts instead of rain/bursts, letter skips the unfold.
- Tests: tests/unit/eggs.test.ts, tests/e2e/eggs.spec.ts. Shots: shots/w9/. Lighthouse a11y 100 (demo Today).
- Gaps: sloplint not installed (not run). Lighthouse run only on Today. Shake untested on a real device. Day-one toast replaces the old startedToast text for today and back-dated starts.
