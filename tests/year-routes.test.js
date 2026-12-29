// Unit tests for the Year in Routes geometry (js/year-routes.js), mainly that
// home and route ends can never be drawn. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const store = {};
const ctx = { console, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
  document: { documentElement: { lang: 'en' }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} } };
vm.createContext(ctx);
for (const f of ['utils', 'year-routes']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('yrResample spaces points evenly and keeps both ends', () => {
  const p = ctx.yrResample([[0, 0], [250, 0], [1000, 0]]);
  assert.equal(p[0][0], 0); assert.equal(p.at(-1)[0], 1000);
  for (let i = 1; i < p.length - 1; i++) assert.ok(Math.abs(D(p[i], p[i - 1]) - 100) < 1e-6);
});

test('yrTrim hides both ends and home, including a mid-route pass', () => {
  const home = [5000, 0], p = ctx.yrResample([[0, 0], [10000, 0]]), segs = ctx.yrTrim(p, [home]);
  assert.equal(segs.length, 2);                       // split where it passes home
  for (const q of segs.flat()) { assert.ok(D(q, [0, 0]) > 500); assert.ok(D(q, [10000, 0]) > 500); assert.ok(D(q, home) > 800); }
});

test('yrTrim drops a route that never leaves the hidden area', () => {
  assert.equal(ctx.yrTrim(ctx.yrResample([[0, 0], [400, 0], [0, 0]])).length, 0);
});

test('yrHome picks the most common start', () => {
  const h = ctx.yrHome([[9000, 0], [0, 0], [50, 0], [0, 80], [-7000, 0]]);
  assert.ok(D(h, [0, 0]) < 100);
});

test('both frames ignore a far-away trip; wide includes the longest day out', () => {
  const local = Array.from({ length: 400 }, (_, i) => [Math.cos(i) * 10000, Math.sin(i) * 10000]), day = [[49900, 0], [50000, 0]], trip = [[900000, 0], [901000, 0]];
  assert.ok(ctx.yrFrame([[local], [day], [trip]], false).r < 15000);
  const w = ctx.yrFrame([[local], [day], [trip]], true);
  assert.ok(D(w.c, [50000, 0]) <= w.r && w.r < 60000);
});

test('home stays hidden when the period only covers rides started elsewhere', () => {
  const km = 1 / 111.32, act = (day, pts) => ({ start_date_local: day + 'T06:00:00Z', type: 'Ride', distance: 1e4, moving_time: 1, total_elevation_gain: 0, map: { summary_polyline: pts } });
  ctx.decodePolyline = p => p;                          // points stand in for the encoded line
  const home = [0, 0], away = [[0, 10 * km], [0, 0], [0, -10 * km]];
  ctx.acts = [1, 2, 3].map(i => act('2026-01-0' + i, [home, [5 * km, 0]])).concat(act('2026-05-01', away));
  const d = ctx.yrData({ from: '2026-05-01', to: '2026-05-31', hide: true, sport: 'all', area: 'main' });
  assert.equal(d.items.length, 1);
  const c = [-10000, 0];                                 // home, in metres from the ride's start
  for (const q of d.items[0].segs.flat()) assert.ok(D(q, c) > 800 - 250 - 20, 'point ' + q + ' is near home');
  assert.equal(d.items[0].segs.length, 2);
});
