// Security behaviour, run against the mock AND the real Code.gs (vm): lockout, key strength, body limits, no echo.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createMock } from '../mock-server.mjs';
import { loadGas } from './gas-harness.mjs';

const KEY = 'ketchup-test-key-0123456789abcdef';
const HOUR = 3600000;
const T0 = Date.UTC(2026, 11, 13, 8, 0, 0);

function mockBackend(key = KEY) {
  let t = T0;
  const m = createMock({ key, clock: () => t });
  return { call: async (b) => m.handleRaw(typeof b === 'string' ? b : JSON.stringify(b)), setNow: (ms) => { t = ms; }, now: () => t, logRows: () => m.state.log.map((l) => [l.action, l.detail]) };
}
function gasBackend({ key = KEY, patch } = {}) {
  const g = loadGas({ patch });
  g.ctx.setup();
  if (key === null) delete g.props.APP_KEY; else g.props.APP_KEY = key;
  g.setNow(T0);
  let t = T0;
  return { g, call: g.call, setNow: (ms) => { t = ms; g.setNow(ms); }, now: () => t, logRows: () => g.sheets.Log.grid.map((r) => [r[1], r[2]]) };
}

for (const [label, make] of [['mock', mockBackend], ['Code.gs', gasBackend]]) {
  describe(`${label}: lockout`, () => {
    const wrong = (be, n = 1) => Promise.all(Array.from({ length: n }, () => be.call({ key: 'attacker-guess-xyz', action: 'ping' })));

    test('10 wrong keys within an hour lock everything, even the right key, until the hour passes', async () => {
      const be = make();
      for (let i = 0; i < 10; i++) assert.equal((await be.call({ key: 'attacker-guess-xyz', action: 'ping' })).error, 'unauthorized', `try ${i + 1}`);
      const locked = await be.call({ key: KEY, action: 'ping' });
      assert.deepEqual([locked.ok, locked.error], [false, 'locked']);
      assert.equal((await be.call('not json')).error, 'locked');
      assert.equal((await be.call({ key: KEY, action: 'push', ops: [] })).error, 'locked');
      be.setNow(be.now() + 59 * 60000);
      assert.equal((await be.call({ key: KEY, action: 'ping' })).error, 'locked', 'correct key must not reset the lock');
      be.setNow(be.now() + 2 * 60000);
      assert.equal((await be.call({ key: KEY, action: 'ping' })).ok, true);
      // counter starts fresh after the lock
      await wrong(be, 9);
      assert.equal((await be.call({ key: KEY, action: 'ping' })).ok, true);
    });

    test('failures older than an hour do not add up', async () => {
      const be = make();
      for (let i = 0; i < 9; i++) await be.call({ key: 'nope-nope', action: 'ping' });
      be.setNow(be.now() + HOUR + 1000);
      assert.equal((await be.call({ key: 'nope-nope', action: 'ping' })).error, 'unauthorized');
      assert.equal((await be.call({ key: KEY, action: 'ping' })).ok, true);
    });

    test('a correct key between failures resets the count', async () => {
      const be = make();
      for (let i = 0; i < 9; i++) await be.call({ key: 'nope-nope', action: 'ping' });
      assert.equal((await be.call({ key: KEY, action: 'ping' })).ok, true);
      for (let i = 0; i < 9; i++) assert.equal((await be.call({ key: 'nope-nope', action: 'ping' })).error, 'unauthorized');
    });

    test('log has auth_fail and locked rows, counts only, never the attempted key', async () => {
      const be = make();
      for (let i = 0; i < 11; i++) await be.call({ key: 'attacker-guess-xyz', action: 'ping' });
      const rows = be.logRows();
      assert.ok(rows.some(([a, d]) => a === 'auth_fail' && /count=1\b/.test(d)));
      assert.ok(rows.some(([a]) => a === 'locked'));
      assert.ok(!JSON.stringify(rows).includes('attacker-guess-xyz'));
    });
  });

  describe(`${label}: hardening`, () => {
    test('auth.check is ok with the key, unauthorized without', async () => {
      const be = make();
      assert.deepEqual(await be.call({ key: KEY, action: 'auth.check' }), { ok: true });
      assert.equal((await be.call({ key: 'wrong-wrong', action: 'auth.check' })).error, 'unauthorized');
    });

    test('oversize body and unknown actions are bad_request, nothing echoed', async () => {
      const be = make();
      const big = await be.call(JSON.stringify({ key: KEY, action: 'push', ops: [], pad: 'x'.repeat(1048576) }));
      assert.deepEqual([big.ok, big.error], [false, 'bad_request']);
      const marker = 'zz-marker-' + 'q'.repeat(8);
      const unk = await be.call({ key: KEY, action: marker });
      assert.equal(unk.error, 'bad_request');
      const wrongKey = await be.call({ key: marker + '-k', action: marker });
      const bad = await be.call(`{"key":"${marker}-b", nope`);
      for (const r of [big, unk, wrongKey, bad]) assert.ok(!JSON.stringify(r).includes(marker), 'must not echo input');
    });
  });
}

describe('mock: server config', () => {
  test('refuses to serve with a short key', async () => {
    const be = mockBackend('short-key');
    const r = await be.call({ key: 'short-key', action: 'ping' });
    assert.deepEqual([r.ok, r.error, r.message], [false, 'server', 'Run setup() — passphrase not set or too short']);
  });
});

describe('Code.gs: key handling', () => {
  test('missing or short APP_KEY → server error, even for the matching short key', async () => {
    for (const key of [null, 'a'.repeat(23)]) {
      const be = gasBackend({ key });
      const r = await be.call({ key: key ?? '', action: 'ping' });
      assert.deepEqual([r.ok, r.error, r.message], [false, 'server', 'Run setup() — passphrase not set or too short']);
    }
    assert.equal((await gasBackend({ key: 'a'.repeat(24) }).call({ key: 'a'.repeat(24), action: 'ping' })).ok, true);
  });

  test('setup makes a ≥32 char key, replaces a too-short one, keeps a good one', () => {
    const g = loadGas();
    g.ctx.setup();
    const k1 = g.props.APP_KEY;
    assert.ok(k1.length >= 32, k1.length);
    g.ctx.setup();
    assert.equal(g.props.APP_KEY, k1);
    g.props.APP_KEY = 'short';
    g.ctx.setup();
    assert.ok(g.props.APP_KEY.length >= 32 && g.props.APP_KEY !== 'short');
    const other = loadGas(); other.ctx.setup();
    assert.notEqual(other.props.APP_KEY, k1);
  });

  test('PRESET_KEY is used by setup when filled in and long enough', () => {
    const preset = 'my-own-long-passphrase-for-ketchup-1';
    const g = loadGas({ patch: (c) => c.replace("var PRESET_KEY = '';", `var PRESET_KEY = '${preset}';`) });
    g.ctx.setup();
    assert.equal(g.props.APP_KEY, preset);
    const bad = loadGas({ patch: (c) => c.replace("var PRESET_KEY = '';", "var PRESET_KEY = 'tooshort';") });
    bad.ctx.setup();
    assert.ok(bad.props.APP_KEY.length >= 32 && bad.props.APP_KEY !== 'tooshort');
  });

  test('doGet reveals nothing', () => {
    const g = loadGas();
    assert.deepEqual(g.doGet(), { ok: true });
  });
});
