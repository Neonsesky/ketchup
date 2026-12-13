# Ketchup — period tracker for Fatima (Shady): build plan

> Final name: **Ketchup** (overrides "Moonshade" below).

Status: plan only. Nothing built yet. Working name: **Moonshade** (rename = one token in `src/brand.ts` + manifest + icons).
Owner: Nirsh. Built by Sonnet workers + Haiku checkers; Opus planned it and only reviews.

---

## 0. What we learned from your earlier trackers

| | Creative Work Log (mb.io) | Suite Nothings (you + Shady) |
|---|---|---|
| Shape | One HTML file, GitHub Pages, PWA | React + Vite + TS PWA, tests, wave builds in worktrees |
| Backend | Apps Script `doGet/doPost` bound to a Sheet, URL pasted in Settings | Apps Script web app + `APP_KEY` passphrase, `PROTOCOL.md`, offline outbox, last-write-wins |
| Kept | One big primary action, pills not dropdowns, bottom tab bar, quick-pick numbers, undo on delete, CSV export, calendar + charts | `text/plain` POST (no CORS preflight), `server_updated_at` for sync, dates stored as text, mock server for tests |
| Fixed this time | Single file got huge, so modules this time | Took 10 agent branches and still scored Lighthouse 61, so smaller stack, fewer screens, perf budget from day one |

What we copy as-is: the Suite Nothings wire protocol (`~/Documents/GitHub/suite-nothings/apps-script/PROTOCOL.md`), cut down to two tabs.

## 1. Backend: keep Google Sheets + Apps Script

Other options I looked at:
- **Firebase / Supabase**: real-time sync, but it needs an account, keys, a console, security rules, and her health data ends up on a third-party DB. Too much for a two-tab dataset.
- **Local-only + iCloud/Drive file**: no cross-device sync without a login flow.
- **Apps Script + Sheet** (chosen): free, you've shipped it twice, the data is a Sheet she can open, it works on every device, and there's no login screen (just a passphrase, entered once).

Two upgrades over the old trackers:
1. **Offline first.** Everything writes to IndexedDB at once. An outbox pushes to the Sheet when online. The app never waits on Google to show a tap.
2. **Reminders through Google Calendar, no push server.** A daily Apps Script trigger keeps a calendar called "Moonshade" up to date with an all-day "Period expected" event (popup 1 day before) and an optional "Period may be late" event. Her phone's calendar handles the notification on iOS and Android with nothing to install. Web Push stays out of v1: Apps Script can't sign VAPID cleanly and iOS limits it.

Privacy: the Sheet, script and calendar live in **her** Google account (recommended). No analytics, no third-party fonts or CDNs, strict CSP. A wrong passphrase gets `unauthorized`.

## 2. Product: one tap first, details only if she wants them

### Core loop
1. She opens the app and sees one big button: **"My period started"**.
2. Tap → a sheet slides up: **Today · Yesterday · Pick a day** (default Today, so one more tap or just close it). The entry is saved, with a haptic tick and an undo toast for 6 s.
3. While a period is on, Home changes to **"Day 2 of your period"** with a **"It's over"** button. If she forgets, it auto-closes at her average length and asks gently the next time she opens the app.
4. Optional, never required: flow, symptoms, mood, note for any day, picked from chips.

### Screens (4 tabs, bottom bar on phone, side rail on desktop)
| Tab | What's on it |
|---|---|
| **Today** | Cycle moon (a ring that fills like moon phases across the cycle), "Day 14 · next period in about 13 days", the main button, a "How's today?" quick-log row (flow, 8 symptom chips, 5 moods), a late notice if late |
| **Calendar** | Month grid: logged period days filled, predicted days outlined, fertile window (if on) dotted. Tap a day to edit it. **"Add a past period"** = tap the start, tap the end, save. Swipe between months |
| **Insights** | Average cycle, average period, regularity (plain words: "Very regular · varies by ±2 days"), last 6 cycles bar chart, cycle history list (start, length, period days), top symptoms, all with a confidence note when she has fewer than 3 cycles |
| **Settings** | Sync (Sheet URL + passphrase, last synced, "Sync now"), reminders toggle (calendar), fertile window toggle (off by default, marked "estimate, not birth control"), theme light/dark/auto, export CSV, import CSV, install guide, about |

Onboarding (3 screens, skippable): when did your last period start? → usually how long does it last (3–7 chips)? → connect your Sheet (or "Later, keep it on this phone").

### Prediction engine (pure TS, unit tested)
- Cycle length = mean of the last ≤6 complete cycles, ignoring cycles under 15 or over 60 days and IQR outliers. Before any data: 28 days, or what she entered in onboarding.
- Window = ±1 SD, clamped to 1–4 days. Shown as "around Jan 9 (Jan 8–11)".
- Late = today past the predicted start + window → "Late by N days". Never alarming copy.
- Ovulation ≈ next start − 14; fertile window = ov−5 … ov+1 (only when the toggle is on).
- Overlapping or duplicate logs get merged; a start logged while one is open closes the old one at its average length.

### Data model
Sheet tabs (columns found by header name, timestamp cells formatted as plain text):
- `Periods`: `id, start, end, source(tap|manual|import), note, created_at, updated_at, deleted, server_updated_at`
- `Days`: `date, flow(none|spotting|light|medium|heavy), symptoms(csv), mood, note, updated_at, deleted, server_updated_at`
- `Settings`: `key, value`, `Log`: `ts, action, detail`

Wire actions: `ping`, `pull{since}`, `push{ops[]}`, `calendar.sync`. Last write wins on `updated_at`, filtered by `server_updated_at`.

## 3. Brand

**Name options** (pick in §8; my pick first):
1. **Moonshade**: Shady + moon, sounds like a real app, works as a word mark
2. **Red Moon**: your idea, simple, a little dramatic
3. **Shady Days**: playful, personal, she'll get the joke
4. **Cherry Moon**: the cutest of the four

**Concept: "a moon that's hers."** The cycle is drawn as moon phases. The period days are the red moon. The logo is a crescent with a small drop tucked into it.

Rules that keep it from looking AI-made (from hallmark `sloplint --scope app`, impeccable, taste-skill copy rules):
- **No purple or lavender, no pink gradient, no glassmorphism, no sparkle icon, no emoji as UI.** Period apps default to pink/purple; we go warm instead.
- Palette direction: deep pomegranate red, warm cream "paper", ink brown-black, one soft clay accent; real dark mode (night sky, not grey).
- Type: one characterful display face for numbers and headings (big "Day 14") plus a clean UI sans; self-hosted. Avoid Inter, Fraunces and Instrument Serif (AI defaults). The brand worker picks with ui-ux-pro-max and justifies the choice.
- A custom drawn icon set (drop, moon phases, 8 symptoms) in one stroke weight. No generic icon pack look.
- Copy: warm, short, never clinical, never cutesy-overload. "It's over" not "End period". No exclamation marks in system text.
- Motion (emil-design-eng, make-interfaces-feel-better): the main button presses, the moon ring fills on load once, sheets use spring curves, every animation respects reduced motion. Nothing animates for show.
- Native feel (mobile-native): safe areas, no tap flash, no input zoom, 44 px targets, haptics where supported, works at the 320 px width.

Brand deliverables: logo SVG (mark + word mark), app icons (iOS 180, Android 192/512 + maskable, favicon), splash screens, `tokens.css`, a one-page brand sheet.

## 4. Stack
- **Vite + Preact + TypeScript** (3 KB runtime: fast on any phone, and close enough to React that the workers know it). Pick checked with `pick-ui-library`.
- `vite-plugin-pwa` (precache, offline, update prompt), IndexedDB via `idb-keyval`-size helper, no UI kit, hand-built components on tokens.
- Tests: Vitest (prediction, merge, sync against a mock Apps Script), Playwright smoke at 320 / 390 / 1280.
- Hosting: GitHub Pages under `neonsesky` (git push = deploy, same as embeds).
- Perf budget: under 120 KB JS gz, Lighthouse mobile ≥ 95 on Performance, Accessibility, Best Practices and PWA.

**"Downloadable":**
- iPhone: Safari → Share → Add to Home Screen (full screen, own icon). The in-app install guide shows the exact taps.
- Android + desktop Chrome/Edge: real "Install app" button (`beforeinstallprompt`).
- Optional extra: Android APK via PWABuilder (free, sideload). An iOS App Store build needs a $99/yr developer account, so it's not in scope.

## 5. Repo layout
```
fatima-cycle/
  PLAN.md  SPEC.md  DECISIONS.md  STATUS.md  SETUP.md
  apps-script/  Code.gs  PROTOCOL.md  mock-server.mjs
  brand/        logo.svg  icons/  brand-sheet.html  tokens.css
  src/
    brand.ts            # name + copy strings in one place (rename here)
    core/predict.ts  merge.ts  dates.ts       # pure, tested
    data/db.ts  outbox.ts  sync.ts  csv.ts
    ui/ components/  sheets/  moon-ring/
    screens/ Today  Calendar  Insights  Settings  Onboarding
  tests/  e2e/
```

## 6. Build waves (who does what)

Tier rule (from model-routing-orchestration): **Sonnet** builds via `hermes chat -m sonnet --oneshot` (background terminal, notify on exit), **Haiku** reads, checks and screenshots via `delegate_task`, **Opus** (this session) only writes contracts and reviews the reports. Each worker gets the path to this PLAN plus its own brief file and must load the skills listed for it.

| Wave | Worker | Tier | Task | Skills to load | Done when |
|---|---|---|---|---|---|
| **0** | me | Opus | `SPEC.md`, `PROTOCOL.md`, `brand.ts` copy deck, 6 worker briefs | — | briefs written |
| **1a** | Brand | Sonnet | 3 brand directions on one HTML board → I preselect, you confirm → final logo, icons, tokens, brand sheet | hallmark, impeccable, ui-ux-pro-max, uipm-brand, frontend-design | `sloplint` clean, icons render at 16–512 px |
| **1b** | Backend | Sonnet | `Code.gs` (setup(), auth, pull/push, LWW, calendar sync trigger), mock server, protocol tests, `SETUP.md` | — | mock tests green, same contract as PROTOCOL |
| **1c** | Core | Sonnet | Vite/Preact scaffold, IndexedDB, outbox + sync vs mock, `predict.ts` + `merge.ts` with 40+ unit tests | test-driven-development | `vitest` green, sync survives offline/online flips |
| **2a** | Today + log sheet + moon ring | Sonnet | after 1a + 1c | impeccable, make-interfaces-feel-better, mobile-native, emil-design-eng | screenshots 320/390 pass review |
| **2b** | Calendar + add-past-period | Sonnet | parallel, own worktree | gestures, impeccable, mobile-native | same |
| **2c** | Insights + Settings + Onboarding + install guide | Sonnet | parallel, own worktree | ui-ux-pro-max (charts), impeccable | same |
| **3a** | Merge + polish pass | Sonnet | unify spacing/motion, dark mode, reduced motion | review-animations, make-interfaces-feel-better | — |
| **3b** | QA | Haiku ×3 | screenshots at 320/390/1280 light+dark, dogfood script (log → edit → add past → offline → sync), break-ui worst-case data (0 cycles, 1 cycle, 60-day cycle, 5 years of data) | dogfood, break-ui | bug list → back to a Sonnet fixer |
| **3c** | Slop + perf gate | Sonnet | `sloplint --scope app --render`, Lighthouse, a11y | hallmark, web-design-guidelines | 0 FAIL, Lighthouse ≥ 95 |
| **4** | Ship | me + you | GitHub Pages deploy; Apps Script deploy in her Google account (needs a login, so you or she does that click); passphrase; install on her phone; QR card | — | two-device sync test passes on real phones |

Parallelism: 1a/1b/1c run at once, then 2a/2b/2c at once. About 10 Sonnet runs and 4–6 Haiku checks in total. 1b and 1c meet only at `PROTOCOL.md`, and the 2x screens meet only at `tokens.css` + `src/core`, so conflicts stay small.

## 7. Later (not v1)
- PIN / Face ID lock (WebAuthn, local only)
- A read-only "heads-up" link for Nirsh ("period in about 3 days"), only if she turns it on
- Ramadan make-up fasts counter (days missed during her period in Ramadan), if she'd use it
- Pills/medication reminders, PDF summary for a doctor visit
- Web Push when iOS support is reliable

## 8. Decisions needed before wave 1
1. Name: Moonshade / Red Moon / Shady Days / Cherry Moon / other
2. Her phone: iPhone or Android (changes the install guide and haptics)
3. Whose Google account holds the Sheet: hers (recommended) or yours
4. Fertile-window estimate: on or off by default
5. Any of the §7 extras for v1
