#!/usr/bin/env node
// Ketchup mock Apps Script server: same protocol as Code.gs, in memory, zero dependencies.
// Env: MOCK_PORT (default 8787), APP_KEY (default below, must be 24+ chars like the real script). Binds 127.0.0.1 only.
import http from 'node:http';
import vm from 'node:vm';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// The mock schedules with the real planner from Code.gs (loaded in a vm; Code.gs has no top-level side effects),
// so the two can never disagree about which reminder fires on which day.
const gs = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('./Code.gs', import.meta.url), 'utf8'), gs, { filename: 'Code.gs' });
const pad2 = (n) => String(n).padStart(2, '0');
const localIso = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const VERSION = '1.1.0';
const DEFAULT_KEY = 'ketchup-test-key-0123456789abcdef';
const MIN_KEY_LEN = 24, MAX_FAILS = 10, FAIL_WINDOW_MS = 3600000, LOCK_MS = 3600000, MAX_BODY = 1048576;

export function createMock({ key = DEFAULT_KEY, clock = Date.now } = {}) {
  const state = { periods: new Map(), days: new Map(), settings: new Map(), calendar: { calls: [], current: null, test: null }, log: [] };
  let lastStamp = '';
  const now = () => {
    let t = new Date().toISOString();
    if (t <= lastStamp) t = new Date(Date.parse(lastStamp) + 1).toISOString(); // strictly increasing
    lastStamp = t;
    return t;
  };
  const s = (v) => (v === null || v === undefined ? '' : String(v));
  const err = (error, message) => ({ ok: false, error, message });

  // Brute-force lockout, same rules as Code.gs: 10 wrong keys in an hour lock every request for an hour.
  let auth = { n: 0, t0: 0, lockUntil: 0 };
  const isLocked = () => auth.lockUntil > clock();
  const lockedReply = () => err('locked', 'Too many wrong tries. Locked for an hour.');
  function recordFail() {
    const t = clock();
    if (!auth.t0 || t - auth.t0 > FAIL_WINDOW_MS || (auth.lockUntil && auth.lockUntil <= t)) auth = { n: 0, t0: t, lockUntil: 0 };
    auth.n++;
    state.log.push({ timestamp: new Date(t).toISOString(), action: 'auth_fail', detail: `count=${auth.n}` });
    if (auth.n >= MAX_FAILS) {
      auth.lockUntil = t + LOCK_MS;
      state.log.push({ timestamp: new Date(t).toISOString(), action: 'locked', detail: `after ${auth.n} wrong keys, for 60 min` });
    }
  }
  const timingSafe = (a, b) => {
    if (typeof a !== 'string') return false;
    let diff = a.length ^ b.length;
    for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    return diff === 0;
  };

  function upsert(map, id, row, t) {
    const cur = map.get(id);
    if (cur && cur.updated_at && row.updated_at && row.updated_at < cur.updated_at) return false;
    map.set(id, { ...row, server_updated_at: t });
    return true;
  }

  function handle(req) {
    if (!req || typeof req !== 'object') return err('bad_request', 'Body must be JSON.');
    if (isLocked()) return lockedReply();
    if (typeof key !== 'string' || key.length < MIN_KEY_LEN) return err('server', 'Run setup() — passphrase not set or too short');
    if (!timingSafe(req.key, key)) { recordFail(); return err('unauthorized', 'Wrong or missing key.'); }
    if (auth.n || auth.lockUntil) auth = { n: 0, t0: 0, lockUntil: 0 };
    switch (req.action) {
      case 'auth.check': return { ok: true };
      case 'ping': return { ok: true, server_time: now(), version: VERSION };
      case 'pull': {
        const since = req.since ? String(req.since) : null;
        const f = (r) => since === null || r.server_updated_at > since;
        const settings = {};
        for (const [k, v] of state.settings) if (f(v)) settings[k] = v.value;
        return {
          ok: true, server_time: now(),
          periods: [...state.periods.values()].filter(f).map((r) => ({ ...r })),
          days: [...state.days.values()].filter(f).map((r) => ({ ...r })),
          settings,
        };
      }
      case 'push': {
        if (!Array.isArray(req.ops)) return err('bad_request', 'ops must be an array.');
        for (const op of req.ops) {
          const ok = op && ((op.kind === 'period' && op.row?.id) || (op.kind === 'day' && op.row?.date) || (op.kind === 'setting' && typeof op.key === 'string' && op.key));
          if (!ok) return err('bad_request', 'Unknown or incomplete op.');
        }
        const t = now();
        let applied = 0, rejected = 0;
        for (const op of req.ops) {
          let r;
          if (op.kind === 'period') {
            const p = op.row;
            r = upsert(state.periods, p.id, { id: s(p.id), start: s(p.start), end: p.end ? s(p.end) : null, source: s(p.source) || 'manual', note: s(p.note), created_at: s(p.created_at), updated_at: s(p.updated_at), deleted: !!p.deleted }, t);
          } else if (op.kind === 'day') {
            const d = op.row;
            r = upsert(state.days, d.date, { date: s(d.date), flow: d.flow || null, symptoms: Array.isArray(d.symptoms) ? d.symptoms : [], mood: d.mood || null, note: s(d.note), updated_at: s(d.updated_at), deleted: !!d.deleted }, t);
          } else {
            state.settings.set(op.key, { value: s(op.value), updated_at: t, server_updated_at: t });
            r = true;
          }
          r ? applied++ : rejected++;
        }
        state.log.push({ timestamp: t, action: 'push', detail: `ops=${req.ops.length} applied=${applied} rejected=${rejected}` });
        return { ok: true, server_time: t, applied, rejected };
      }
      case 'calendar.sync': {
        const t = new Date(clock());
        const payload = { ...req };
        delete payload.key; delete payload.action;
        const h = Number(payload.reminderHour);
        const sheetHour = Number(state.settings.get('reminderHour')?.value);
        const hour = Number.isInteger(h) && h >= 0 && h <= 23 ? h : Number.isInteger(sheetHour) && sheetHour >= 0 && sheetHour <= 23 ? sheetHour : 9;
        payload.reminderHour = hour;
        const plan = JSON.parse(JSON.stringify(gs.planReminders_(payload, localIso(t), t.getHours() * 60 + t.getMinutes())));
        const prev = state.calendar.current?.events ?? [];
        const k = (e) => `${e.date}|${e.kind}|${e.hour}:${e.minute ?? 0}`;
        const events = [];
        let created = 0, removed = 0;
        for (const e of plan) {
          const eh = e.kind === 'comfort' ? e.hour : hour;
          const old = prev.find((p) => k(p) === k({ ...e, hour: eh }));
          if (old) { events.push(old); continue; }
          if (e.passed) continue;
          const pool = gs.REMINDERS[e.pool || e.kind];
          events.push({ date: e.date, kind: e.kind, hour: eh, minute: e.minute ?? 0, minutes: 15, popupMinutes: 0, title: pool[Math.floor(Math.random() * pool.length)] });
          created++;
        }
        removed = prev.filter((p) => !events.includes(p)).length;
        const on = payload.remindersOn !== false && payload.remindersOn !== 'false';
        state.calendar.current = { ...payload, remindersOn: on, events };
        state.calendar.calls.push({ ...payload, remindersOn: on, created, removed });
        state.log.push({ timestamp: now(), action: 'calendar.sync', detail: `created=${created} removed=${removed}` });
        return { ok: true, created, removed };
      }
      case 'reminder.test':
      case 'reminder.testNow': {
        const kinds = Object.keys(gs.REMINDERS);
        if (req.kind && !gs.REMINDERS[req.kind]) return err('bad_request', 'unknown kind');
        const kind = req.kind || (req.action === 'reminder.testNow' ? 'textme' : kinds[Math.floor(Math.random() * kinds.length)]);
        const pool = gs.REMINDERS[kind];
        const at = new Date(clock() + (req.action === 'reminder.testNow' ? 1 : 2) * 60000).toISOString();
        state.calendar.test = { title: pool[Math.floor(Math.random() * pool.length)], at, popupMinutes: 0 };
        state.log.push({ timestamp: now(), action: 'reminder.test', detail: 'created=1' });
        return { ok: true, created: 1, at };
      }
      case 'debug.state':
        return { ok: true, periods: [...state.periods.values()], days: [...state.days.values()], settings: Object.fromEntries([...state.settings].map(([k, v]) => [k, v.value])), calendar: state.calendar, log: state.log };
      default: return err('bad_request', 'Unknown action.');
    }
  }

  /** Raw request text in, reply object out: lock check, size limit, JSON parse, then handle(). */
  function handleRaw(text) {
    if (isLocked()) return lockedReply();
    if (typeof text !== 'string' || text.length > MAX_BODY) return err('bad_request', 'Request is empty or too large.');
    let req;
    try { req = JSON.parse(text); } catch { return err('bad_request', 'Body must be JSON.'); }
    return handle(req);
  }

  const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
  const server = http.createServer((rq, rs) => {
    const send = (obj) => { rs.writeHead(200, { ...CORS, 'Content-Type': 'application/json; charset=utf-8' }); rs.end(JSON.stringify(obj)); };
    if (rq.method === 'OPTIONS') { rs.writeHead(204, CORS); return rs.end(); }
    if (rq.method === 'GET') return send({ ok: true });
    if (rq.method !== 'POST') return send(err('bad_request', 'Use POST.'));
    let body = '', over = false;
    rq.on('data', (c) => { if (over) return; body += c; if (body.length > MAX_BODY) over = true; });
    rq.on('end', () => send(handleRaw(over ? 'x'.repeat(MAX_BODY + 1) : body)));
  });
  return { server, state, handle, handleRaw };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.env.MOCK_PORT || 8787);
  const { server } = createMock({ key: process.env.APP_KEY || DEFAULT_KEY });
  server.listen(port, '127.0.0.1', () => console.log(`ketchup mock on http://127.0.0.1:${port}`));
}
