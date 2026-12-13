import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createMock } from '../mock-server.mjs';
import { loadGas } from './gas-harness.mjs';

const KEY = 'test-key';
const period = (id, start, end, updated_at, extra = {}) => ({ id, start, end, source: 'tap', note: '', created_at: '2026-01-01T00:00:00.000Z', updated_at, deleted: false, ...extra });
const day = (date, updated_at, extra = {}) => ({ date, flow: 'light', symptoms: ['cramps', 'tired'], mood: 'good', note: 'hi', updated_at, deleted: false, ...extra });

function suite(label, makeBackend) {
  describe(label, () => {
    let be, call;
    before(async () => { be = await makeBackend(); call = (b) => be.call({ key: KEY, ...b }); });
    after(async () => { await be.stop?.(); });

    test('auth fails with wrong or missing key', async () => {
      assert.equal((await be.call({ key: 'nope', action: 'ping' })).error, 'unauthorized');
      assert.equal((await be.call({ action: 'ping' })).error, 'unauthorized');
      assert.equal((await be.call({ key: KEY, action: 'pull', since: null })).ok, true);
    });

    test('bad requests', async () => {
      assert.equal((await be.call('not json')).error, 'bad_request');
      assert.equal((await call({ action: 'wat' })).error, 'bad_request');
      assert.equal((await call({ action: 'push', ops: [{ kind: 'nope' }] })).error, 'bad_request');
      assert.equal((await call({ action: 'push' })).error, 'bad_request');
    });

    test('ping', async () => {
      const r = await call({ action: 'ping' });
      assert.equal(r.ok, true);
      assert.ok(!Number.isNaN(Date.parse(r.server_time)));
      assert.ok(r.version);
    });

    test('push + pull round trip', async () => {
      const r = await call({ action: 'push', ops: [
        { kind: 'period', row: period('p1', '2026-02-01', '2026-02-05', '2026-02-06T10:00:00.000Z', { note: 'first' }) },
        { kind: 'period', row: period('p2', '2026-03-01', null, '2026-03-01T10:00:00.000Z') },
        { kind: 'day', row: day('2026-02-02', '2026-02-02T10:00:00.000Z') },
      ] });
      assert.deepEqual([r.ok, r.applied, r.rejected], [true, 3, 0]);
      const pulled = await call({ action: 'pull', since: null });
      assert.equal(pulled.periods.length, 2);
      const p1 = pulled.periods.find((p) => p.id === 'p1');
      assert.equal(p1.start, '2026-02-01');
      assert.equal(p1.end, '2026-02-05');
      assert.equal(p1.note, 'first');
      assert.equal(p1.deleted, false);
      assert.ok(p1.server_updated_at);
      assert.equal(pulled.periods.find((p) => p.id === 'p2').end, null);
      assert.equal(pulled.days.length, 1);
      assert.deepEqual(pulled.days[0].symptoms, ['cramps', 'tired']);
      assert.equal(pulled.days[0].flow, 'light');
      assert.equal(pulled.days[0].deleted, false);
    });

    test('LWW: older rejected, newer wins, equal incoming wins', async () => {
      const r1 = await call({ action: 'push', ops: [{ kind: 'period', row: period('p1', '2026-02-01', '2026-02-04', '2026-02-05T00:00:00.000Z', { note: 'old' }) }] });
      assert.deepEqual([r1.applied, r1.rejected], [0, 1]);
      let p = (await call({ action: 'pull', since: null })).periods.find((x) => x.id === 'p1');
      assert.equal(p.note, 'first');
      const r2 = await call({ action: 'push', ops: [{ kind: 'period', row: period('p1', '2026-02-01', '2026-02-06', '2026-02-09T00:00:00.000Z', { note: 'new' }) }] });
      assert.deepEqual([r2.applied, r2.rejected], [1, 0]);
      p = (await call({ action: 'pull', since: null })).periods.find((x) => x.id === 'p1');
      assert.equal(p.note, 'new');
      assert.equal(p.end, '2026-02-06');
      const r3 = await call({ action: 'push', ops: [{ kind: 'period', row: period('p1', '2026-02-01', '2026-02-06', '2026-02-09T00:00:00.000Z', { note: 'tie' }) }] });
      assert.equal(r3.applied, 1);
      p = (await call({ action: 'pull', since: null })).periods.find((x) => x.id === 'p1');
      assert.equal(p.note, 'tie');
      // days upsert by date with LWW
      const d1 = await call({ action: 'push', ops: [{ kind: 'day', row: day('2026-02-02', '2026-02-01T00:00:00.000Z', { mood: 'low' }) }] });
      assert.equal(d1.rejected, 1);
      const d2 = await call({ action: 'push', ops: [{ kind: 'day', row: day('2026-02-02', '2026-02-10T00:00:00.000Z', { mood: 'great', flow: null, symptoms: [] }) }] });
      assert.equal(d2.applied, 1);
      const days = (await call({ action: 'pull', since: null })).days;
      assert.equal(days.length, 1);
      assert.equal(days[0].mood, 'great');
      assert.equal(days[0].flow, null);
      assert.deepEqual(days[0].symptoms, []);
    });

    test('since filtering uses server_updated_at', async () => {
      const first = await call({ action: 'pull', since: null });
      const t = first.server_time;
      await new Promise((r) => setTimeout(r, 5));
      let again = await call({ action: 'pull', since: t });
      assert.equal(again.periods.length + again.days.length, 0);
      await call({ action: 'push', ops: [{ kind: 'period', row: period('p3', '2026-04-01', null, '2020-01-01T00:00:00.000Z') }] }); // old client clock
      again = await call({ action: 'pull', since: t });
      assert.deepEqual(again.periods.map((p) => p.id), ['p3']);
      assert.equal(again.days.length, 0);
    });

    test('soft delete round trips', async () => {
      await call({ action: 'push', ops: [{ kind: 'period', row: period('p3', '2026-04-01', null, '2026-04-02T00:00:00.000Z', { deleted: true }) }] });
      const p = (await call({ action: 'pull', since: null })).periods.find((x) => x.id === 'p3');
      assert.equal(p.deleted, true);
    });

    test('settings', async () => {
      const r = await call({ action: 'push', ops: [{ kind: 'setting', key: 'typicalCycleLength', value: 29 }, { kind: 'setting', key: 'theme', value: 'dark' }] });
      assert.equal(r.applied, 2);
      let pulled = await call({ action: 'pull', since: null });
      assert.deepEqual(pulled.settings, { typicalCycleLength: '29', theme: 'dark' });
      await call({ action: 'push', ops: [{ kind: 'setting', key: 'theme', value: 'light' }] });
      pulled = await call({ action: 'pull', since: null });
      assert.equal(pulled.settings.theme, 'light');
      const t = pulled.server_time;
      await new Promise((r) => setTimeout(r, 5));
      assert.deepEqual((await call({ action: 'pull', since: t })).settings, {});
    });

    test('calendar.sync creates, is idempotent, updates, and removes', async () => {
      const base = { action: 'calendar.sync', nextStart: '2026-12-20', windowStart: '2026-12-19', windowEnd: '2026-12-22', lateBy: 0, remindersOn: true };
      assert.deepEqual(await call(base), { ok: true, created: 1, removed: 0 });
      assert.deepEqual(await call(base), { ok: true, created: 1 - 1, removed: 0 });
      const moved = await call({ ...base, windowStart: '2026-12-20', windowEnd: '2026-12-23' });
      assert.deepEqual([moved.created, moved.removed], [1, 1]);
      const late = await call({ ...base, windowStart: '2026-12-20', windowEnd: '2026-12-23', lateBy: 2 });
      assert.deepEqual([late.created, late.removed], [1, 0]);
      const off = await call({ ...base, remindersOn: false });
      assert.deepEqual([off.created, off.removed], [0, 2]);
      assert.deepEqual(await call({ ...base, remindersOn: false }), { ok: true, created: 0, removed: 0 });
      await be.afterCalendar?.(call);
    });
  });
}

// ── mock over real HTTP ──
suite('mock server (HTTP)', async () => {
  const { server, state } = createMock({ key: KEY });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  return {
    call: async (body) => {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
      assert.equal(res.headers.get('access-control-allow-origin'), '*');
      return res.json();
    },
    stop: () => new Promise((r) => server.close(r)),
    afterCalendar: async (call) => {
      const st = await call({ action: 'debug.state' });
      assert.equal(st.calendar.calls.length, 6);
      assert.equal(st.calendar.current.events.length, 0);
      assert.equal(state.log.some((l) => l.action === 'calendar.sync'), true);
    },
  };
});

describe('mock server extras', () => {
  test('GET health, OPTIONS CORS', async () => {
    const { server } = createMock({ key: KEY });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}/`;
    const g = await (await fetch(base)).json();
    assert.deepEqual([g.ok, g.app], [true, 'ketchup']);
    const o = await fetch(base, { method: 'OPTIONS' });
    assert.equal(o.status, 204);
    assert.equal(o.headers.get('access-control-allow-origin'), '*');
    await new Promise((r) => server.close(r));
  });
});

// ── real Code.gs in a vm ──
suite('Code.gs (vm harness)', async () => {
  const g = loadGas();
  assert.equal(g.call({ key: 'x', action: 'ping' }) instanceof Promise, true);
  assert.equal((await g.call({ key: 'x', action: 'ping' })).error, 'unauthorized'); // before setup: no key set
  g.ctx.setup();
  assert.match(g.props.APP_KEY, /^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/);
  assert.ok(g.out.log.some((l) => l.includes(g.props.APP_KEY)));
  g.props.APP_KEY = KEY; // tests use a fixed key
  return {
    call: g.call,
    afterCalendar: async () => {
      const cal = g.calendars[0];
      assert.equal(cal.name, 'Ketchup');
      assert.equal(g.calendars.length, 1);
      assert.equal(cal.events.length, 0);
    },
    g,
  };
});

describe('Code.gs specifics', () => {
  test('setup creates tabs/headers, text format, keeps existing key, health, log has counts only', async () => {
    const g = loadGas();
    g.ctx.setup();
    assert.deepEqual(Object.keys(g.sheets).sort(), ['Days', 'Log', 'Periods', 'Settings']);
    assert.deepEqual(g.sheets.Periods.grid[0].slice(0, 3), ['id', 'start', 'end']);
    assert.ok([...g.sheets.Days.formats].some((f) => f.startsWith('@')));
    const key = g.props.APP_KEY;
    g.ctx.setup();
    assert.equal(g.props.APP_KEY, key);
    assert.deepEqual([g.doGet().ok, g.doGet().app], [true, 'ketchup']);
    await g.call({ key, action: 'push', ops: [{ kind: 'day', row: day('2026-02-02', '2026-02-02T10:00:00.000Z', { note: 'secret note' }) }] });
    const logText = JSON.stringify(g.sheets.Log.grid);
    assert.ok(logText.includes('push'));
    assert.ok(!logText.includes('secret note') && !logText.includes('cramps'));
    // sheet stores text, not Date objects
    assert.equal(typeof g.sheets.Days.grid[1][0], 'string');
  });

  test('calendar: tagged events, 9am-day-before reminder, late event, daily refresh, trigger', async () => {
    const g = loadGas();
    g.ctx.setup();
    const key = g.props.APP_KEY;
    const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); const p = (v) => String(v).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`; };
    const r = await g.call({ key, action: 'calendar.sync', nextStart: d(5), windowStart: d(4), windowEnd: d(7), lateBy: 0, remindersOn: true });
    assert.equal(r.created, 1);
    const cal = g.calendars[0];
    const ev = cal.events[0].raw;
    assert.equal(ev.title, 'Ketchup is due');
    assert.equal(ev.tags.ketchup, 'due');
    assert.deepEqual(ev.reminders, [900]);
    assert.equal((ev.end - ev.start) / 86400000, 4); // inclusive of windowEnd (exclusive end)
    // a foreign (untagged) event must survive
    const foreign = cal.createAllDayEvent('Dentist', new Date());
    await g.call({ key, action: 'calendar.sync', windowStart: d(4), windowEnd: d(7), lateBy: 0, remindersOn: false });
    assert.deepEqual(cal.events.map((e) => e.raw.title), ['Dentist']);
    // daily refresh: store prediction, window now passed → late event appears
    await g.call({ key, action: 'calendar.sync', windowStart: d(-3), windowEnd: d(-1), lateBy: 1, remindersOn: true });
    assert.deepEqual(cal.events.map((e) => e.raw.title).sort(), ['Dentist', 'Ketchup is due', 'Ketchup is running late']);
    g.ctx.dailyCalendarRefresh();
    assert.deepEqual(cal.events.map((e) => e.raw.title).sort(), ['Dentist', 'Ketchup is due', 'Ketchup is running late']);
    assert.ok(foreign);
    g.ctx.installDailyTrigger();
    g.ctx.installDailyTrigger();
    assert.equal(g.triggers.length, 1);
    assert.equal(g.triggers[0].hour, 8);
    const logText = JSON.stringify(g.sheets.Log.grid);
    assert.ok(logText.includes('calendar.sync') && logText.includes('daily'));
  });
});
