/**
 * Ketchup backend — Google Apps Script web app bound to the "Ketchup data" Sheet.
 * Contract: PROTOCOL.md (SPEC §5). Paste this file into Extensions → Apps Script.
 * Run setup() once, then deploy as a Web app (Execute as: Me, Access: Anyone).
 */

var VERSION = '1.1.0';

// Optional: choose your own passphrase instead of a generated one. Put 24+ characters between the quotes,
// run setup(), then clear it again so the passphrase only lives in Script properties.
var PRESET_KEY = '';

var MIN_KEY_LEN = 24;        // refuse to serve with a shorter APP_KEY
var MAX_FAILS = 10;          // wrong keys allowed per window
var FAIL_WINDOW_MS = 3600000;
var LOCK_MS = 3600000;       // lockout length once MAX_FAILS is reached
var MAX_BODY = 1048576;      // 1 MB
var CAL_NAME = 'Ketchup';
var TAG_KEY = 'ketchup';
var DUE_TITLE = 'Ketchup is due';
var LATE_TITLE = 'Ketchup is running late';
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

function parseDay_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function todayDate_() {
  var iso = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return parseDay_(iso);
}

function getCalendar_() {
  var found = CalendarApp.getCalendarsByName(CAL_NAME);
  if (found && found.length) return found[0];
  return CalendarApp.createCalendar(CAL_NAME);
}

function ownEvents_(cal) {
  var from = new Date(Date.now() - 400 * DAY_MS), to = new Date(Date.now() + 800 * DAY_MS);
  return cal.getEvents(from, to).filter(function (ev) { return ev.getTag(TAG_KEY); });
}

function sameDay_(a, b) { return a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }

/** Brings the calendar in line with a prediction. Idempotent. */
function calendarSync_(p, doLog) {
  var created = 0, removed = 0;
  var cal = getCalendar_();
  var events = ownEvents_(cal);
  var on = p.remindersOn !== false && p.remindersOn !== 'false';
  var ws = parseDay_(p.windowStart), we = parseDay_(p.windowEnd);
  var lateBy = Number(p.lateBy) || 0;
  var today = todayDate_();

  var wantDue = on && ws && we && we >= ws;
  var wantLate = on && lateBy > 0;
  var dueKept = false, lateKept = false;

  events.forEach(function (ev) {
    var kind = ev.getTag(TAG_KEY);
    var keep = false;
    if (kind === 'due' && wantDue && !dueKept && ev.isAllDayEvent()
        && sameDay_(ev.getAllDayStartDate(), ws)
        && sameDay_(new Date(ev.getAllDayEndDate().getTime() - DAY_MS), we)) { keep = true; dueKept = true; }
    if (kind === 'late' && wantLate && !lateKept && ev.isAllDayEvent() && sameDay_(ev.getAllDayStartDate(), today)) { keep = true; lateKept = true; }
    if (!keep) { ev.deleteEvent(); removed++; }
  });

  if (wantDue && !dueKept) {
    var endExclusive = new Date(we.getFullYear(), we.getMonth(), we.getDate() + 1);
    var ev = cal.createAllDayEvent(DUE_TITLE, ws, endExclusive);
    ev.setTag(TAG_KEY, 'due');
    ev.removeAllReminders();
    ev.addPopupReminder(15 * 60); // 1 day before start at 9am (all-day events start at 00:00)
    created++;
  }
  if (wantLate && !lateKept) {
    var le = cal.createAllDayEvent(LATE_TITLE, today);
    le.setTag(TAG_KEY, 'late');
    le.removeAllReminders();
    created++;
  }

  var props = PropertiesService.getScriptProperties();
  if (on && wantDue) {
    props.setProperty('LAST_PREDICTION', JSON.stringify({ nextStart: p.nextStart || null, windowStart: p.windowStart, windowEnd: p.windowEnd, remindersOn: true }));
  } else if (!on) {
    props.deleteProperty('LAST_PREDICTION');
  }
  if (doLog) log_('calendar.sync', 'created=' + created + ' removed=' + removed);
  return { ok: true, created: created, removed: removed };
}

function installDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyCalendarRefresh') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyCalendarRefresh').timeBased().everyDays(1).atHour(8).create();
  Logger.log('Daily 8am refresh installed.');
  return 'ok';
}

function dailyCalendarRefresh() {
  var raw = PropertiesService.getScriptProperties().getProperty('LAST_PREDICTION');
  if (!raw) return 'nothing stored';
  var p = JSON.parse(raw);
  var we = parseDay_(p.windowEnd);
  var today = todayDate_();
  p.lateBy = we && today > we ? Math.round((today - we) / DAY_MS) : 0;
  var res = withLock_(function () { return calendarSync_(p, false); });
  log_('daily', 'created=' + res.created + ' removed=' + res.removed);
  return res;
}
