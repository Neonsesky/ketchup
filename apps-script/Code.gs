/**
 * Ketchup backend — Google Apps Script web app bound to the "Ketchup data" Sheet.
 * Contract: PROTOCOL.md (SPEC §5). Paste this file into Extensions → Apps Script.
 * Run setup() once, then deploy as a Web app (Execute as: Me, Access: Anyone).
 */

// ───────────── reminder messages ─────────────
// Nirsh: add your own lines here. Each list is one kind of reminder; the notification title is one line from it,
// picked at random (never one of the last 3 used for that kind (last 6 for comfort and textme)). Keep lines under ~70 characters so they fit a
// lock screen. Emoji are fine.
var REMINDERS = {
  due: [
    "Nirsh here: Ketchup's due tomorrow. Hugs and kisses on standby 💋",
    'Weather report from Nirsh: red skies expected tomorrow 🌧️',
    "Tomorrow's forecast: Ketchup. Hot water bottle on duty, ma'am",
    'Heads up Shady, Ketchup lands tomorrow. Be nice to yourself',
    "Nirsh's sixth sense says Ketchup tomorrow. Snacks ready?"
  ],
  arrived: [
    'Has the Ketchup arrived? Tap the big red button 🍅',
    'Knock knock. Is it Ketchup? Log it, Shady',
    'Nirsh is asking for science: did it start today?',
    'Ketchup ETA was today. Has the package been delivered? 📦'
  ],
  late: [
    "Ketchup's fashionably late. Nirsh is pretending not to panic",
    'Still no Ketchup? Log it when it comes, and breathe 💛',
    'Ketchup must be stuck in traffic. Let me know when it\'s here',
    'Running late is very on brand for you, Shady. Log it when it shows'
  ],
  checkin: [
    'How are the cramps treating you? Log it so I know what to bring',
    'Nirsh checking in: mood, flow, snacks needed? Log it 🫶',
    'Day 2 vibes check. Tell Ketchup, then tell me'
  ],
  end: [
    "Is it over? Tap 'It's over' and go be free 🕊️",
    'Nirsh wants to know: are we done with Ketchup this month?',
    'Did the Ketchup bottle run out? Let the app know'
  ],
  lowrisk: [
    '🍆 days start today 😏 says the app, not Nirsh. Wrap it anyway',
    'The app says 🍆 season is open. Nirsh is just the messenger 😇',
    '🍆 days are back. Estimate only, use protection. I love you so much'
  ],
  // Little notes on her likely-pain days (period days 1 and 2, plus days her own log shows cramps).
  // 11:00 and 20:30 use `comfort`, 15:00 uses `textme`. Nirsh: add your own lines here too.
  comfort: [
    "Sending you the biggest hugs and kisses, my baby 💋",
    "If it hurts today, I'm so sorry my darling. Hugs and kisses 🤍",
    "Warm blanket, slow breaths, big hug from me, my sweetheart",
    "Thinking of you, my love. Rest up. I love you so much 💛",
    "You're the strongest person I know, my baby. Hugs and kisses",
    "Be gentle with yourself today, my darling. I love you so much 🫶"
  ],
  textme: [
    "In pain, my baby? Text me right now. I love you so much ❤️",
    "Hurting, my sweetheart? Text me, I'm right here. I love you so much",
    "Don't go through it alone, my love. Text me. I love you so much 💌",
    "Text me when it hurts, my darling. I love you so much 🤍"
  ]
};

var VERSION = '1.1.0';

// Optional: choose your own passphrase instead of a generated one. Put 24+ characters between the quotes,
// run setup(), then clear it again so the passphrase only lives in Script properties.
var PRESET_KEY = '';
// Nirsh's number for the tap-to-text links (filled in the private setup copy only, never in the repo).
var DEFAULT_PHONE = '';

var MIN_KEY_LEN = 24;        // refuse to serve with a shorter APP_KEY
var MAX_FAILS = 10;          // wrong keys allowed per window
var FAIL_WINDOW_MS = 3600000;
var LOCK_MS = 3600000;       // lockout length once MAX_FAILS is reached
var MAX_BODY = 1048576;      // 1 MB
var CAL_NAME = 'Ketchup';
var TAG_KEY = 'ketchup';
var TAG_KIND = 'ketchup_kind';
var APP_URL = 'https://neonsesky.github.io/ketchup/#/today';
var HONESTY = 'Estimate only — not birth control.';
var DEFAULT_HOUR = 9;        // reminder hour; override with the payload's reminderHour or a Settings-sheet row "reminderHour"
var EVENT_MINUTES = 15;
var HORIZON_DAYS = 21;       // how far ahead events are created (the 8am refresh tops this up)
var LATE_MAX = 4;            // "late" nudges: every 2nd day, at most this many
var DEFAULT_KINDS = { due: true, late: true, checkin: false, end: true, lowrisk: true, comfort: true };
var COMFORT_SLOTS = [{ h: 11, m: 0, pool: 'comfort' }, { h: 15, m: 0, pool: 'textme' }, { h: 20, m: 30, pool: 'comfort' }];
var PAIN_CAP = 4;            // likely-pain days per cycle (period days 1-2 first, then the days her own log shows cramps)
var COMFORT_MEMORY = 6;      // comfort/textme lines never repeat within the last 6 used
var DAY_MS = 86400000;

var TABS = {
  Periods: ['id', 'start', 'end', 'source', 'note', 'created_at', 'updated_at', 'deleted', 'server_updated_at'],
  Days: ['date', 'flow', 'symptoms', 'mood', 'note', 'updated_at', 'deleted', 'server_updated_at'],
  Settings: ['key', 'value', 'updated_at', 'server_updated_at'],
  Log: ['timestamp', 'action', 'detail']
};

// ───────────── setup ─────────────

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    ensureHeaders_(sh, TABS[name]);
  });
  var props = PropertiesService.getScriptProperties();
  var existing = props.getProperty('APP_KEY');
  if (!existing || existing.length < MIN_KEY_LEN) {
    var key = PRESET_KEY && PRESET_KEY.length >= MIN_KEY_LEN ? PRESET_KEY : randomKey_();
    props.setProperty('APP_KEY', key);
    Logger.log('Your Ketchup APP_KEY (copy it into the app, Settings): ' + key);
    log_('setup', existing ? 'APP_KEY replaced (old one was too short)' : 'APP_KEY created');
  } else {
    Logger.log('APP_KEY already exists. Find it in Project Settings → Script Properties.');
  }
  return 'ok';
}

/** 40 hex characters (160 bits) from two UUIDs, shown in groups of 8. */
function randomKey_() {
  var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').toLowerCase().slice(0, 40);
  return hex.replace(/(.{8})(?=.)/g, '$1-');
}

function ensureHeaders_(sh, wanted) {
  var existing = [];
  if (sh.getLastRow() >= 1 && sh.getLastColumn() >= 1) {
    existing = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  }
  var headers = existing.filter(function (h) { return h !== ''; });
  wanted.forEach(function (h) {
    if (headers.map(function (x) { return x.toLowerCase(); }).indexOf(h) < 0) headers.push(h);
  });
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.getRange(1, 1, sh.getMaxRows(), headers.length).setNumberFormat('@');
  sh.setFrozenRows(1);
  return headers;
}

// ───────────── HTTP entry points ─────────────

function doGet() {
  return json_({ ok: true });
}

function doPost(e) {
  if (isLocked_()) return json_(lockedReply_());
  var raw = e && e.postData && e.postData.contents;
  if (typeof raw !== 'string' || raw.length > MAX_BODY) {
    return json_({ ok: false, error: 'bad_request', message: 'Request is empty or too large.' });
  }
  var req;
  try {
    req = JSON.parse(raw);
    if (!req || typeof req !== 'object') throw new Error('not an object');
  } catch (err) {
    return json_({ ok: false, error: 'bad_request', message: 'Body must be JSON.' });
  }
  var expected = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  if (!expected || expected.length < MIN_KEY_LEN) {
    return json_({ ok: false, error: 'server', message: 'Run setup() — passphrase not set or too short' });
  }
  if (!authOk_(req.key, expected)) {
    recordFail_();
    return json_({ ok: false, error: 'unauthorized', message: 'Wrong or missing key.' });
  }
  clearFails_();
  try {
    switch (req.action) {
      case 'auth.check': return json_({ ok: true });
      case 'ping': return json_({ ok: true, server_time: nowIso_(), version: VERSION });
      case 'pull': return json_(pull_(req));
      case 'push': return json_(withLock_(function () { return push_(req); }));
      case 'calendar.sync': return json_(withLock_(function () { return calendarSync_(req, true); }));
      case 'reminder.test': return json_(withLock_(function () { return reminderTest_(req.kind, 2); }));
      case 'reminder.testNow': return json_(withLock_(function () { return reminderTest_(req.kind || 'textme', 1); }));
      default: return json_({ ok: false, error: 'bad_request', message: 'Unknown action.' });
    }
  } catch (err) {
    if (err && err.badRequest) return json_({ ok: false, error: 'bad_request', message: err.message });
    return json_({ ok: false, error: 'server', message: 'Something went wrong in the script. See Executions in Apps Script.' });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Constant-time compare over the longer of the two strings. */
function authOk_(key, expected) {
  if (typeof key !== 'string') return false;
  var n = Math.max(key.length, expected.length);
  var diff = key.length ^ expected.length;
  for (var i = 0; i < n; i++) diff |= (key.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  return diff === 0;
}

// ───────────── brute-force lockout (script cache; counts only, never the attempted key) ─────────────

function nowMs_() { return Date.now(); }

function lockedReply_() {
  return { ok: false, error: 'locked', message: 'Too many wrong tries. Locked for an hour.' };
}

function authState_() {
  try {
    var raw = CacheService.getScriptCache().get('auth_state');
    var s = raw ? JSON.parse(raw) : null;
    if (s && typeof s.n === 'number') return s;
  } catch (e) { /* fall through */ }
  return { n: 0, t0: 0, lockUntil: 0 };
}

function saveAuthState_(s) {
  try { CacheService.getScriptCache().put('auth_state', JSON.stringify(s), 21600); } catch (e) { /* best effort */ }
}

function isLocked_() { return authState_().lockUntil > nowMs_(); }

function recordFail_() {
  var lock = LockService.getScriptLock();
  var held = false;
  try { lock.waitLock(5000); held = true; } catch (e) { /* count anyway */ }
  try {
    var t = nowMs_();
    var s = authState_();
    if (!s.t0 || t - s.t0 > FAIL_WINDOW_MS || (s.lockUntil && s.lockUntil <= t)) s = { n: 0, t0: t, lockUntil: 0 };
    s.n++;
    var locking = s.n >= MAX_FAILS;
    if (locking) s.lockUntil = t + LOCK_MS;
    saveAuthState_(s);
    log_('auth_fail', 'count=' + s.n);
    if (locking) log_('locked', 'after ' + s.n + ' wrong keys, for 60 min');
  } finally {
    if (held) lock.releaseLock();
  }
}

function clearFails_() {
  var s = authState_();
  if (s.n || s.lockUntil) saveAuthState_({ n: 0, t0: 0, lockUntil: 0 });
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function nowIso_() { return new Date().toISOString(); }

function badRequest_(msg) { var e = new Error(msg); e.badRequest = true; return e; }

// ───────────── sheet helpers ─────────────

function table_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('Tab "' + name + '" is missing. Run setup().');
  var headers = ensureHeaders_(sh, TABS[name]);
  var last = sh.getLastRow();
  var rows = last > 1 ? sh.getRange(2, 1, last - 1, headers.length).getValues() : [];
  var col = {};
  headers.forEach(function (h, i) { col[h.toLowerCase()] = i; });
  return { sh: sh, headers: headers, rows: rows, col: col };
}

function str_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return v.toISOString();
  return String(v).trim();
}

function dateStr_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return str_(v);
}

function bool_(v) {
  if (v === true || v === 1) return true;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === '1';
}

/** Generic upsert. keyCol = identity column; incoming = array of plain objects. */
function upsert_(t, keyCol, incoming, now) {
  var index = {};
  t.rows.forEach(function (r, i) { var k = str_(r[t.col[keyCol]]); if (k) index[k] = i; });
  var applied = 0, rejected = 0, appended = [];
  var touched = {};
  incoming.forEach(function (obj) {
    var k = str_(obj[keyCol]);
    var ua = str_(obj.updated_at);
    var i = index[k];
    var rowArr;
    if (i !== undefined) {
      var cur = str_(t.rows[i][t.col.updated_at]);
      if (cur && ua && ua < cur) { rejected++; return; }
      rowArr = t.rows[i];
      touched[i] = true;
    } else {
      rowArr = t.headers.map(function () { return ''; });
      t.rows.push(rowArr);
      i = t.rows.length - 1;
      index[k] = i;
      appended.push(i);
    }
    Object.keys(obj).forEach(function (f) {
      var c = t.col[f];
      if (c === undefined) return;
      rowArr[c] = obj[f];
    });
    rowArr[t.col.server_updated_at] = now;
    applied++;
  });
  // write back
  var firstNew = t.rows.length - appended.length;
  Object.keys(touched).forEach(function (i) {
    i = Number(i);
    if (i >= firstNew) return;
    t.sh.getRange(i + 2, 1, 1, t.headers.length).setValues([t.rows[i]]);
  });
  if (appended.length) {
    t.sh.getRange(firstNew + 2, 1, appended.length, t.headers.length).setValues(t.rows.slice(firstNew));
  }
  return { applied: applied, rejected: rejected };
}

// ───────────── push ─────────────

function push_(req) {
  if (!Array.isArray(req.ops)) throw badRequest_('ops must be an array.');
  var now = nowIso_();
  var periods = [], days = [], settings = [];
  req.ops.forEach(function (op) {
    if (!op || typeof op !== 'object') throw badRequest_('Bad op.');
    if (op.kind === 'period' && op.row && op.row.id) periods.push(periodToRow_(op.row));
    else if (op.kind === 'day' && op.row && op.row.date) days.push(dayToRow_(op.row));
    else if (op.kind === 'setting' && typeof op.key === 'string' && op.key) settings.push({ key: op.key, value: op.value === null || op.value === undefined ? '' : String(op.value), updated_at: now });
    else throw badRequest_('Unknown or incomplete op.');
  });
  var applied = 0, rejected = 0;
  function add(r) { applied += r.applied; rejected += r.rejected; }
  if (periods.length) add(upsert_(table_('Periods'), 'id', dedupe_(periods, 'id'), now));
  if (days.length) add(upsert_(table_('Days'), 'date', dedupe_(days, 'date'), now));
  if (settings.length) add(upsertSettings_(settings, now));
  log_('push', 'periods=' + periods.length + ' days=' + days.length + ' settings=' + settings.length + ' applied=' + applied + ' rejected=' + rejected);
  return { ok: true, server_time: now, applied: applied, rejected: rejected };
}

// If one batch carries the same id twice, keep the newest (later wins on ties).
function dedupe_(list, keyCol) {
  var best = {}, order = [];
  list.forEach(function (o) {
    var k = o[keyCol];
    if (!(k in best)) { best[k] = o; order.push(k); }
    else if (str_(o.updated_at) >= str_(best[k].updated_at)) best[k] = o;
  });
  return order.map(function (k) { return best[k]; });
}

function upsertSettings_(list, now) {
  var t = table_('Settings');
  var last = {};
  list.forEach(function (s) { last[s.key] = s; });
  var r = upsert_(t, 'key', Object.keys(last).map(function (k) { return last[k]; }), now);
  return r;
}

function periodToRow_(p) {
  return {
    id: str_(p.id), start: str_(p.start), end: p.end ? str_(p.end) : '',
    source: str_(p.source), note: p.note ? String(p.note) : '',
    created_at: str_(p.created_at), updated_at: str_(p.updated_at),
    deleted: p.deleted ? 'true' : 'false'
  };
}

function dayToRow_(d) {
  return {
    date: str_(d.date), flow: d.flow ? str_(d.flow) : '',
    symptoms: JSON.stringify(Array.isArray(d.symptoms) ? d.symptoms : []),
    mood: d.mood ? str_(d.mood) : '', note: d.note ? String(d.note) : '',
    updated_at: str_(d.updated_at), deleted: d.deleted ? 'true' : 'false'
  };
}

// ───────────── pull ─────────────

function pull_(req) {
  var since = req.since === undefined || req.since === null || req.since === '' ? null : String(req.since);
  var now = nowIso_();
  function newer(t, r) {
    if (since === null) return true;
    return str_(r[t.col.server_updated_at]) > since;
  }
  var pt = table_('Periods'), dt = table_('Days'), st = table_('Settings');
  var periods = [], days = [], settings = {};
  pt.rows.forEach(function (r) {
    var id = str_(r[pt.col.id]);
    if (!id || !newer(pt, r)) return;
    periods.push({
      id: id, start: dateStr_(r[pt.col.start]), end: str_(r[pt.col.end]) ? dateStr_(r[pt.col.end]) : null,
      source: str_(r[pt.col.source]) || 'manual', note: String(r[pt.col.note] === undefined ? '' : r[pt.col.note]),
      created_at: str_(r[pt.col.created_at]), updated_at: str_(r[pt.col.updated_at]),
      deleted: bool_(r[pt.col.deleted]), server_updated_at: str_(r[pt.col.server_updated_at])
    });
  });
  dt.rows.forEach(function (r) {
    var date = dateStr_(r[dt.col.date]);
    if (!date || !newer(dt, r)) return;
    var sym = [];
    try { sym = JSON.parse(str_(r[dt.col.symptoms]) || '[]'); } catch (e) { sym = []; }
    days.push({
      date: date, flow: str_(r[dt.col.flow]) || null, symptoms: Array.isArray(sym) ? sym : [],
      mood: str_(r[dt.col.mood]) || null, note: String(r[dt.col.note] === undefined ? '' : r[dt.col.note]),
      updated_at: str_(r[dt.col.updated_at]), deleted: bool_(r[dt.col.deleted]),
      server_updated_at: str_(r[dt.col.server_updated_at])
    });
  });
  st.rows.forEach(function (r) {
    var k = str_(r[st.col.key]);
    if (!k || !newer(st, r)) return;
    settings[k] = String(r[st.col.value] === undefined ? '' : r[st.col.value]);
  });
  return { ok: true, server_time: now, periods: periods, days: days, settings: settings };
}

// ───────────── log (counts only, never health data) ─────────────

function log_(action, detail) {
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Log');
    if (sh) sh.appendRow([nowIso_(), action, detail]);
  } catch (e) { /* logging must never break a request */ }
}

// ───────────── calendar ─────────────

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function validIso_(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }

function isoAdd_(iso, n) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate());
}

/** Whole days from a to b (b - a). */
function isoDiff_(a, b) {
  var pa = /^(\d{4})-(\d{2})-(\d{2})$/.exec(a), pb = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b);
  return Math.round((Date.UTC(Number(pb[1]), Number(pb[2]) - 1, Number(pb[3])) - Date.UTC(Number(pa[1]), Number(pa[2]) - 1, Number(pa[3]))) / DAY_MS);
}

function parseDay_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function clockDate_() { return new Date(nowMs_()); }

function todayIso_() { return Utilities.formatDate(clockDate_(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }

function isoOf_(date) { return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }

function rand_() { return Math.random(); }

function getCalendar_() {
  var found = CalendarApp.getCalendarsByName(CAL_NAME);
  if (found && found.length) return found[0];
  return CalendarApp.createCalendar(CAL_NAME);
}

/** Only events carrying our tag. Anything else in the calendar is never read or touched. */
function ownEvents_(cal) {
  var now = nowMs_();
  var from = new Date(now - 400 * DAY_MS), to = new Date(now + 800 * DAY_MS);
  return cal.getEvents(from, to).filter(function (ev) { return ev.getTag(TAG_KEY); });
}

function settingFromSheet_(key) {
  try {
    var t = table_('Settings');
    for (var i = 0; i < t.rows.length; i++) {
      if (str_(t.rows[i][t.col.key]) === key) return str_(t.rows[i][t.col.value]);
    }
  } catch (e) { /* no sheet yet */ }
  return '';
}

function validHour_(h) {
  if (h === null || h === undefined || h === '') return null;
  var n = Number(h);
  return isFinite(n) && n >= 0 && n <= 23 && Math.floor(n) === n ? n : null;
}

/** Hour precedence: payload → Settings sheet row "reminderHour" → 9. */
function reminderHour_(p) {
  var h = validHour_(p && p.reminderHour);
  if (h === null) h = validHour_(settingFromSheet_('reminderHour'));
  return h === null ? DEFAULT_HOUR : h;
}

function truthy_(v) { return v === true || v === 'true' || v === 1 || v === '1'; }

/** Her own cramp days as cycle-day numbers: whole numbers 3..60, unique, ascending, at most PAIN_CAP. */
function painDays_(v) {
  if (!Array.isArray(v)) return [];
  var seen = {}, out = [];
  v.forEach(function (n) { n = Number(n); if (isFinite(n) && n >= 1 && n <= 60 && n === Math.floor(n) && !seen[n]) { seen[n] = true; out.push(n); } });
  return out.sort(function (a, b) { return a - b; }).slice(0, PAIN_CAP);
}

/** Nirsh's number, sanitised: optional leading +, then 5-15 digits (spaces, dashes, brackets are dropped). Anything else is ignored. */
function phoneOf_(v) {
  if (v === undefined || v === null) return null;
  var raw = String(v).trim();
  if (!/^\+?[0-9 ()\-.]{5,25}$/.test(raw)) return null;
  var digits = raw.replace(/\D/g, '');
  if (digits.length < 5 || digits.length > 15) return null;
  return { sms: (raw.charAt(0) === '+' ? '+' : '') + digits, digits: digits };
}

/** Clean up what the app sent. Unknown or malformed fields become "not set". */
function normalizeState_(p) {
  p = p || {};
  var k = p.reminderKinds && typeof p.reminderKinds === 'object' ? p.reminderKinds : {};
  var kinds = {};
  Object.keys(DEFAULT_KINDS).forEach(function (key) {
    kinds[key] = k[key] === undefined || k[key] === null ? DEFAULT_KINDS[key] : truthy_(k[key]);
  });
  var iso = function (v) { return validIso_(v) ? v : null; };
  var avg = Number(p.avgPeriod);
  var openStart = iso(p.openPeriodStart);
  var pd = Number(p.periodDay);
  return {
    on: p.remindersOn !== false && p.remindersOn !== 'false',
    hour: validHour_(p.reminderHour) === null ? DEFAULT_HOUR : validHour_(p.reminderHour),
    kinds: kinds,
    nextStart: iso(p.nextStart), windowEnd: iso(p.windowEnd),
    ongoing: truthy_(p.periodOngoing) && !!openStart,
    openStart: openStart,
    periodDay: isFinite(pd) && pd > 0 ? pd : null,
    avgPeriod: isFinite(avg) && avg >= 1 && avg <= 20 ? Math.round(avg) : 5,
    lastLogDate: iso(p.lastLogDate), lowRiskStart: iso(p.lowRiskStart),
    cycleStart: iso(p.cycleStart),
    painDays: painDays_(p.painDays),
    phone: phoneOf_(p.partnerPhone) || phoneOf_(DEFAULT_PHONE)
  };
}

/** Which kind (if any) fires on day d. At most one per day; the first match wins. */
function kindFor_(p, d) {
  var k = p.kinds;
  var logged = !!p.lastLogDate && p.lastLogDate >= d; // she has logged something by this day already
  var late = p.windowEnd ? isoDiff_(p.windowEnd, d) : 0;
  var pd = p.ongoing ? isoDiff_(p.openStart, d) + 1 : 0;
  if (k.due && !logged && p.nextStart === d) return 'arrived';
  if (k.late && !logged && late > 0 && late % 2 === 1 && late <= 2 * LATE_MAX - 1) return 'late';
  if (k.end && p.ongoing && pd === p.avgPeriod + 1) return 'end';
  if (k.checkin && !logged && p.ongoing && (pd === 2 || pd === 3)) return 'checkin';
  if (k.due && p.nextStart && isoAdd_(p.nextStart, -1) === d) return 'due';
  if (k.lowrisk && p.lowRiskStart === d && !(p.windowEnd && d > p.windowEnd)) return 'lowrisk';
  return null;
}

/** Cycle days that usually hurt: 1 and 2, plus her learned days; PAIN_CAP in total (1 and 2 first). */
function painSet_(p) {
  return [1, 2].concat(p.painDays.filter(function (n) { return n > 2; })).slice(0, PAIN_CAP);
}

/** Is d a likely-pain day? Counts from the cycle she is in (open period, else her latest start) and from the predicted next
 *  start (unless she has already logged on or after it: then her real data takes over). */
function isPainDay_(p, d) {
  var set = painSet_(p);
  var starts = [];
  if (p.ongoing) starts.push(p.openStart); else if (p.cycleStart) starts.push(p.cycleStart);
  if (p.nextStart && !(p.lastLogDate && p.lastLogDate >= p.nextStart)) starts.push(p.nextStart);
  return starts.some(function (st) { return set.indexOf(isoDiff_(st, d) + 1) >= 0; });
}

/** Pure: the reminders that should exist, today..today+HORIZON_DAYS. [{ date, kind, passed }] ("passed" = today and the hour is gone). */
function planReminders_(raw, todayISO, minutesNow) {
  var p = normalizeState_(raw);
  var out = [];
  if (!p.on) return out;
  for (var i = 0; i <= HORIZON_DAYS; i++) {
    var d = isoAdd_(todayISO, i);
    var kind = kindFor_(p, d);
    if (kind) out.push({ date: d, kind: kind, hour: p.hour, minute: 0, pool: kind, passed: i === 0 && p.hour * 60 <= minutesNow });
  }
  if (p.kinds.comfort) {
    for (var j = 0; j <= HORIZON_DAYS; j++) {
      var cd = isoAdd_(todayISO, j);
      if (!isPainDay_(p, cd)) continue;
      COMFORT_SLOTS.forEach(function (slot) {
        out.push({ date: cd, kind: 'comfort', hour: slot.h, minute: slot.m, pool: slot.pool, passed: j === 0 && slot.h * 60 + slot.m <= minutesNow });
      });
    }
  }
  return out;
}

/** A random line for `kind`, never one of the last 3 used for it (remembered in Script Properties). */
function partnerPhone_(p) { return phoneOf_(p && p.partnerPhone) || phoneOf_(settingFromSheet_('partnerPhone')) || phoneOf_(DEFAULT_PHONE); }

function memoryFor_(kind) { return kind === 'comfort' || kind === 'textme' ? COMFORT_MEMORY : 3; }

function pickLine_(kind) {
  var pool = REMINDERS[kind] || [];
  if (!pool.length) return '';
  var props = PropertiesService.getScriptProperties();
  var recent = [];
  try { recent = JSON.parse(props.getProperty('ROT_' + kind) || '[]'); } catch (e) { recent = []; }
  if (!Array.isArray(recent)) recent = [];
  var mem = memoryFor_(kind);
  var keep = Math.min(mem, pool.length - 1);
  recent = recent.slice(Math.max(0, recent.length - keep));
  var fresh = pool.filter(function (t) { return recent.indexOf(t) < 0; });
  if (!fresh.length) fresh = pool;
  var pick = fresh[Math.min(fresh.length - 1, Math.floor(rand_() * fresh.length))];
  recent.push(pick);
  props.setProperty('ROT_' + kind, JSON.stringify(recent.slice(-mem)));
  return pick;
}

/** Event description: one more line from the same pool, the honesty tail for lowrisk, then the link. */
function describe_(kind, title, phone) {
  var others = (REMINDERS[kind] || []).filter(function (t) { return t !== title; });
  var parts = [];
  if (others.length) parts.push(others[Math.min(others.length - 1, Math.floor(rand_() * others.length))]);
  if (kind === 'lowrisk') parts.push(HONESTY);
  if ((kind === 'comfort' || kind === 'textme') && phone) parts.push('Text Nirsh: sms:' + phone.sms + '\nWhatsApp: https://wa.me/' + phone.digits);
  parts.push('Open Ketchup: ' + APP_URL);
  return parts.join('\n\n');
}

function createReminder_(cal, kind, start, title, pool, phone) {
  var ev = cal.createEvent(title, start, new Date(start.getTime() + EVENT_MINUTES * 60000));
  ev.setDescription(describe_(pool || kind, title, phone));
  ev.setTag(TAG_KEY, '1');
  ev.setTag(TAG_KIND, kind);
  ev.removeAllReminders();
  ev.addPopupReminder(0);
  return ev;
}

function startOf_(iso, hour, minute) {
  var d = parseDay_(iso);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute || 0, 0);
}

function hhmm_(date) { return pad2_(date.getHours()) + pad2_(date.getMinutes()); }

/** Brings the calendar in line with the app's state. Idempotent: keeps matching events (same day, kind and hour). */
function calendarSync_(p, doLog) {
  p = p || {};
  var created = 0, removed = 0;
  var cal = getCalendar_();
  var now = clockDate_();
  var hour = reminderHour_(p);
  var payload = {};
  Object.keys(p).forEach(function (key) { if (key !== 'key' && key !== 'action') payload[key] = p[key]; });
  payload.reminderHour = hour;
  var on = normalizeState_(payload).on;
  var phone = partnerPhone_(payload);
  var plan = planReminders_(payload, todayIso_(), now.getHours() * 60 + now.getMinutes());
  var want = {};
  plan.forEach(function (e) { want[e.date + '|' + e.kind + '|' + pad2_(e.hour) + pad2_(e.minute)] = e; });
  var kept = {};

  ownEvents_(cal).forEach(function (ev) {
    var kind = ev.getTag(TAG_KIND);
    if (kind === 'test') { // a "send me a test" event: leave it until it is a day old
      if (ev.getStartTime().getTime() < now.getTime() - DAY_MS) { ev.deleteEvent(); removed++; }
      return;
    }
    if (kind && !ev.isAllDayEvent() && ev.getTag(TAG_KEY) === '1') {
      var start = ev.getStartTime();
      var key = isoOf_(start) + '|' + kind + '|' + hhmm_(start);
      if (want[key] && !kept[key]) { kept[key] = true; return; }
    }
    ev.deleteEvent(); // stale, moved, duplicate, or the old all-day format
    removed++;
  });

  plan.forEach(function (e) {
    if (kept[e.date + '|' + e.kind + '|' + pad2_(e.hour) + pad2_(e.minute)] || e.passed) return;
    createReminder_(cal, e.kind, startOf_(e.date, e.hour, e.minute), pickLine_(e.pool), e.pool, phone);
    created++;
  });

  var props = PropertiesService.getScriptProperties();
  if (on) props.setProperty('LAST_PAYLOAD', JSON.stringify(payload));
  else props.deleteProperty('LAST_PAYLOAD');
  if (doLog) log_('calendar.sync', 'created=' + created + ' removed=' + removed);
  return { ok: true, created: created, removed: removed };
}

/** A test reminder `minutes` from now with a line from `kind` (random pool when omitted). Replaces the previous test event.
 *  reminder.test sends it 2 minutes out (Settings button), reminder.testNow 1 minute out (remote check). */
function reminderTest_(kind, minutes) {
  if (kind !== undefined && kind !== null && kind !== '' && !REMINDERS[kind]) throw badRequest_('unknown kind');
  var cal = getCalendar_();
  ownEvents_(cal).forEach(function (ev) { if (ev.getTag(TAG_KIND) === 'test') ev.deleteEvent(); });
  if (!kind) {
    var kinds = Object.keys(REMINDERS);
    kind = kinds[Math.min(kinds.length - 1, Math.floor(rand_() * kinds.length))];
  }
  var pool = REMINDERS[kind];
  var title = pool[Math.min(pool.length - 1, Math.floor(rand_() * pool.length))];
  var start = new Date(nowMs_() + minutes * 60000);
  createReminder_(cal, 'test', start, title, kind, partnerPhone_({}));
  log_('reminder.test', 'created=1 kind=' + kind);
  return { ok: true, created: 1, kind: kind, at: start.toISOString() };
}

function installDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyCalendarRefresh') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyCalendarRefresh').timeBased().everyDays(1).atHour(8).create();
  Logger.log('Daily 8am refresh installed.');
  return 'ok';
}

/** Runs from the 8am trigger: schedules from the last state the app sent, so reminders work without opening the app. */
function dailyCalendarRefresh() {
  var raw = PropertiesService.getScriptProperties().getProperty('LAST_PAYLOAD');
  if (!raw) return 'nothing stored';
  var p = JSON.parse(raw);
  var res = withLock_(function () { return calendarSync_(p, false); });
  log_('daily', 'created=' + res.created + ' removed=' + res.removed);
  return res;
}
