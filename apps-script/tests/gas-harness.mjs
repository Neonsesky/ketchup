// Loads the real Code.gs into a vm with fake Google services. Returns { call, ctx, sheets, calendar, props }.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function fakeSheet(name) {
  const grid = []; // grid[r][c]
  const sh = {
    name, grid, formats: new Set(), frozen: 0,
    getLastRow: () => grid.length,
    getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
    getMaxRows: () => Math.max(1000, grid.length),
    setFrozenRows(n) { sh.frozen = n; },
    appendRow(row) { grid.push([...row]); },
    getRange(r, c, nr = 1, nc = 1) {
      return {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (grid[r - 1 + i]?.[c - 1 + j] ?? ''))),
        setValues(vals) {
          vals.forEach((row, i) => {
            while (grid.length < r + i) grid.push([]);
            row.forEach((v, j) => { grid[r - 1 + i][c - 1 + j] = v; });
          });
        },
        setNumberFormat(f) { sh.formats.add(f + ':' + c + '-' + (c + nc - 1)); },
      };
    },
  };
  return sh;
}

function fakeCalendar(name, DAY = 86400000) {
  const events = [];
  const mk = (title, start, end, allDay) => {
    const ev = { title, start, end: end || new Date(start.getTime() + (allDay ? DAY : 900000)), allDay, tags: {}, reminders: [], description: '', deleted: false };
    const api = {
      raw: ev,
      getTag: (k) => ev.tags[k] || '',
      setTag(k, v) { ev.tags[k] = v; return api; },
      isAllDayEvent: () => ev.allDay,
      getAllDayStartDate: () => ev.start,
      getAllDayEndDate: () => ev.end,
      getStartTime: () => ev.start,
      getEndTime: () => ev.end,
      getTitle: () => ev.title,
      getDescription: () => ev.description,
      setDescription(d) { ev.description = d; return api; },
      removeAllReminders() { ev.reminders = []; return api; },
      addPopupReminder(m) { ev.reminders.push(m); return api; },
      deleteEvent() { ev.deleted = true; events.splice(events.indexOf(api), 1); },
    };
    events.push(api);
    return api;
  };
  return {
    name, events,
    getEvents: () => [...events],
    createAllDayEvent: (t, s, e) => mk(t, s, e, true),
    createEvent: (t, s, e) => mk(t, s, e, false),
  };
}

export function loadGas({ patch = (c) => c } = {}) {
  const code = patch(fs.readFileSync(path.join(here, '..', 'Code.gs'), 'utf8'));
  const sheets = {};
  const props = {};
  const cache = {};
  const calendars = [];
  const out = { log: [] };
  const triggers = [];
  const sandbox = {
    console,
    Logger: { log: (m) => out.log.push(m) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => sheets[n] || null,
        insertSheet: (n) => (sheets[n] = fakeSheet(n)),
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); },
        deleteProperty: (k) => { delete props[k]; },
      }),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = String(v); }, remove: (k) => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; }, getContent() { return text; } }),
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate(d) {
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
      },
    },
    Session: { getScriptTimeZone: () => 'Asia/Dubai' },
    CalendarApp: {
      getCalendarsByName: (n) => calendars.filter((c) => c.name === n),
      createCalendar: (n) => { const c = fakeCalendar(n); calendars.push(c); return c; },
    },
    ScriptApp: {
      getProjectTriggers: () => triggers,
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: (fn) => {
        const t = { fn, getHandlerFunction: () => fn };
        const b = { timeBased: () => b, everyDays: () => b, atHour: (h) => { t.hour = h; return b; }, create: () => { triggers.push(t); return t; } };
        return b;
      },
    },
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(code, ctx, { filename: 'Code.gs' });
  vm.runInContext('nowMs_ = function () { return __clock === null ? Date.now() : __clock; }', Object.assign(ctx, { __clock: null }));
  const setNow = (ms) => { ctx.__clock = ms; };
  const call = async (body) => {
    const res = ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } });
    return JSON.parse(res.getContent());
  };
  return { call, setNow, cache, ctx, sheets, calendars, props, triggers, out, doGet: () => JSON.parse(ctx.doGet().getContent()) };
}
