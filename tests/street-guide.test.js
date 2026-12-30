// Unit tests for the Route Preview maths (js/street-guide.js). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const ctx = { console, setTimeout, clearTimeout, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, tr: s => s, trf: s => s,
  document: { documentElement: { lang: 'en' }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} } };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['utils', 'street-guide']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
const call = (expr, args = {}) => { Object.assign(ctx, args); return vm.runInContext(expr, ctx); };
const M = 1 / 111194.93;                                          // one metre in degrees, at the equator
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} should be within ${tol} of ${b}`);
// n points, 20 m apart: north for the first half, then east
const corner = (n, ele = () => null) => Array.from({ length: n }, (_, i) => { const d = i * 20, h = (n - 1) * 10; return [Math.min(d, h) * M, Math.max(0, d - h) * M, ele(d)]; });

test('distance, heading and a right turn', () => {
  const R = ctx.sgPrepare(corner(101));
  near(R.T, 2000, 1);
  near(call('sgHeading(R, 200)', { R }), 0, 1); near(call('sgHeading(R, 1500)', { R }), 90, 1); near(call('sgHeading(R, R.T)', { R }), 90, 1);
  assert.equal(R.turns.length, 1); near(R.turns[0].d, 1000, 15); near(R.turns[0].v, 90, 5);
  assert.equal(call('sgNextTurn(R, 1100)', { R }), null);
  assert.equal(R.E, null);
});

test('GPS wobble at a stop is not a turn', () => {
  const p = Array.from({ length: 60 }, (_, i) => [i * 20 * M, 0]);
  for (let k = 0; k < 40; k++) p.splice(30, 0, [30 * 20 * M + Math.sin(k) * 3 * M, Math.cos(k * 2) * 3 * M]);
  assert.equal(ctx.sgPrepare(p).turns.length, 0);
});

test('climb then descent: totals, gradient and where they start', () => {
  const R = ctx.sgPrepare(corner(201, d => d < 1000 ? 100 : d < 3000 ? 100 + (d - 1000) * 0.05 : 200 - (d - 3000) * 0.05));
  near(R.U.at(-1), 100, 6); near(R.D.at(-1), 50, 6);   // smoothing and the 3 m noise threshold trim the peak
  assert.equal(R.climbs.length, 1); near(R.climbs[0].a, 1000, 60); near(R.climbs[0].g, 100, 4);
  assert.equal(R.drops.length, 1); near(R.drops[0].a, 3000, 60);
  near(call('sgGrade(R, 2000)', { R }), 5, 0.2);
});

test('sampled elevation is spread along the route', () => {
  const R = ctx.sgPrepare([[0, 0], [0, 1000 * M]]), R2 = ctx.sgPrepare(ctx.sgSpread(R, [0, 500, R.T], [0, 50, 0]));
  assert.equal(R2.P.length, 3); near(call('sgEle(R, 500)', { R: R2 }), 50, 1);
});

test('too few usable points gives null', () => {
  assert.equal(ctx.sgPrepare([[1, 1], [NaN, 2], [1, 1]]), null);
});

test('FIT records: position, elevation, and blanks skipped', () => {
  const deg = d => Math.round(d * 2 ** 31 / 180), rec = [[-8.5, 115.2, 120], [-8.6, 115.3, 130], [null, null, 0]];
  const data = Buffer.alloc(6 + 9 + rec.length * 11); let o = 0;
  data.writeUInt8(0x40, o); data.writeUInt16LE(20, o + 3); data.writeUInt8(3, o + 5); o += 6;
  for (const f of [[0, 4, 0x85], [1, 4, 0x85], [2, 2, 0x84]]) for (const b of f) data.writeUInt8(b, o++);
  for (const [a, b, e] of rec) { data.writeUInt8(0, o); data.writeInt32LE(a === null ? 0x7FFFFFFF : deg(a), o + 1); data.writeInt32LE(b === null ? 0x7FFFFFFF : deg(b), o + 5); data.writeUInt16LE((e + 500) * 5, o + 9); o += 11; }
  const head = Buffer.alloc(12); head.writeUInt8(12, 0); head.writeUInt32LE(data.length, 4); head.write('.FIT', 8);
  const buf = new Uint8Array(Buffer.concat([head, data, Buffer.alloc(2)])).buffer;
  const p = ctx.sgParseFit(buf);
  assert.equal(p.length, 2); near(p[0][0], -8.5, 1e-6); near(p[1][1], 115.3, 1e-6); assert.equal(p[1][2], 130);
  assert.throws(() => ctx.sgParseFit(new ArrayBuffer(40)), /FIT/);
});

test('Google addresses: heading in range for each format', () => {
  assert.match(call('sgEmbedUrl([-8.5, 115.2], 359.7)'), /!1d-8\.500000!2d115\.200000!3f0!/);
  assert.match(call('sgMapsUrl([-8.5, 115.2], 270)'), /heading=-90&/);
});

test('sgNearest stays on the pass you are on, and says when you left the route', () => {
  const out = Array.from({ length: 101 }, (_, i) => [i * 20 * M, 0]), R = ctx.sgPrepare([...out, ...out.slice(0, -1).reverse()]);   // out and back
  near(ctx.sgNearest(R, [500 * M, 5 * M], 480), 500, 2);
  near(ctx.sgNearest(R, [500 * M, 5 * M], 3480), 3500, 2);
  near(ctx.sgNearest(R, [1500 * M, 0], 100), 1500, 2);            // far jump: found anywhere on the route
  assert.equal(ctx.sgNearest(R, [500 * M, 100 * M], 500), null);
});

test('sgStretches splits new from known road and ignores short new bits', () => {
  const R = ctx.sgPrepare(Array.from({ length: 101 }, (_, i) => [i * 20 * M, 0])), d = p => p[0] / M;
  const S = ctx.sgStretches(R, p => (d(p) > 390 && d(p) < 490) || d(p) > 990 ? 0 : 1);
  assert.equal(S.length, 2); assert.equal(S[0].nw, false); near(S[0].b, 1000, 1); assert.equal(S[1].nw, true); near(S[1].b, 2000, 1);
});
