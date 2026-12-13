import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadGas } from './gas-harness.mjs';

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TODAY = '2026-12-13';
const at = (isoDate, h = 0, m = 0) => { const [y, mo, d] = isoDate.split('-').map(Number); return new Date(y, mo - 1, d, h, m).getTime(); };
const add = (isoDate, n) => iso(new Date(at(isoDate) + n * DAY + 3600000)); // +1h guards DST
const plain = (x) => JSON.parse(JSON.stringify(x));

/** Base state: next period predicted 20 days out, nothing ongoing. */
const base = (over = {}) => ({
  nextStart: add(TODAY, 20), windowStart: add(TODAY, 19), windowEnd: add(TODAY, 22), lateBy: 0,
  periodOngoing: false, periodDay: null, openPeriodStart: null, avgPeriod: 5, lastLogDate: null, lowRiskStart: null,
  remindersOn: true, reminderHour: 9, reminderKinds: { due: true, late: true, checkin: false, end: true, lowrisk: true, comfort: false },
  ...over,
});
const kindsOn = { due: true, late: true, checkin: true, end: true, lowrisk: true, comfort: false };

function gas(nowMs = at(TODAY, 7)) {
  const g = loadGas();
  g.ctx.setup();
  g.setNow(nowMs);
  const key = g.props.APP_KEY;
  const plan = (p, today = TODAY, mins = 7 * 60) => plain(g.ctx.planReminders_(p, today, mins));
  const kindOn = (p, day, today = TODAY) => plan(p, today).find((e) => e.date === day)?.kind ?? null;
  const sync = (p) => g.call({ key, action: 'calendar.sync', ...p });
  const own = () => g.calendars[0]?.events.filter((e) => e.raw.tags.ketchup === '1') ?? [];
  return { g, key, plan, kindOn, sync, own };
}

describe('planReminders_: which kind fires on which day', () => {
  test('due the day before the predicted start, arrived on the start day', () => {
    const { kindOn } = gas();
    const p = base();
    assert.equal(kindOn(p, add(TODAY, 19)), 'due');
    assert.equal(kindOn(p, add(TODAY, 20)), 'arrived');
    assert.equal(kindOn(p, add(TODAY, 18)), null);
    assert.equal(kindOn(p, add(TODAY, 21)), null);
  });

  test('turning the due kind off also drops the arrival-day nudge', () => {
    const { plan } = gas();
    const p = base({ reminderKinds: { ...kindsOn, due: false, checkin: false } });
    assert.deepEqual(plan(p).filter((e) => e.kind === 'due' || e.kind === 'arrived'), []);
  });

  test('late: every second day after the window, at most 4 times, then stops', () => {
    const { plan } = gas();
    const p = base({ nextStart: add(TODAY, -4), windowStart: add(TODAY, -5), windowEnd: add(TODAY, -2), lateBy: 2 });
    const late = plan(p).filter((e) => e.kind === 'late').map((e) => e.date);
    // lateBy 1,3,5,7 relative to windowEnd = today-2 → today-1, today+1, today+3, today+5
    assert.deepEqual(late, [add(TODAY, -1), add(TODAY, 1), add(TODAY, 3), add(TODAY, 5)].filter((d) => d >= TODAY));
    const far = plan(p, add(TODAY, 6));
    assert.equal(far.filter((e) => e.kind === 'late').length, 0);
  });

  test('late is capped at 4 reminders in total', () => {
    const { plan } = gas();
    const p = base({ nextStart: add(TODAY, -1), windowStart: add(TODAY, -1), windowEnd: add(TODAY, 0), lateBy: 0 });
    assert.equal(plan(p).filter((e) => e.kind === 'late').length, 4);
  });

  test('checkin is off by default and fires on period days 2 and 3 when on', () => {
    const { plan } = gas();
    const open = { periodOngoing: true, periodDay: 1, openPeriodStart: TODAY, nextStart: add(TODAY, 28), windowStart: add(TODAY, 27), windowEnd: add(TODAY, 30) };
    assert.equal(plan(base(open)).filter((e) => e.kind === 'checkin').length, 0);
    const on = plan(base({ ...open, reminderKinds: kindsOn })).filter((e) => e.kind === 'checkin').map((e) => e.date);
    assert.deepEqual(on, [add(TODAY, 1), add(TODAY, 2)]);
  });

  test('end: the day after her average period length, only while the period is open', () => {
    const { kindOn, plan } = gas();
    const open = base({ periodOngoing: true, periodDay: 1, openPeriodStart: TODAY, avgPeriod: 5, nextStart: add(TODAY, 28), windowStart: add(TODAY, 27), windowEnd: add(TODAY, 30) });
    assert.equal(kindOn(open, add(TODAY, 5)), 'end'); // day 6
    assert.equal(kindOn(open, add(TODAY, 4)), null);
    assert.equal(plan(base({ ...open, periodOngoing: false, openPeriodStart: null })).filter((e) => e.kind === 'end').length, 0);
    assert.equal(plan({ ...open, reminderKinds: { ...kindsOn, end: false } }).filter((e) => e.kind === 'end').length, 0);
  });

  test('lowrisk only on lowRiskStart, honouring the toggle and lateness', () => {
    const { kindOn } = gas();
    const d = add(TODAY, 6);
    assert.equal(kindOn(base({ lowRiskStart: d }), d), 'lowrisk');
    assert.equal(kindOn(base({ lowRiskStart: null }), d), null);
    assert.equal(kindOn(base({ lowRiskStart: d, reminderKinds: { ...kindsOn, lowrisk: false } }), d), null);
    const late = base({ lowRiskStart: add(TODAY, 3), nextStart: add(TODAY, -4), windowStart: add(TODAY, -5), windowEnd: add(TODAY, -2) });
    assert.notEqual(kindOn(late, add(TODAY, 3)), 'lowrisk');
  });

  test('at most one reminder per day; arrived beats lowrisk', () => {
    const { plan, kindOn } = gas();
    const day = add(TODAY, 20);
    const p = base({ lowRiskStart: day });
    assert.equal(kindOn(p, day), 'arrived');
    const dates = plan(p).map((e) => e.date);
    assert.equal(new Set(dates).size, dates.length);
  });

  test('already logged today: no arrived/late/checkin nag for today', () => {
    const { plan } = gas();
    const p = base({ nextStart: TODAY, windowStart: add(TODAY, -1), windowEnd: add(TODAY, 2), lastLogDate: TODAY });
    assert.equal(plan(p).find((e) => e.date === TODAY), undefined);
  });

  test('today is flagged passed once the reminder hour has gone by', () => {
    const { g } = gas();
    const p = base({ nextStart: add(TODAY, 1), windowStart: TODAY, windowEnd: add(TODAY, 3) });
    const early = plain(g.ctx.planReminders_(p, TODAY, 8 * 60)).find((e) => e.date === TODAY);
    const late = plain(g.ctx.planReminders_(p, TODAY, 9 * 60 + 1)).find((e) => e.date === TODAY);
    assert.equal(early.passed, false);
    assert.equal(late.passed, true);
  });

  test('reminders off plans nothing; plan stays inside the horizon', () => {
    const { plan } = gas();
    assert.deepEqual(plan(base({ remindersOn: false })), []);
    assert.ok(plan(base()).every((e) => e.date >= TODAY && e.date <= add(TODAY, 21)));
  });
});

describe('REMINDERS pool', () => {
  test('is at the top of Code.gs, with the starter lines, all short', async () => {
    const { g } = gas();
    const R = plain(g.ctx.REMINDERS);
    assert.deepEqual(Object.keys(R).sort(), ['arrived', 'checkin', 'comfort', 'due', 'end', 'late', 'lowrisk', 'textme']);
    assert.deepEqual(Object.fromEntries(Object.entries(R).map(([k, v]) => [k, v.length])), { due: 5, arrived: 4, late: 4, checkin: 3, end: 3, lowrisk: 3, comfort: 6, textme: 3 });
    for (const lines of Object.values(R)) for (const t of lines) assert.ok([...t].length <= 70, `too long: ${t}`);
    const fs = await import('node:fs');
    const src = fs.readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
    assert.ok(src.indexOf('Nirsh: add your own lines here') > 0 && src.indexOf('Nirsh: add your own lines here') < src.indexOf('function setup'));
    assert.ok(src.indexOf('var REMINDERS') < src.indexOf('var VERSION') + 2000);
  });

  test('picks never repeat any of the last 3 used for that kind', () => {
    const { g } = gas();
    const pool = plain(g.ctx.REMINDERS.due);
    const used = [];
    for (let i = 0; i < 60; i++) used.push(g.ctx.pickLine_('due'));
    for (let i = 3; i < used.length; i++) {
      assert.ok(!used.slice(i - 3, i).includes(used[i]), `repeat at ${i}`);
    }
    assert.ok(used.every((t) => pool.includes(t)));
    assert.equal(JSON.parse(g.props.ROT_due).length, 3);
  });

  test('a one-line pool still works', () => {
    const { g } = gas();
    g.ctx.REMINDERS.end = ['only one'];
    assert.equal(g.ctx.pickLine_('end'), 'only one');
    assert.equal(g.ctx.pickLine_('end'), 'only one');
  });
});

describe('calendar.sync: timed events', () => {
  test('creates a 15 minute event at the reminder hour with a popup at 0, tagged, with the link', async () => {
    const { sync, own, g } = gas();
    const r = await sync(base());
    assert.equal(r.ok, true);
    assert.equal(r.created, 2); // due + arrived
    const evs = own();
    const due = evs.find((e) => e.raw.tags.ketchup_kind === 'due').raw;
    assert.equal(due.allDay, false);
    assert.equal(due.start.getTime(), at(add(TODAY, 19), 9));
    assert.equal(due.end.getTime() - due.start.getTime(), 15 * 60000);
    assert.deepEqual(due.reminders, [0]);
    assert.equal(due.tags.ketchup, '1');
    assert.ok(plain(g.ctx.REMINDERS.due).includes(due.title));
    assert.match(due.description, /Open Ketchup: https:\/\/neonsesky\.github\.io\/ketchup\/#\/today/);
  });

  test('is idempotent: same payload again changes nothing, titles stay put', async () => {
    const { sync, own } = gas();
    await sync(base());
    const titles = own().map((e) => e.raw.title);
    assert.deepEqual(plain(await sync(base())), { ok: true, created: 0, removed: 0 });
    assert.deepEqual(own().map((e) => e.raw.title), titles);
  });

  test('changing the hour moves the events; reminderHour falls back to the Settings sheet, then 9', async () => {
    const { sync, own, g, key } = gas();
    await sync(base());
    const r = await sync(base({ reminderHour: 18 }));
    assert.deepEqual([r.created, r.removed], [2, 2]);
    assert.ok(own().every((e) => e.raw.start.getHours() === 18));
    // no hour in the payload: read the Settings sheet key
    g.sheets.Settings.appendRow(['reminderHour', '7', '', '']);
    const p = base(); delete p.reminderHour;
    await sync(p);
    assert.ok(own().every((e) => e.raw.start.getHours() === 7));
    g.sheets.Settings.grid.pop();
    await sync(p);
    assert.ok(own().every((e) => e.raw.start.getHours() === 9));
    assert.ok(key);
  });

  test('skips today when the hour has passed, but never deletes a fired one until tomorrow', async () => {
    const { sync, own, g } = gas(at(TODAY, 7));
    const p = base({ nextStart: add(TODAY, 1), windowStart: TODAY, windowEnd: add(TODAY, 3) });
    await sync(p);
    assert.equal(own().filter((e) => e.raw.tags.ketchup_kind === 'due').length, 1);
    g.setNow(at(TODAY, 15)); // it fired this morning; an app sync at 3pm leaves it alone
    assert.deepEqual(plain(await sync(p)).removed, 0);
    g.setNow(at(add(TODAY, 1), 7)); // next morning: stale, gone (and arrived created for today)
    await sync(p);
    assert.equal(own().some((e) => e.raw.tags.ketchup_kind === 'due'), false);
  });

  test('only tagged events are ever touched; legacy all-day ones are cleaned up', async () => {
    const { sync, own, g } = gas();
    await sync(base());
    const cal = g.calendars[0];
    const foreign = cal.createEvent('Dentist', new Date(at(add(TODAY, 19), 9)), new Date(at(add(TODAY, 19), 10)));
    const legacy = cal.createAllDayEvent('Ketchup is due', new Date(at(add(TODAY, 19))));
    legacy.setTag('ketchup', 'due');
    await sync(base({ remindersOn: false }));
    assert.deepEqual(cal.events.map((e) => e.raw.title), ['Dentist']);
    assert.ok(foreign);
    assert.equal(own().length, 0);
    // legacy alone, reminders on: replaced by timed ones
    const l2 = cal.createAllDayEvent('Ketchup is due', new Date(at(add(TODAY, 19))));
    l2.setTag('ketchup', 'due');
    await sync(base());
    assert.equal(cal.events.some((e) => e.raw.allDay), false);
    assert.ok(cal.events.some((e) => e.raw.title === 'Dentist'));
  });

  test('never two reminders on one day, even if duplicates exist', async () => {
    const { sync, g } = gas();
    await sync(base());
    const cal = g.calendars[0];
    const dup = cal.createEvent('dup', new Date(at(add(TODAY, 19), 9)), new Date(at(add(TODAY, 19), 9, 15)));
    dup.setTag('ketchup', '1').setTag('ketchup_kind', 'due');
    await sync(base());
    const days = cal.events.filter((e) => e.raw.tags.ketchup === '1').map((e) => iso(e.raw.start));
    assert.equal(new Set(days).size, days.length);
  });

  test('lowrisk event keeps the honesty tail', async () => {
    const { sync, own } = gas();
    await sync(base({ lowRiskStart: add(TODAY, 6) }));
    const ev = own().find((e) => e.raw.tags.ketchup_kind === 'lowrisk').raw;
    assert.match(ev.description, /Estimate only — not birth control\./);
  });

  test('consecutive syncs rotate lines instead of repeating', async () => {
    const { sync, own } = gas();
    const seen = [];
    for (let i = 0; i < 4; i++) {
      await sync(base({ nextStart: add(TODAY, 3 + i * 40), windowStart: add(TODAY, 2 + i * 40), windowEnd: add(TODAY, 5 + i * 40) }));
      const due = own().find((e) => e.raw.tags.ketchup_kind === 'due');
      if (due) seen.push(due.raw.title);
    }
    // each sync moved the day so a fresh line was drawn; the last 3 never repeat
    for (let i = 3; i < seen.length; i++) assert.ok(!seen.slice(i - 3, i).includes(seen[i]));
  });
});

describe('daily refresh and the test reminder', () => {
  test('dailyCalendarRefresh schedules from the stored payload without the app', async () => {
    const { sync, own, g } = gas();
    await sync(base({ nextStart: add(TODAY, 25), windowStart: add(TODAY, 24), windowEnd: add(TODAY, 27) }));
    assert.equal(own().length, 0); // beyond the horizon
    assert.ok(JSON.parse(g.props.LAST_PAYLOAD).nextStart);
    g.setNow(at(add(TODAY, 8), 8)); // 8am, 8 days later
    g.ctx.dailyCalendarRefresh();
    const kinds = own().map((e) => e.raw.tags.ketchup_kind).sort();
    assert.ok(kinds.includes('due') && kinds.includes('arrived'), kinds.join());
  });

  test('daily refresh does nothing when reminders were turned off', async () => {
    const { sync, own, g } = gas();
    await sync(base());
    await sync(base({ remindersOn: false }));
    g.ctx.dailyCalendarRefresh();
    assert.equal(own().length, 0);
  });

  test('reminder.test makes one event 2 minutes out with a real line, replacing the previous test', async () => {
    const { g, key, own } = gas(at(TODAY, 20, 0));
    const r = await g.call({ key, action: 'reminder.test' });
    assert.equal(r.ok, true);
    assert.equal(r.created, 1);
    const ev = own()[0].raw;
    assert.equal(ev.start.getTime(), at(TODAY, 20, 2));
    assert.deepEqual(ev.reminders, [0]);
    assert.equal(ev.tags.ketchup_kind, 'test');
    const all = Object.values(plain(g.ctx.REMINDERS)).flat();
    assert.ok(all.includes(ev.title));
    await g.call({ key, action: 'reminder.test' });
    assert.equal(own().length, 1);
    // a normal sync a minute later must not delete the pending test event
    g.setNow(at(TODAY, 20, 1));
    await g.call({ key, action: 'calendar.sync', ...base() });
    assert.equal(own().filter((e) => e.raw.tags.ketchup_kind === 'test').length, 1);
  });

  test('reminder.test needs the key like everything else', async () => {
    const { g } = gas();
    assert.equal((await g.call({ key: 'nope', action: 'reminder.test' })).error, 'unauthorized');
  });
});

describe('comfort notes from Nirsh', () => {
  const cf = (over = {}) => base({ reminderKinds: { due: false, late: false, checkin: false, end: false, lowrisk: false, comfort: true }, ...over });
  const comfort = (plan) => plan.filter((e) => e.kind === 'comfort');
  const ongoing = (daysIn, over = {}) => cf({ periodOngoing: true, openPeriodStart: add(TODAY, -(daysIn - 1)), periodDay: daysIn, lastLogDate: TODAY, nextStart: add(TODAY, 28 - daysIn + 1), windowStart: add(TODAY, 28), windowEnd: add(TODAY, 30), ...over });

  test('is on by default when the app sends no kinds', () => {
    const { plan } = gas();
    const p = ongoing(1);
    delete p.reminderKinds;
    assert.equal(comfort(plan(p)).length, 6); // day 1 and 2 left, 3 slots each → today is not past at 07:00
  });

  test('period days 1 and 2 only, three slots a day at 11:00, 15:00, 20:30', () => {
    const { plan } = gas();
    const c = comfort(plan(ongoing(1)));
    assert.deepEqual([...new Set(c.map((e) => e.date))], [TODAY, add(TODAY, 1)]);
    assert.deepEqual(c.filter((e) => e.date === TODAY).map((e) => [e.hour, e.minute]), [[11, 0], [15, 0], [20, 30]]);
    assert.equal(c.filter((e) => e.date === add(TODAY, 1)).length, 3);
  });

  test('day 3 of a period gets none; day 2 gets one more day', () => {
    const { plan } = gas();
    assert.equal(comfort(plan(ongoing(3))).length, 0);
    assert.deepEqual([...new Set(comfort(plan(ongoing(2))).map((e) => e.date))], [TODAY]);
  });

  test('rotation: 11:00 and 20:30 use comfort, 15:00 uses textme', () => {
    const { plan } = gas();
    const c = comfort(plan(ongoing(1)));
    assert.deepEqual(c.slice(0, 3).map((e) => e.pool), ['comfort', 'textme', 'comfort']);
    for (const d of [TODAY, add(TODAY, 1)]) assert.equal(c.filter((e) => e.date === d && e.pool === 'textme').length, 1);
  });

  test('no comfort on non-period days, off toggle, or reminders off', () => {
    const { plan } = gas();
    assert.equal(comfort(plan(cf({ nextStart: add(TODAY, 25) }))).length, 0);
    assert.equal(comfort(plan(ongoing(1, { reminderKinds: { ...cf().reminderKinds, comfort: false } }))).length, 0);
    assert.equal(comfort(plan(ongoing(1, { remindersOn: false }))).length, 0);
  });

  test('predicted start day counts when she has not logged and it is due', () => {
    const { plan } = gas();
    const p = cf({ nextStart: add(TODAY, 3) });
    assert.deepEqual([...new Set(comfort(plan(p)).map((e) => e.date))], [add(TODAY, 3), add(TODAY, 4)]);
    const logged = cf({ nextStart: add(TODAY, 3), lastLogDate: add(TODAY, 3) });
    assert.equal(comfort(plan(logged)).filter((e) => e.date === add(TODAY, 3)).length, 0);
  });

  test('her own cramp days (painDays) add cycle days, 4 per cycle at most', () => {
    const { plan } = gas();
    const cyc = { periodOngoing: false, cycleStart: add(TODAY, -9), nextStart: add(TODAY, 40), windowStart: add(TODAY, 39), windowEnd: add(TODAY, 42), lastLogDate: TODAY };
    const p = cf({ ...cyc, painDays: [12, 13] });
    assert.deepEqual([...new Set(comfort(plan(p)).map((e) => e.date))], [add(TODAY, 2), add(TODAY, 3)]);
    const many = cf({ ...cyc, painDays: [12, 13, 14, 15, 16] });
    assert.deepEqual([...new Set(comfort(plan(many)).map((e) => e.date))], [add(TODAY, 2), add(TODAY, 3)]); // days 1,2 + two learned = 4
  });

  test('passed slots today are flagged', () => {
    const { plan } = gas();
    const c = comfort(plan(ongoing(1), TODAY, 16 * 60)).filter((e) => e.date === TODAY);
    assert.deepEqual(c.map((e) => e.passed), [true, true, false]);
  });

  test('calendar.sync creates three events a day with right titles, never repeating the last 6 lines', async () => {
    const { sync, own, g } = gas();
    const r = await sync(ongoing(1));
    assert.equal(r.created, 6);
    const evs = own().sort((a, b) => a.raw.start - b.raw.start);
    assert.deepEqual(evs.map((e) => e.raw.start.getHours() * 60 + e.raw.start.getMinutes()), [11 * 60, 15 * 60, 20 * 60 + 30, 11 * 60, 15 * 60, 20 * 60 + 30]);
    const R = plain(g.ctx.REMINDERS);
    evs.forEach((e, i) => assert.ok((i % 3 === 1 ? R.textme : R.comfort).includes(e.raw.title)));
    assert.equal(evs.filter((e) => R.textme.includes(e.raw.title)).length, 2);
    const comf = evs.map((e) => e.raw.title).filter((t) => R.comfort.includes(t));
    for (let i = 1; i < comf.length; i++) assert.notEqual(comf[i], comf[i - 1]);
    assert.equal(new Set(comf).size, comf.length);
    assert.equal((await sync(ongoing(1))).created, 0); // idempotent
  });

  test('description: link always; sms + wa.me only when partnerPhone is set', async () => {
    const a = gas();
    await a.sync(ongoing(1));
    assert.ok(a.own().every((e) => /Open Ketchup: /.test(e.raw.description) && !/sms:/.test(e.raw.description)));
    const b = gas();
    await b.sync(ongoing(1, { partnerPhone: '+971 50 123 4567' }));
    for (const e of b.own()) {
      assert.match(e.raw.description, /Text Nirsh: sms:\+971501234567/);
      assert.match(e.raw.description, /https:\/\/wa\.me\/971501234567/);
      assert.match(e.raw.description, /Open Ketchup: /);
    }
    const c = gas();
    await c.sync(ongoing(1, { partnerPhone: 'x"><script>' }));
    assert.ok(c.own().every((e) => !/sms:|script/.test(e.raw.description)));
  });

  test('partnerPhone falls back to the Settings sheet row', async () => {
    const { g, sync, own } = gas();
    g.ctx.upsertSettings_([{ key: 'partnerPhone', value: '0501234567', updated_at: '2026-12-13T00:00:00Z' }], '2026-12-13T00:00:00Z');
    await sync(ongoing(1));
    assert.match(own()[0].raw.description, /sms:0501234567/);
  });
});

describe('reminder.test kind and reminder.testNow', () => {
  test('reminder.test with kind textme uses a textme line; unknown kind is bad_request', async () => {
    const { g, key, own } = gas(at(TODAY, 20, 0));
    const r = await g.call({ key, action: 'reminder.test', kind: 'textme' });
    assert.equal(r.ok, true);
    assert.ok(plain(g.ctx.REMINDERS.textme).includes(own()[0].raw.title));
    assert.equal(own()[0].raw.start.getTime(), at(TODAY, 20, 2));
    assert.equal((await g.call({ key, action: 'reminder.test', kind: 'nope' })).ok, false);
  });

  test('reminder.testNow starts in 1 minute, needs the key', async () => {
    const { g, key, own } = gas(at(TODAY, 20, 0));
    const r = await g.call({ key, action: 'reminder.testNow' });
    assert.equal(r.ok, true);
    assert.equal(own()[0].raw.start.getTime(), at(TODAY, 20, 1));
    assert.ok(plain(g.ctx.REMINDERS.textme).includes(own()[0].raw.title));
    assert.equal((await g.call({ key: 'bad', action: 'reminder.testNow' })).error, 'unauthorized');
    await g.call({ key, action: 'reminder.testNow', kind: 'comfort' });
    assert.equal(own().length, 1);
  });
});

describe('no chocolate anywhere', () => {
  test('Code.gs, src and docs never mention it', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const root = new URL('../../', import.meta.url).pathname;
    const hits = [];
    const walk = (dir) => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, f.name);
        if (f.isDirectory()) walk(full);
        else if (/\.(ts|tsx|gs|mjs|md|css|html)$/.test(f.name) && !/^(w\d.*|reminders\.test)\.(md|mjs)$/.test(f.name) && /chocolate|🍫/i.test(fs.readFileSync(full, 'utf8'))) hits.push(full);
      }
    };
    ['src', 'apps-script', 'tests'].forEach((d) => walk(path.join(root, d)));
    ['SETUP.md', 'SPEC.md', 'PLAN.md', 'STATUS.md'].forEach((f) => { const full = path.join(root, f); if (fs.existsSync(full) && /chocolate|🍫/i.test(fs.readFileSync(full, 'utf8'))) hits.push(full); });
    assert.deepEqual(hits, []);
  });
});
