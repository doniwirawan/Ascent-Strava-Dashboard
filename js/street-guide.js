/* ── ROUTES PAGE: STREET VIEW PREVIEW ────────────────────────────────────────────────────────────
   Ride a route in Google Street View before (or after) riding it: step forward
   and back, and the view follows the road. Works on any activity with GPS, a
   saved Chase route, a suggested loop, or a GPX / FIT file. Shows the next turn,
   gradient, climbing left and the climbs and descents to jump to.

   Route maths (parsing, turns, climbs, climbing totals) ported from GPX Street
   Guide (github.com/AzZL-uX/gpx-street-guide, MIT, Copyright (c) 2026 AzZL-uX).
   Full notice: licenses/gpx-street-guide.txt.

   With a Google Maps key (GOOGLE_MAPS_KEY at build time) the owner gets Google's
   JavaScript Street View, which reports where its own arrows lead, so the map,
   profile and numbers follow them. Everyone else, or a key that fails, gets the
   key-free embed, which can't report that.

   Privacy: a file is read here and never uploaded. The spot being viewed goes to
   Google; a route with no elevation of its own sends up to 300 points along it to
   Open-Meteo. Street View uses Google's key-free embed, whose address format is
   undocumented, so "Open in Google Maps" uses the documented one as a fallback. */
const SG_STEPS = [10, 25, 50, 100, 250, 500, 1000, 5000];
const SG_RAD = Math.PI / 180;
let _sg = { R: null, at: 0, name: '', src: '', spd: 0, step: 50, approx: false, msg: '', err: false };
const SG_NEW = '#fc4c02', SG_KNOWN = '#38bdf8';
let _sgMap = null, _sgLines = null, _sgSeq = 0, _sgTimer = 0;
try { const s = +localStorage.getItem('sg_step'); if (SG_STEPS.includes(s)) _sg.step = s; } catch {}

/* ── route maths (pure) ── */
const sgDist = (a, b) => Math.hypot((b[1] - a[1]) * SG_RAD * Math.cos((a[0] + b[0]) / 2 * SG_RAD), (b[0] - a[0]) * SG_RAD) * 6371000;
const sgClamp = (R, d) => Math.max(0, Math.min(d, R.T));
// value of f(point index) at distance d, between the two nearest points
function sgLerp(R, d, f) {
  d = sgClamp(R, d);
  let a = 0, b = R.C.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (R.C[m] <= d) a = m; else b = m; }
  const t = R.C[b] > R.C[a] ? (d - R.C[a]) / (R.C[b] - R.C[a]) : 0;
  return f(a) + t * (f(b) - f(a));
}
const sgPos = (R, d) => [sgLerp(R, d, i => R.P[i][0]), sgLerp(R, d, i => R.P[i][1])];
const sgEle = (R, d) => sgLerp(R, d, i => R.E[i]);
function sgBearing(R, a, b) {
  const u = sgPos(R, a), v = sgPos(R, b);
  return (Math.atan2((v[1] - u[1]) * Math.cos(u[0] * SG_RAD), v[0] - u[0]) / SG_RAD + 360) % 360;
}
const sgHeading = (R, d) => sgBearing(R, Math.max(0, Math.min(d, R.T - 20)), Math.min(R.T, d + 20));
// gradient in % over ~100 m around d
function sgGrade(R, d) { const a = sgClamp(R, d - 50), b = sgClamp(R, d + 50); return R.E && b > a ? (sgEle(R, b) - sgEle(R, a)) / (b - a) * 100 : null; }

// drop points closer than 8 m to the last kept one: GPS wobble at a stop looks like turns
function sgThin(pts) {
  const out = [];
  pts.forEach((p, i) => {
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) return;
    if (!out.length || sgDist(out[out.length - 1], p) >= 8 || (i === pts.length - 1 && sgDist(out[out.length - 1], p) > 0)) out.push([p[0], p[1], Number.isFinite(p[2]) ? p[2] : null]);
  });
  return out;
}

// [[lat, lng, elevation|null], …] → distances, smoothed elevation, climbing so far, turns, climbs, descents
function sgPrepare(pts) {
  const P = sgThin(pts), n = P.length;
  if (n < 2) return null;
  const C = [0]; for (let i = 1; i < n; i++) C[i] = C[i - 1] + sgDist(P[i - 1], P[i]);
  const R = { P, C, T: C[n - 1], E: null, U: null, D: null, turns: [], climbs: [], drops: [] };
  const h = P.map(p => p[2]);
  if (h.filter(v => v !== null).length >= n / 2) {
    let l = h.find(v => v !== null);
    for (let i = 0; i < n; i++) if (h[i] === null) h[i] = l; else l = h[i];
    const s = [0]; for (const v of h) s.push(s[s.length - 1] + v);
    let a = 0, b = 0;                                             // mean over 40 m either side
    R.E = h.map((_, i) => { while (C[i] - C[a] > 40) a++; while (b < n - 1 && C[b + 1] - C[i] <= 40) b++; return (s[b + 1] - s[a]) / (b - a + 1); });
    R.U = [0]; R.D = [0]; let ref = R.E[0];                       // changes under 3 m are noise
    for (let i = 1; i < n; i++) {
      const g = R.E[i] - ref, ok = Math.abs(g) >= 3 || i === n - 1;
      R.U[i] = R.U[i - 1] + (ok && g > 0 ? g : 0); R.D[i] = R.D[i - 1] + (ok && g < 0 ? -g : 0);
      if (ok) ref = R.E[i];
    }
    R.climbs = sgRuns(R, 1); R.drops = sgRuns(R, -1);
  }
  let best = null;                                                // a turn = 50° or more within 60 m
  for (let d = 30; d < R.T - 30; d += 10) {
    const v = (sgBearing(R, d + 5, d + 30) - sgBearing(R, d - 30, d - 5) + 540) % 360 - 180;
    if (Math.abs(v) >= 50) { if (!best || Math.abs(v) > Math.abs(best.v)) best = { d, v }; }
    else if (best) { R.turns.push(best); best = null; }
  }
  if (best) R.turns.push(best);
  return R;
}
// climbs (s = 1) or descents (s = -1): at least 20 m at 2.5% or more, dips under 15 m allowed
function sgRuns(R, s) {
  const out = [], h = d => s * sgEle(R, d);
  let lo = 0, hi = 0, el = h(0), eh = el;
  const end = () => { const g = eh - el, l = hi - lo; if (l > 0 && g >= 20 && g / l >= 0.025) out.push({ a: lo, l, g }); };
  for (let d = 0; d <= R.T; d += 50) {
    const e = h(d);
    if (e > eh) { hi = d; eh = e; } else if (e < eh - 15) { end(); lo = hi = d; el = eh = e; }
    if (e <= el) { lo = hi = d; el = eh = e; }
  }
  end();
  return out;
}
// where on the route a spot is: near `at` first, so a loop or an out-and-back doesn't jump
// to its other pass, else anywhere. null = more than 60 m off it
function sgNearest(R, q, at) {
  const kx = Math.cos(q[0] * SG_RAD), find = (from, to) => {
    let best = { d: 0, off: Infinity };
    for (let i = 1; i < R.P.length; i++) {
      if (R.C[i] < from || R.C[i - 1] > to) continue;
      const a = R.P[i - 1], b = R.P[i], bx = (b[1] - a[1]) * kx, by = b[0] - a[0], L = bx * bx + by * by;
      const t = L ? Math.max(0, Math.min(1, ((q[1] - a[1]) * kx * bx + (q[0] - a[0]) * by) / L)) : 0;
      const off = sgDist([a[0] + t * by, a[1] + t * (b[1] - a[1])], q);
      if (off < best.off) best = { d: R.C[i - 1] + t * (R.C[i] - R.C[i - 1]), off };
    }
    return best;
  };
  let b = find(at - 300, at + 300);
  if (b.off > 30) { const all = find(0, R.T); if (all.off < b.off) b = all; }
  return b.off <= 60 ? b.d : null;
}
// the route in stretches of never-ridden (nw) and known road: share(p, q) = part of p→q ridden
// before. New bits under 150 m between known ones are a simplified track cutting a bend.
function sgStretches(R, share) {
  const out = [], add = (a, b, nw) => { const l = out[out.length - 1]; if (l && l.nw === nw) l.b = b; else out.push({ a, b, nw }); };
  for (let i = 1; i < R.P.length; i++) add(R.C[i - 1], R.C[i], share(R.P[i - 1], R.P[i]) < 0.5);
  const fixed = out.map((s, i) => ({ ...s, nw: s.nw && !(i && i < out.length - 1 && s.b - s.a < 150) }));
  out.length = 0; fixed.forEach(s => add(s.a, s.b, s.nw));
  return out;
}
const sgNextTurn = (R, at) => R.turns.find(t => t.d > at + 15) || null;

/* ── files ── */
function sgParseGpx(text) {
  const x = new DOMParser().parseFromString(text, 'application/xml');
  if (x.getElementsByTagName('parsererror').length) throw new Error(tr('This isn’t a valid GPX file.'));
  for (const tag of ['trkpt', 'rtept']) {
    const pts = [...x.getElementsByTagNameNS('*', tag)].map(e => {
      const ele = e.getElementsByTagNameNS('*', 'ele')[0];
      return [parseFloat(e.getAttribute('lat')), parseFloat(e.getAttribute('lon')), ele ? parseFloat(ele.textContent) : null];
    });
    if (pts.length > 1) return pts;
  }
  throw new Error(tr('This GPX has no track or route in it.'));
}
// FIT (Garmin, Wahoo, Coros…): position and elevation from the "record" messages (number 20)
function sgParseFit(buf) {
  const v = new DataView(buf), r = [], N = buf.byteLength, bad = () => new Error(tr('This isn’t a valid FIT file.'));
  let base = 0;
  while (base + 12 <= N) {
    const hs = v.getUint8(base);
    if (hs < 12 || v.getUint32(base + 8) !== 0x2E464954) { if (base) break; throw bad(); }
    const end = Math.min(N, base + hs + v.getUint32(base + 4, true)), defs = [];
    let o = base + hs;
    while (o < end) {
      const h = v.getUint8(o++);
      if (!(h & 0x80) && h & 0x40) {                              // definition message
        if (o + 5 > end) break;
        const le = !v.getUint8(o + 1), id = v.getUint16(o + 2, le), n = v.getUint8(o + 4), F = {};
        let size = 0; o += 5;
        if (o + n * 3 > end) break;
        for (let i = 0; i < n; i++, o += 3) { const s = v.getUint8(o + 1); F[v.getUint8(o)] = [size, s]; size += s; }
        if (h & 0x20) {                                           // developer fields: only their size matters
          if (o >= end) break;
          const m = v.getUint8(o++); if (o + m * 3 > end) break;
          for (let i = 0; i < m; i++, o += 3) size += v.getUint8(o + 1);
        }
        defs[h & 15] = { le, id, F, size }; continue;
      }
      const d = defs[h & 0x80 ? (h >> 5) & 3 : h & 15];
      if (!d) throw bad();
      if (o + d.size > end) break;
      if (d.id === 20) {
        const get = (k, s, fn) => d.F[k] && d.F[k][1] === s ? v[fn](o + d.F[k][0], d.le) : null;
        const y = get(0, 4, 'getInt32'), x = get(1, 4, 'getInt32'), e = get(78, 4, 'getUint32'), a = get(2, 2, 'getUint16');
        if (y !== null && x !== null && y !== 0x7FFFFFFF && x !== 0x7FFFFFFF)
          r.push([y * 180 / 2 ** 31, x * 180 / 2 ** 31, e !== null && e !== 0xFFFFFFFF ? e / 5 - 500 : a !== null && a !== 0xFFFF ? a / 5 - 500 : null]);
      }
      o += d.size;
    }
    base = end + 2;                                               // files can be chained
  }
  if (r.length < 2) throw new Error(tr('This FIT file has no GPS points.'));
  return r;
}
const sgIsFit = (name, buf) => /\.fit$/i.test(name) || (buf.byteLength > 12 && new DataView(buf).getUint32(8) === 0x2E464954);

/* ── Street View addresses ── */
const sgEmbedUrl = (p, h) => `https://www.google.com/maps/embed?pb=!6m7!1m6!2m2!1d${p[0].toFixed(6)}!2d${p[1].toFixed(6)}!3f${Math.round(h) % 360}!4f0!5f1`;
const sgMapsUrl = (p, h) => { h = Math.round(h) % 360; return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p[0].toFixed(6)},${p[1].toFixed(6)}&heading=${h > 180 ? h - 360 : h}&pitch=0&fov=90`; };

/* ── loading a route ── */
// no elevation of its own → up to 300 points along it from Open-Meteo (a ~90 m grid, so approximate)
async function _sgAddElevation(pts) {
  const R = sgPrepare(pts); if (!R) return null;
  const n = Math.max(2, Math.min(300, Math.ceil(R.T / 100))), at = Array.from({ length: n }, (_, k) => R.T * k / (n - 1)), ele = [];
  try {
    for (let i = 0; i < n; i += 100) {
      const q = at.slice(i, i + 100).map(d => sgPos(R, d));
      const r = await fetch('https://api.open-meteo.com/v1/elevation?latitude=' + q.map(p => p[0].toFixed(5)).join(',') + '&longitude=' + q.map(p => p[1].toFixed(5)).join(','));
      const j = r.ok ? await r.json() : null;
      if (!j || !Array.isArray(j.elevation) || j.elevation.length !== q.length) return null;
      ele.push(...j.elevation);
    }
  } catch { return null; }
  return sgSpread(R, at, ele);
}
// the route's own points plus one at each sampled distance, elevation filled in between samples
function sgSpread(R, at, ele) {
  const S = { C: at, T: R.T }, ds = [...new Set([...R.C, ...at])].sort((a, b) => a - b);
  return ds.map(d => [...sgPos(R, d), sgLerp(S, d, i => ele[i])]);
}

// get() → { pts, spd? }. Only the newest request may finish.
async function _sgLoad(src, name, get) {
  const seq = ++_sgSeq;
  clearTimeout(_sgTimer);
  Object.assign(_sg, { R: null, at: 0, src, name, approx: false, msg: tr('Loading the route…'), err: false });
  _sgRender();
  try {
    const got = await get();
    let R = sgPrepare(got.pts || []), approx = false;
    if (!R || R.T < 50) throw new Error(tr('This route is too short to preview.'));
    if (!R.E) {
      if (seq !== _sgSeq) return;
      const withEle = await _sgAddElevation(R.P), R2 = withEle && sgPrepare(withEle);
      if (R2 && R2.E) { R = R2; approx = true; }
    }
    if (seq !== _sgSeq) return;
    R.parts = src.startsWith('act:') ? null : _sgParts(R);        // a ridden activity has no new road
    Object.assign(_sg, { R, approx, spd: got.spd || _sgUsualSpeed(), msg: '' });
    track('route_preview', { source: src.split(':')[0] });
  } catch (e) {
    if (seq !== _sgSeq) return;
    Object.assign(_sg, { msg: (e && e.message) || tr('Could not open this route.'), err: true });
  }
  if (_sgVisible()) { _sgRender(); if (_sg.jump) _sgJump(); }
  _sg.jump = false;
}
const _sgVisible = () => { const el = document.getElementById('streetSection'); return !!el && el.style.display !== 'none'; };
// median of your latest outdoor rides (runs if there are none), for the time estimate
function _sgUsualSpeed() {
  const all = (typeof acts !== 'undefined' ? acts : []).filter(a => a.average_speed > 0 && a.distance > 3000 && !isVirtual(a));
  const rides = all.filter(isRide), v = (rides.length ? rides : all).slice(0, 30).map(a => a.average_speed).sort((a, b) => a - b);
  return v.length ? v[v.length >> 1] : 20 / 3.6;
}
const _sgActs = () => (typeof acts !== 'undefined' ? acts : []).filter(a => a.id && a.map && a.map.summary_polyline && !isVirtual(a));

let _sgCov = null, _sgCovKey = '';
function _sgParts(R) {
  const list = _sgActs(); if (!list.length || typeof rideCoverage !== 'function') return null;
  const k = list.length + ':' + list[0].id;
  if (_sgCovKey !== k) { _sgCov = rideCoverage(list.map(a => decodePolyline(a.map.summary_polyline))); _sgCovKey = k; }
  return sgStretches(R, _sgCov.riddenShare);
}

function _sgOpenAct(id) {
  const a = _sgActs().find(x => String(x.id) === String(id)); if (!a) return;
  _sgLoad('act:' + a.id, a.name || tr('Activity'), async () => {
    const S = CONFIG.refreshToken && typeof _echStreams === 'function' ? await _echStreams(a.id) : null, alt = S && S.series.altitude;
    const pts = S && S.ll && S.ll.length > 1 ? S.ll.map((p, i) => [p[0], p[1], alt ? alt[i] : null]) : decodePolyline(a.map.summary_polyline);
    return { pts, spd: a.average_speed };
  });
}
async function _sgOpenFile(f) {
  if (!f) return;
  await _sgLoad('file', f.name.replace(/\.(gpx|fit)$/i, ''), async () => {
    const b = await f.arrayBuffer();
    return { pts: sgIsFit(f.name, b) ? sgParseFit(b) : sgParseGpx(new TextDecoder().decode(b)) };
  });
}
// from the other pages: an activity, or a planned route's [lat, lng] points
// The preview sits under the route generator on the same page, so bring it into view: now, and
// again once the route has loaded (until then the page may be too short to scroll that far).
const _sgJump = () => { const el = _sg$('streetBody'); if (el) el.scrollIntoView({ behavior: smoothB(), block: 'start' }); };
function _sgGoTo() {
  if (!_sgVisible()) navScrollTo('streetSection', document.querySelector('#sidebarNav .nav-link[onclick*="streetSection"]'));
  _sg.jump = !_sg.R; setTimeout(_sgJump, 60);
}
function streetGuideActivity(id) { closeActivityModal(); _sgOpenAct(id); _sgGoTo(); }
function streetGuideRoute(name, pts, src) { _sgLoad(src || 'route', name || tr('Route'), async () => ({ pts })); _sgGoTo(); }

/* ── the page ── */
const _sgEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const _sg$ = id => document.getElementById(id);
const _sgLen = m => useImperial ? (m < 160 ? Math.round(m * 3.28084) + ' ft' : kmVal(m).toFixed(m < 1600 ? 2 : 1) + ' mi') : (m < 995 ? Math.round(m < 30 ? m : m / 10) * (m < 30 ? 1 : 10) + ' m' : (m / 1000).toFixed(m % 1000 ? 1 : 0) + ' km');

function renderStreetGuide() { _sgRender(); }
function _sgRender() {
  const box = _sg$('streetBody'); if (!box) return;
  if (_sgMap) { try { _sgMap.remove(); } catch {} _sgMap = null; }
  clearTimeout(_sgTimer);
  const list = _sgActs(), saved = typeof _caiSaved === 'function' ? _caiSaved() : [], R = _sg.R;
  const opt = (v, t) => `<option value="${_sgEsc(v)}"${v === _sg.src ? ' selected' : ''}>${_sgEsc(t)}</option>`;
  const known = list.some(a => 'act:' + a.id === _sg.src) || saved.some(o => 'chase:' + o.at === _sg.src);
  const stat = (id, label) => `<div class="hero-box"><div class="hero-label">${tr(label)}</div><div class="hero-value" id="${id}">–</div></div>`;
  const runs = (title, L, total, sign) => `<div class="card sg-runs"><div class="card-title">${tr(title)}</div>
    <div class="chart-note">${trf('{0} in total', fmtElev(total))}${L.length ? ' · ' + trf('{0} worth noting', L.length) : ''}</div>
    ${L.length ? `<div class="sg-list">${L.map(c => `<button type="button" class="sg-run" data-a="${c.a}" data-b="${c.a + c.l}"><b>${tr('at')} ${kmVal(c.a).toFixed(1)} ${distUnit()}</b><span>${_sgLen(c.l)}</span><span>${sign}${fmtElev(c.g)}</span><span>${(c.g / c.l * 100).toFixed(1)}%</span></button>`).join('')}</div>`
      : `<div class="tr-basis-note">${tr('Nothing steep or long enough to list.')}</div>`}</div>`;
  box.innerHTML = `
    <div class="card sg-source">
      <div class="card-title">${tr('Street View preview')}</div>
      <div class="chart-note">${tr('See the road before you ride it. Pick a route, then step along it in Google Street View.')}</div>
      <div class="sg-row">
        <select id="sgPick" class="sg-input" aria-label="${tr('Route')}">
          <option value=""${known ? '' : ' selected'}>${tr('Choose a route…')}</option>
          ${saved.length ? `<optgroup label="${tr('Generated routes')}">${saved.map(o => opt('chase:' + o.at, `${o.title} · ${fmtD(o.km * 1000)}`)).join('')}</optgroup>` : ''}
          ${list.length ? `<optgroup label="${tr('Activities')}">${list.map(a => opt('act:' + a.id, `${fmtDt(a.start_date_local || a.start_date)} · ${a.name || ''} · ${fmtD(a.distance)}`)).join('')}</optgroup>` : ''}
        </select>
        <button type="button" class="btn" id="sgFileBtn">${tr('Open GPX or FIT file')}</button>
        <input type="file" id="sgFile" accept=".gpx,.fit" hidden>
      </div>
      <div class="sg-msg${_sg.err ? ' err' : ''}" role="status">${_sgEsc(_sg.msg)}</div>
    </div>
    ${R ? `
    <div class="sg-head"><b>${_sgEsc(_sg.name)}</b><span>${fmtD(R.T)}${R.E ? ' · ↑ ' + fmtElev(R.U[R.U.length - 1]) : ''}</span></div>
    <div class="sg-turn" id="sgTurn"></div>
    <div class="sg-views">
      <div class="sg-stage" id="sgStage"></div>
      <div class="sg-map" id="sgMap"></div>
    </div>
    ${R.parts ? `<div class="sg-legend">${[[true, 'Never ridden'], [false, 'Ridden before']].map(([nw, n]) => `<span><i style="background:${nw ? SG_NEW : SG_KNOWN}"></i>${tr(n)} · ${fmtD(R.parts.reduce((s, p) => s + (p.nw === nw ? p.b - p.a : 0), 0))}</span>`).join('')}</div>` : ''}
    <div class="sg-row sg-controls">
      <button type="button" class="btn sg-move" id="sgBack">◀ ${tr('Back')}</button>
      <button type="button" class="btn btn-primary sg-move" id="sgFwd">${tr('Forward')} ▶</button>
      <select id="sgStep" class="sg-input" aria-label="${tr('Step length')}">${SG_STEPS.map(s => `<option value="${s}"${s === _sg.step ? ' selected' : ''}>${_sgLen(s)}</option>`).join('')}</select>
      <button type="button" class="btn" id="sgTurnBtn">${tr('Next turn')}</button>
      <button type="button" class="btn" id="sgHere">${tr('Zoom to here')}</button>
      <button type="button" class="btn" id="sgAll">${tr('Whole route')}</button>
      <a class="btn" id="sgOpen" target="_blank" rel="noopener">${tr('Open in Google Maps')} ↗</a>
    </div>
    <div class="card sg-profcard">
      <canvas id="sgProf" class="sg-prof" tabindex="0" role="slider" aria-label="${tr('Position on the route')}" aria-valuemin="0" aria-valuemax="${Math.round(R.T)}"></canvas>
      ${R.E ? (_sg.approx ? `<div class="tr-basis-note">${tr('This route has no elevation of its own, so heights are approximate (Open-Meteo).')}</div>` : '') : `<div class="tr-basis-note">${tr('No elevation for this route.')}</div>`}
    </div>
    <div class="cycling-hero cyc-grid sg-stats">
      ${stat('sgKm', 'Position')}${stat('sgLeft', 'Distance left')}${stat('sgEle', 'Elevation')}${stat('sgGrade', 'Gradient')}${stat('sgUp', 'Climbing left')}${stat('sgDown', 'Descending left')}
      <div class="hero-box"><div class="hero-label">${tr('Time from the start')}</div><div class="hero-value" id="sgTime">–</div>
        <label class="hero-sub sg-spd">${tr('at')} <input type="number" id="sgSpd" min="1" max="100" step="0.5" value="${kmh(_sg.spd)}" aria-label="${tr('Average speed')}"> ${speedUnit()}</label></div>
    </div>
    ${R.E ? `<div class="sg-two">${runs('Climbs', R.climbs, R.U[R.U.length - 1], '↑ ')}${runs('Descents', R.drops, R.D[R.D.length - 1], '↓ ')}</div>` : ''}
    <div class="tr-basis-note">${tr('A black or empty view means Google has no photos there. Step on, or open it in Google Maps. The spot you are viewing is sent to Google. This is a preview, not navigation.')}</div>` : ''}`;
  _sg$('sgPick').onchange = e => {
    const [k, id] = e.target.value.split(':');
    if (k === 'act') _sgOpenAct(id);
    else if (k === 'chase') { const o = saved.find(x => String(x.at) === id); if (o) _sgLoad('chase:' + o.at, o.title, async () => ({ pts: o.pts })); }
  };
  _sg$('sgFileBtn').onclick = () => _sg$('sgFile').click();
  _sg$('sgFile').onchange = e => _sgOpenFile(e.target.files[0]);
  if (!R) return;
  _sgWire(box); _sgBuildMap(); _sgInfo(); _sgLook();
}

function _sgWire(box) {
  const R = _sg.R;
  _sg$('sgFwd').onclick = () => _sgMove(_sg.at + _sg.step);
  _sg$('sgBack').onclick = () => _sgMove(_sg.at - _sg.step);
  _sg$('sgTurnBtn').onclick = () => { const t = sgNextTurn(R, _sg.at); if (t) _sgMove(t.d); };
  _sg$('sgStep').onchange = e => { _sg.step = +e.target.value; try { localStorage.setItem('sg_step', _sg.step); } catch {} };
  _sg$('sgSpd').oninput = e => { const v = parseFloat(e.target.value); if (v > 0) { _sg.spd = v / (useImperial ? 2.23694 : 3.6); _sgInfo(); } };
  _sg$('sgHere').onclick = () => _sgMap && _sgMap.setView(sgPos(R, _sg.at), 17);
  _sg$('sgAll').onclick = () => _sgMap && _sgMap.fitBounds(_sgLines.all.getBounds(), { padding: [20, 20] });
  box.querySelectorAll('.sg-run').forEach(b => b.onclick = () => _sgMove(+b.dataset.a));
  // ← → step while the page's own controls have focus; fields and the map keep their own keys
  box.onkeydown = e => {
    if (!_sg.R || !['ArrowLeft', 'ArrowRight'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, select, .leaflet-container')) return;
    e.preventDefault(); _sgMove(_sg.at + (e.key === 'ArrowRight' ? 1 : -1) * _sg.step);
  };
  const cv = _sg$('sgProf'); let drag = false;
  const to = e => { const q = cv.getBoundingClientRect(); _sg.at = sgClamp(R, (e.clientX - q.left - 6) / (q.width - 12) * R.T); _sgInfo(); };
  cv.onpointerdown = e => { drag = true; try { cv.setPointerCapture(e.pointerId); } catch {} to(e); };
  cv.onpointermove = e => { if (drag) to(e); };
  cv.onpointerup = cv.onpointercancel = () => { if (drag) { drag = false; _sgMove(_sg.at); } };
}
window.addEventListener('resize', () => { if (_sg.R && _sgVisible()) _sgProfile(); });

function _sgMove(d) {
  _sg.at = sgClamp(_sg.R, d); _sgInfo();
  const p = sgPos(_sg.R, _sg.at);
  if (_sgMap && !_sgMap.getBounds().pad(-0.1).contains(p)) _sgMap.panTo(p, { animate: !REDUCED_MOTION });
  clearTimeout(_sgTimer); _sgTimer = setTimeout(_sgLook, 250);   // quick taps load only the last spot
}

/* Google's own Street View (needs a key, owner only so visitors can't use up its quota).
   One panorama object is kept for the whole visit and moved around: each new one is billed. */
let _sgPano = null, _sgPanoEl = null, _sgSvc = null, _sgApi = 0, _sgAuto = null, _sgAsk = 0;   // _sgApi: 0 not loaded, 1 loading, 2 ready, -1 failed
const _sgWantApi = () => _sgApi >= 0 && !!CONFIG.googleMapsKey && !CONFIG.googleMapsKey.startsWith('__') && typeof _slpIsOwner === 'function' && _slpIsOwner();
function _sgLoadApi() {
  if (_sgApi) return;
  _sgApi = 1;
  const fail = () => { if (_sgApi < 0) return; _sgApi = -1; if (_sgPanoEl) _sgPanoEl.remove(); if (_sgVisible()) _sgLook(); };
  window.gm_authFailure = fail;                                   // Google calls this for a bad, blocked or unbilled key
  window._sgApiReady = () => { if (_sgApi === 1) { _sgApi = 2; if (_sgVisible()) _sgLook(); } };
  const s = document.createElement('script');
  s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(CONFIG.googleMapsKey) + '&loading=async&callback=_sgApiReady'; s.onerror = fail;
  document.head.appendChild(s);
}
function _sgPanoLook(stage) {
  const R = _sg.R, p = sgPos(R, _sg.at), pov = { heading: sgHeading(R, _sg.at), pitch: 0 }, ask = ++_sgAsk;
  if (!_sgPano) {
    _sgPanoEl = document.createElement('div'); _sgPanoEl.className = 'sg-pano';
    _sgSvc = new google.maps.StreetViewService();
  }
  if (_sgPanoEl.parentNode !== stage) { stage.querySelectorAll('iframe').forEach(x => x.remove()); stage.prepend(_sgPanoEl); }
  const none = on => { let n = stage.querySelector('.sg-none'); if (on && !n) { n = document.createElement('div'); n.className = 'sg-none'; stage.append(n); } if (n) { n.hidden = !on; n.textContent = tr('Google has no Street View photos here. Step on.'); } };
  _sgSvc.getPanorama({ location: { lat: p[0], lng: p[1] }, radius: 50, sources: ['outdoor'], preference: 'nearest' }).then(({ data }) => {
    if (ask !== _sgAsk || _sgApi < 0) return;
    none(false); _sgAuto = data.location.pano;
    if (_sgPano) { _sgPano.setPano(_sgAuto); _sgPano.setPov(pov); return; }
    _sgPano = new google.maps.StreetViewPanorama(_sgPanoEl, { pano: _sgAuto, pov, zoom: 0, addressControl: true, motionTracking: false });
    let t = 0;                                                    // pano and position change one after the other: read them together
    const moved = () => { clearTimeout(t); t = setTimeout(_sgPanoMoved, 0); };
    _sgPano.addListener('pano_changed', moved); _sgPano.addListener('position_changed', moved);
    _sgPano.addListener('pov_changed', () => _sgTurnMarker(_sgPano.getPov().heading));
  }).catch(() => { if (ask === _sgAsk && _sgApi > 0) none(true); });
}
// Google's arrows were used: bring the map, profile and numbers along
function _sgPanoMoved() {
  const R = _sg.R, ll = _sgPano.getPosition(); if (!R || !ll || !_sgVisible() || !_sg$('sgTurn')) return;
  if (_sgPano.getPano() === _sgAuto) return;                      // our own move, already shown
  _sgAuto = null; _sgAsk++; clearTimeout(_sgTimer);
  const p = [ll.lat(), ll.lng()], d = sgNearest(R, p, _sg.at);
  if (d !== null) { _sg.at = d; _sgInfo(); }
  else _sg$('sgTurn').textContent = tr('Off the route. Forward or Back returns to it.');
  if (_sgMap) { _sgLines.me.setLatLng(p); if (!_sgMap.getBounds().pad(-0.1).contains(p)) _sgMap.panTo(p, { animate: !REDUCED_MOTION }); }
  _sg$('sgOpen').href = sgMapsUrl(p, _sgPano.getPov().heading);
  _sgTurnMarker(_sgPano.getPov().heading);
}
function _sgTurnMarker(h) { const el = _sgMap && _sgLines.me.getElement(), svg = el && el.firstElementChild; if (svg) svg.style.transform = `rotate(${h}deg)`; }

// A fresh iframe per spot: changing src would add a browser-history entry each step.
// The old view stays until the new one has loaded.
function _sgLook() {
  const stage = _sg$('sgStage'), R = _sg.R; if (!stage || !R) return;
  if (_sgWantApi()) { if (_sgApi === 2) _sgPanoLook(stage); else _sgLoadApi(); return; }
  const f = document.createElement('iframe');
  f.title = tr('Street View'); f.allowFullscreen = true; f.className = 'sg-new';
  f.onload = () => { if (!f.isConnected) return; f.className = ''; stage.querySelectorAll('iframe').forEach(x => { if (x !== f) x.remove(); }); };
  stage.querySelectorAll('iframe.sg-new').forEach(x => x.remove());
  f.src = sgEmbedUrl(sgPos(R, _sg.at), sgHeading(R, _sg.at));
  stage.prepend(f);
}

function _sgBuildMap() {
  if (!window.L) return;
  const R = _sg.R, step = Math.max(1, Math.ceil(R.P.length / 4000)), line = R.P.filter((_, i) => i % step === 0 || i === R.P.length - 1).map(p => [p[0], p[1]]);
  _sgMap = L.map('sgMap', { zoomControl: true, scrollWheelZoom: true, preferCanvas: true });
  addBasemap(_sgMap, { switcher: true, names: true }); mapPointMenu(_sgMap);
  const all = L.polyline(line, { color: '#000', weight: 8, opacity: .55 }).addTo(_sgMap);
  (R.parts || [{ a: 0, b: R.T, nw: true }]).forEach(s => {
    const mid = R.P.filter((_, i) => R.C[i] > s.a && R.C[i] < s.b), k = Math.max(1, Math.ceil(mid.length / 4000));
    L.polyline([sgPos(R, s.a), ...mid.filter((_, i) => i % k === 0).map(p => [p[0], p[1]]), sgPos(R, s.b)], { color: s.nw ? SG_NEW : SG_KNOWN, weight: 5, opacity: 1, interactive: false }).addTo(_sgMap);
  });
  const done = L.polyline([], { color: '#000', weight: 5, opacity: .5, interactive: false }).addTo(_sgMap);   // the part behind you is dimmed
  const dot = (p, c) => L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: c, fillOpacity: 1, interactive: false }).addTo(_sgMap);
  dot(line[line.length - 1], '#ef4444'); dot(line[0], '#22c55e');
  const me = L.marker(line[0], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'sg-me', iconSize: [30, 30], iconAnchor: [15, 15],
    html: '<svg viewBox="0 0 30 30" width="30" height="30"><path d="M15 3 L24 25 L15 20 L6 25 Z" fill="#2f7bff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>' }) }).addTo(_sgMap);
  _sgLines = { all, done, me };
  // tap the map near the route to jump there
  _sgMap.on('click', e => {
    let best = 0, bd = Infinity; const q = [e.latlng.lat, e.latlng.lng];
    R.P.forEach((p, i) => { const d = sgDist(p, q); if (d < bd) { bd = d; best = i; } });
    const a = _sgMap.latLngToContainerPoint([R.P[best][0], R.P[best][1]]);
    if (a.distanceTo(e.containerPoint) < 40) _sgMove(R.C[best]);
  });
  const m = _sgMap, fit = () => { try { m.invalidateSize(); m.fitBounds(all.getBounds(), { padding: [20, 20], animate: false }); } catch {} };
  fit(); setTimeout(() => { if (_sgMap === m) fit(); }, 300);
}

// everything that changes with the position, except the Street View itself
function _sgInfo() {
  const R = _sg.R, at = _sg.at; if (!R || !_sg$('sgTurn')) return;
  const t = sgNextTurn(R, at), g = sgGrade(R, at), h = sgHeading(R, at), p = sgPos(R, at), last = a => a[a.length - 1];
  const v = t ? Math.abs(t.v) : 0, left = t && t.v < 0;
  _sg$('sgTurn').textContent = at >= R.T ? tr('Finish') : !t ? '↑ ' + tr('Follow the road to the finish')
    : trf(v > 150 ? '↶ U-turn in {0}' : v > 110 ? (left ? '↰ Sharp left in {0}' : '↱ Sharp right in {0}') : (left ? '↰ Left in {0}' : '↱ Right in {0}'), _sgLen(t.d - at));
  _sg$('sgTurnBtn').disabled = !t; _sg$('sgBack').disabled = at <= 0; _sg$('sgFwd').disabled = at >= R.T;
  _sg$('sgOpen').href = sgMapsUrl(p, h);
  const set = (id, s) => { _sg$(id).textContent = s; };
  set('sgKm', kmVal(at).toFixed(2) + ' ' + distUnit()); set('sgLeft', kmVal(R.T - at).toFixed(2) + ' ' + distUnit());
  if (R.E) {
    set('sgEle', fmtElev(sgEle(R, at))); set('sgGrade', (g > 0 ? '+' : '') + g.toFixed(1) + '%');
    set('sgUp', fmtElev(Math.max(0, last(R.U) - sgLerp(R, at, i => R.U[i])))); set('sgDown', fmtElev(Math.max(0, last(R.D) - sgLerp(R, at, i => R.D[i]))));
  }
  set('sgTime', fmtT(at / (_sg.spd || 1)));
  document.querySelectorAll('#streetBody .sg-run').forEach(b => b.classList.toggle('on', at >= +b.dataset.a && at < +b.dataset.b));
  if (_sgMap) {
    const n = R.C.findIndex(c => c > at), k = n < 0 ? R.P.length : n, s = Math.max(1, Math.ceil(k / 4000));
    const line = []; for (let i = 0; i < k; i += s) line.push([R.P[i][0], R.P[i][1]]);
    _sgLines.done.setLatLngs([...line, p]); _sgLines.me.setLatLng(p); _sgTurnMarker(h);
  }
  const cv = _sg$('sgProf'); cv.setAttribute('aria-valuenow', Math.round(at)); cv.setAttribute('aria-valuetext', kmVal(at).toFixed(1) + ' ' + distUnit());
  _sgProfile();
}

function _sgProfile() {
  const cv = _sg$('sgProf'), R = _sg.R; if (!cv || !cv.clientWidth) return;
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1, c = cv.getContext('2d');
  cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim() || '#999', X = d => 6 + d / R.T * (W - 12), base = H - 18;
  c.font = '11px system-ui, sans-serif'; c.fillStyle = css('--muted');
  const end = kmVal(R.T).toFixed(1) + ' ' + distUnit();
  c.fillText('0', 6, H - 4); c.fillText(end, W - 6 - c.measureText(end).width, H - 4);
  if (R.E) {
    let lo = Infinity, hi = -Infinity; for (const e of R.E) { if (e < lo) lo = e; if (e > hi) hi = e; }
    const Y = e => base - 2 - (e - lo) / Math.max(hi - lo, 20) * (base - 24), n = Math.min(800, Math.ceil(W));
    c.fillText(fmtElev(lo) + ' – ' + fmtElev(hi), 6, 12);
    c.save(); c.beginPath(); c.moveTo(X(0), base);
    for (let k = 0; k <= n; k++) { const d = R.T * k / n; c.lineTo(X(d), Y(sgEle(R, d))); }
    c.lineTo(X(R.T), base); c.closePath(); c.clip();
    c.fillStyle = '#5f7f70'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fc4c02'; c.fillRect(0, 0, X(_sg.at), H);
    c.restore();
  } else { c.fillStyle = '#5f7f70'; c.fillRect(6, base - 8, W - 12, 6); c.fillStyle = '#fc4c02'; c.fillRect(6, base - 8, X(_sg.at) - 6, 6); }
  c.fillStyle = css('--text'); c.fillRect(X(_sg.at) - 1, 16, 2, base - 14);
}
