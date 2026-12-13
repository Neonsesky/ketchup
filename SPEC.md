# Ketchup — build contract (binding for every worker)

App name: **Ketchup** (period tracker for Fatima, nickname "Shady"). The name is a playful euphemism
("ketchup's here"). Every user-facing string lives in `src/brand.ts` so a rename is one file.
Read `PLAN.md` for product background; where PLAN and SPEC disagree, SPEC wins.

## 0. House rules for workers (non-negotiable)
- **The user is watching a movie on this Mac. Never open a visible window.** No `open` command, no
  headed browsers, no `playwright --headed`, no `npx vite --open`, no `code`/`osascript`/`say`.
  Browsers only headless (Playwright `headless: true`, Chrome `--headless=new`). Dev servers only
  bound to 127.0.0.1, started in the background and killed when done (record the PID).
- Do not use any browser-automation or computer-use tool. Terminal + files only.
- Stay inside `~/Documents/GitHub/ketchup`. Touch only files your brief says you own; if you need a
  change in a file you don't own, write it in `STATUS.md` under "Requests" instead.
- Commit your own work on `main` with clear messages (`git add <your files>`; never `git add -A`
  of other people's files; never force-push). Don't push — the orchestrator deploys.
- Finish by appending a ≤20-line section to `STATUS.md`: what you built, test results (real output),
  known gaps. Never claim a test passed that you didn't run.
- No secrets in the repo. No third-party network requests at runtime (no Google Fonts CDN, no
  analytics). Fonts self-hosted under `public/fonts/` (OFL licences included).

## 1. Stack
Vite 6 + Preact 10 + TypeScript (strict) + `vite-plugin-pwa`. No UI kit, no Tailwind; CSS files per
component using tokens from `src/styles/tokens.css`. Vitest + `fake-indexeddb` for unit tests,
Playwright (chromium, headless) for e2e. Base path `/ketchup/` (GitHub Pages
`https://neonsesky.github.io/ketchup/`). Budget: ≤120 KB JS gzipped total.

## 2. Folder ownership
| Path | Owner |
|---|---|
| `brand/**`, `public/icons/**`, `public/fonts/**`, `src/styles/tokens.css`, `src/styles/base.css`, `src/ui/icons.tsx` | Brand worker (W1a) |
| `apps-script/**`, `SETUP.md` | Backend worker (W1b) |
| scaffold (`package.json`, `vite.config.ts`, `tsconfig*`, `index.html`, `src/main.tsx`), `src/core/**`, `src/data/**`, `src/brand.ts`, `tests/unit/**` | Core worker (W1c) |
| `src/app/**` (shell, router, tab bar, toast, sheet primitive), `src/screens/Today/**`, `src/ui/MoonRing*`→ named `src/ui/CycleDial*` | W2a |
| `src/screens/Calendar/**` | W2b |
| `src/screens/Insights/**`, `src/screens/Settings/**`, `src/screens/Onboarding/**` | W2c |

## 3. Domain types (`src/core/types.ts`, owned by W1c — everyone imports these)
```ts
export type ISODate = string;            // 'YYYY-MM-DD', local calendar date, never a Date object in storage
export type Flow = 'spotting' | 'light' | 'medium' | 'heavy';
export type Mood = 'great' | 'good' | 'meh' | 'low' | 'awful';
export type Symptom = 'cramps' | 'headache' | 'bloating' | 'tender' | 'acne' | 'tired' | 'cravings' | 'backache';
export interface Period { id: string; start: ISODate; end: ISODate | null; source: 'tap' | 'manual' | 'import';
  note: string; created_at: string; updated_at: string; deleted: boolean; }
export interface DayLog { date: ISODate; flow: Flow | null; symptoms: Symptom[]; mood: Mood | null; note: string;
  updated_at: string; deleted: boolean; }
export interface Settings { typicalPeriodLength: number; typicalCycleLength: number; showFertile: boolean;
  theme: 'auto' | 'light' | 'dark'; remindersOn: boolean; onboarded: boolean;
  syncUrl: string; syncKey: string; lastSyncAt: string | null; }
export interface Prediction { cycleDay: number | null; currentPeriod: Period | null; periodDay: number | null;
  nextStart: ISODate | null; windowStart: ISODate | null; windowEnd: ISODate | null; lateBy: number;
  avgCycle: number | null; avgPeriod: number | null; variability: number | null; confidence: 'none' | 'low' | 'ok';
  fertileStart: ISODate | null; fertileEnd: ISODate | null; ovulation: ISODate | null; cycles: CycleStat[]; }
export interface CycleStat { start: ISODate; length: number | null; periodLength: number | null; }
```
Timestamps (`created_at`, `updated_at`) are ISO-8601 UTC strings. `id` = `crypto.randomUUID()`.

## 4. Core API (W1c) — screens use only these
`src/core/dates.ts`: `today(): ISODate`, `addDays`, `diffDays(a,b)` (b−a), `fmtShort(d)` → "Jan 9", `fmtLong`, month grid helper `monthMatrix(year, month, weekStartsOn=1)`.
`src/core/predict.ts`: `predict(periods: Period[], settings: Settings, todayISO: ISODate): Prediction` — pure.
  Rules: exclude deleted; cycles = gaps between consecutive starts; use last ≤6, drop <15 or >60 days and IQR outliers;
  avgCycle = mean (rounded) else settings.typicalCycleLength; window = ±clamp(round(SD),1,4) (±2 when <3 cycles);
  confidence none (0 periods) / low (<3 cycles) / ok; open period older than avgPeriod+3 days is treated as ended at
  start+avgPeriod−1 for prediction; lateBy = max(0, today − windowEnd); ovulation = nextStart−14,
  fertile = ov−5..ov+1.
`src/core/merge.ts`: `startPeriod(periods, date, source)` (closes an open period at its average length first; merges if the
  date lies in/adjacent ±1 day to an existing period), `endPeriod(periods, id, date)`, `addPastPeriod(periods, start, end)`
  (merges overlaps), `deletePeriod` (soft), `isPeriodDay(periods, date)`.
`src/data/store.ts`: a tiny signal store (`@preact/signals`) exposing `periods`, `days`, `settings`, `prediction` (computed),
  `syncState` ('idle'|'syncing'|'offline'|'error'|'unauthorized'), and actions: `logStart(date)`, `logEnd(date)`,
  `addPast(start,end)`, `updatePeriod(p)`, `removePeriod(id)`, `undo()` (last action), `saveDay(d)`, `updateSettings(patch)`,
  `syncNow()`, `exportCSV(): string`, `importCSV(text)`. All actions write IndexedDB immediately, enqueue to the outbox,
  then trigger a debounced sync. Store also seeds demo data when `?demo=1` is in the URL (4 years of realistic cycles,
  27–31 days, periods 4–6 days, some day logs) — used by screenshots, never persisted to the Sheet.

## 5. Wire protocol (W1b implements server, W1c implements client + `apps-script/mock-server.mjs` is W1b's)
Base on `~/Documents/GitHub/suite-nothings/apps-script/PROTOCOL.md` (read it). Requests: `POST <syncUrl>` with
`Content-Type: text/plain;charset=utf-8` (no preflight), body JSON `{ key, action, ...payload }`. Responses JSON
`{ ok: true, ... }` or `{ ok: false, error: 'unauthorized'|'bad_request'|'server' , message }`.
- `ping` → `{ ok, server_time, version }`
- `pull { since: string|null }` → `{ ok, server_time, periods: Period&{server_updated_at}[], days: DayLog&{server_updated_at}[], settings: Record<string,string> }` (rows with `server_updated_at > since`, all when null)
- `push { ops: Op[] }` where `Op = { kind:'period', row: Period } | { kind:'day', row: DayLog } | { kind:'setting', key, value }` → `{ ok, server_time, applied: number, rejected: number }`. Last-write-wins by `updated_at` (server keeps the newer row; equal → incoming wins). Server stamps `server_updated_at`.
- `calendar.sync { nextStart, windowStart, windowEnd, lateBy, remindersOn }` → `{ ok, created, removed }`.
Sheet tabs: `Periods`, `Days`, `Settings`, `Log`. Columns located by header name. All date/timestamp cells written as text (`@` format).
Key check: `key === PropertiesService.getScriptProperties().getProperty('APP_KEY')`, otherwise `unauthorized`.
Client sync cycle: push outbox (batches of 100) → pull since `lastSyncAt` → merge by `updated_at` → set `lastSyncAt = server_time`.
On `navigator.onLine === false` or fetch failure: state 'offline', retry on `online` event and every 60 s while visible.

## 6. UX contract (all screens)
- Phone first. Must look right at **320, 375, 390, 430** CSS px wide, and desktop 1280 (content max-width 520 px
  centred for single-column screens, side rail nav ≥ 900 px). Bottom tab bar on phone (Today, Calendar, Insights, Settings)
  respecting `env(safe-area-inset-bottom)`.
- Targets ≥ 44 px. Inputs ≥ 16 px font. `touch-action: manipulation`, no tap highlight, `100dvh`.
- Bottom sheets: spring-ish `cubic-bezier(.32,.72,0,1)` ~380 ms, drag-down to close, Esc closes, focus trapped.
- Every write shows a toast with **Undo** (6 s). Haptics: `navigator.vibrate?.(10)` on primary actions.
- Respect `prefers-reduced-motion` (no movement, opacity only). Respect theme setting + `prefers-color-scheme`.
- Copy: warm, short, never clinical, sentence case, no exclamation marks in system text, no emoji as UI icons.
  Main button: **"Ketchup's here"** with sub-label "My period started". While on: "Day N" + button **"It's over"**.
- Anti-AI look: no violet/lavender, no pink→purple gradients, no glassmorphism, no sparkle icons, no generic
  stat-card grids with icon-in-circle, no Inter/Fraunces/Instrument Serif. Must pass hallmark `sloplint --scope app`.
- Accessibility: every control has an accessible name, visible focus ring, contrast AA, calendar days have
  `aria-label="Mon 9 January, period day 2"` style labels.
