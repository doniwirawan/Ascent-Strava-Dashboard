/* ── YEAR IN ROUTES ──────────────────────────────────────────────────────────
   A year of GPS tracks as one animation: each activity draws itself in the
   accent colour over a web of the earlier ones, with running distance, hours
   and climb underneath, and the whole web lights up at the end. Plays live in
   the dialog; "Make video" encodes the same frames to MP4 (WebCodecs +
   mp4-muxer, as in video3d.js), with the Year in Sport synth track.

   Privacy, on by default: both ends of every route (500 m) and an off-centre
   circle round the most common start (home) are never drawn. Virtual rides
   count in the totals; their game-world tracks are not drawn.
   Everything is editable before export: dates, colours, and each element's place
   and size (drag it on the preview; _yr.pos holds the offsets per format).
   The command-line version is tools/year-video/. */

const YR_THEMES = {
  paper:  { name: 'Paper',  bg: '#ffffff', ink: '#111111', web: '#69696c', hi: '#ff4a0a' },
  night:  { name: 'Night',  bg: '#0c0c0e', ink: '#ffffff', web: '#9a9aa2', hi: '#ff5a1f' },
  sand:   { name: 'Sand',   bg: '#efe6d6', ink: '#1c1712', web: '#8a7f6d', hi: '#d62f1f' },
  cobalt: { name: 'Cobalt', bg: '#2d34ff', ink: '#ffffff', web: '#a9adff', hi: '#d7ff3a' },
};
const YR_FPS = 30, YR_END = 4, YR_FADE = 10;        // finale seconds, frames a finished route takes to fade
const YR_ENDS_M = 500, YR_HOME_M = 800, YR_HOME_OFF = 250, YR_WIDE_M = 60000;
const YR_PARTS = [['date', 'Date'], ['map', 'Map'], ['num', 'Distance'], ['stats', 'Stats']];
const YR_COLOURS = [['bg', 'Background'], ['hi', 'Line'], ['web', 'Past routes'], ['ink', 'Text']];
let _yr = { from: null, to: null, sport: 'all', theme: 'paper', colours: {}, pos: { story: {}, square: {} }, format: 'story', area: 'main', secs: 30, music: true, hide: true };
try { Object.assign(_yr, JSON.parse(localStorage.getItem('yr_prefs') || '{}')); } catch {}
if (!YR_THEMES[_yr.theme]) _yr.theme = 'paper';
if (_yr.accent) _yr.colours = { hi: _yr.accent }; delete _yr.accent;
let _yrRun = { r: null, d: null, sel: null, f: 0, playing: true, raf: 0, last: 0, enc: false, cancel: false, url: null };

/* ── geometry (metres on a local plane) ── */
const _yrD = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// a point every `step` metres, so trimming, framing and drawing speed ignore point density
function yrResample(p, step = 100) {
  if (p.length < 2) return p.slice();
  const out = [p[0]]; let need = step;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], L = _yrD(a, b); let at = need;
    while (at <= L) { const t = at / L; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); at += step; }
    need = at - L;
  }
  out.push(p[p.length - 1]); return out;
}
// the most common start: the one with the most others within 300 m
function yrHome(starts) {
  let best = null, n = -1;
  starts.forEach(s => { const k = starts.reduce((c, q) => c + (_yrD(s, q) < 300), 0); if (k > n) { n = k; best = s; } });
  return best;
}
// the pieces of a route that may be shown
function yrTrim(p, holes = []) {
  const a = p[0], b = p[p.length - 1], segs = []; let cur = [];
  p.forEach(q => {
    if (_yrD(q, a) > YR_ENDS_M && _yrD(q, b) > YR_ENDS_M && !holes.some(h => _yrD(q, h) <= YR_HOME_M)) cur.push(q);
    else { if (cur.length > 1) segs.push(cur); cur = []; }
  });
  if (cur.length > 1) segs.push(cur);
  return segs;
}
// centre and radius of the map: most of the riding, or (wide) every route within
// 60 km of it. Trips further away would shrink the rest to a dot.
function yrFrame(segs, wide) {
  const pts = segs.flat(2); if (!pts.length) return null;
  const mid = v => { const s = v.slice().sort((a, b) => a - b); return s[s.length >> 1]; };
  const box = l => { let x0 = 1e12, x1 = -1e12, y0 = 1e12, y1 = -1e12; l.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); return [(x0 + x1) / 2, (y0 + y1) / 2]; };
  const pct = (c, q) => { const d = pts.map(p => _yrD(p, c)).sort((a, b) => a - b); return d[Math.min(d.length - 1, Math.floor(d.length * q))]; };
  let c = [mid(pts.map(p => p[0])), mid(pts.map(p => p[1]))];
  for (let i = 0; i < 12; i++) { const r = pct(c, .93), b = box(pts.filter(p => _yrD(p, c) <= r)); c = [(c[0] + b[0]) / 2, (c[1] + b[1]) / 2]; }
  if (wide) { const near = pts.filter(p => _yrD(p, c) <= YR_WIDE_M); if (near.length) { c = box(near); return { c, r: Math.max(1500, near.reduce((m, p) => Math.max(m, _yrD(p, c)), 0) * 1.02) }; } }
  return { c, r: Math.max(1500, pct(c, .93)) };
}

/* ── the year ── */
const _yrDate = a => a.start_date_local || a.start_date || '';
const _yrLine = a => (a.map && (a.map.summary_polyline || a.map.polyline)) || null;
const _yrRunLike = a => /Run/.test(a.sport_type || a.type || '');
function yrYears() { return [...new Set(acts.filter(_yrLine).map(a => _yrDate(a).slice(0, 4)).filter(Boolean))].sort().reverse(); }
// The hidden circle's centre is off home by a random amount kept in this browser,
// so the gap in the web doesn't point at the front door.
function _yrOffset() {
  let v = null; try { v = JSON.parse(localStorage.getItem('yr_hole')); } catch {}
  if (!Array.isArray(v) || v.length !== 2) { const t = Math.random() * 6.283; v = [Math.cos(t) * YR_HOME_OFF, Math.sin(t) * YR_HOME_OFF]; try { localStorage.setItem('yr_hole', JSON.stringify(v)); } catch {} }
  return v;
}
// Home over everything loaded, [lat, lng]: a short period (a trip, say) has its own
// busiest start, and home still has to stay hidden.
let _yrHomeC = { acts: null, n: 0, ll: null };
function _yrHomeAll() {
  if (_yrHomeC.acts === acts && _yrHomeC.n === acts.length) return _yrHomeC.ll;
  const s = acts.map(a => _yrLine(a)).filter(Boolean).map(l => decodePolyline(l)[0]).filter(Boolean); let ll = null;
  if (s.length) { const k = Math.cos(s[0][0] * Math.PI / 180), h = yrHome(s.map(p => [p[1] * 111320 * k, p[0] * 111320])); ll = [h[1] / 111320, h[0] / 111320 / k]; }
  _yrHomeC = { acts, n: acts.length, ll }; return ll;
}
const _yrIn = (a, o) => { const d = _yrDate(a).slice(0, 10), [x, y] = o.from <= o.to ? [o.from, o.to] : [o.to, o.from]; return d >= x && d <= y; };
// the one calendar year the dates cover exactly, or null
const _yrWhole = o => { const y = (o.from || '').slice(0, 4); return o.from === y + '-01-01' && o.to === y + '-12-31' ? y : null; };
function _yrPeriod(o) {
  const y = _yrWhole(o); if (y) return y;
  const [x, z] = o.from <= o.to ? [o.from, o.to] : [o.to, o.from], loc = document.documentElement.lang === 'id' ? 'id-ID' : 'en-US', same = x.slice(0, 4) === z.slice(0, 4);
  const f = (s, yr) => new Date(s + 'T00:00:00').toLocaleDateString(loc, { month: 'short', day: 'numeric', ...(yr ? { year: 'numeric' } : {}) });
  return x === z ? f(x, true) : f(x, !same) + ' – ' + f(z, true);
}
function yrData(o) {
  const year = acts.filter(a => _yrIn(a, o)).sort((a, b) => _yrDate(a) < _yrDate(b) ? -1 : 1);
  const geo = new Map(); let c0 = null;
  year.forEach(a => { const l = _yrLine(a); if (!l) return; const p = decodePolyline(l); if (p.length < 2) return;
    c0 = c0 || p[0]; const kx = 111320 * Math.cos(c0[0] * Math.PI / 180);
    geo.set(a, yrResample(p.map(q => [(q[1] - c0[1]) * kx, (q[0] - c0[0]) * 111320]))); });
  const holes = [];
  if (o.hide && geo.size) { const off = _yrOffset(), add = h => holes.push([h[0] + off[0], h[1] + off[1]]), ll = _yrHomeAll();
    add(yrHome([...geo.values()].map(p => p[0])));
    if (ll) add([(ll[1] - c0[1]) * 111320 * Math.cos(c0[0] * Math.PI / 180), (ll[0] - c0[0]) * 111320]); }
  const list = year.filter(a => o.sport === 'ride' ? isRide(a) : o.sport === 'run' ? _yrRunLike(a) : true);
  const items = list.map(a => { const p = geo.get(a), segs = p ? (o.hide ? yrTrim(p, holes) : [p]) : [];
    return { date: _yrDate(a).slice(0, 10), dist: a.distance || 0, time: a.moving_time || 0, elev: a.total_elevation_gain || 0, segs, n: segs.reduce((s, x) => s + x.length, 0) }; });
  return { label: _yrPeriod(o), years: new Set(items.map(i => i.date.slice(0, 4))).size, items, word: o.sport === 'ride' ? 'rides' : o.sport === 'run' ? 'runs' : 'activities', view: yrFrame(items.map(i => i.segs), o.area === 'wide') };
}

/* ── drawing: renderer(f) paints frame f; going back restarts the web ── */
let _yrFontsP = null;
function _yrFonts() {
  if (_yrFontsP) return _yrFontsP;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@125,900&display=swap';
  document.head.appendChild(l);
  _yrFontsP = Promise.all([_wrapFonts(), new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 4000); }).then(() => document.fonts.load('900 expanded 100px Archivo').catch(() => {}))]);
  return _yrFontsP;
}
function yrRenderer(canvas, d, o) {
  const W = 1080, H = o.format === 'square' ? 1080 : 1920, sq = H === W;
  const T = { ...YR_THEMES[o.theme], ...o.colours };
  const M = sq ? 740 : 1080, R = M / 2 - 25, mx = (W - M) / 2, my = sq ? 80 : 250;
  const Y = sq ? { date: 74, num: 940, size: 170, stat: 1020 } : { date: 215, num: 1500, size: 230, stat: 1600 };
  canvas.width = W; canvas.height = H;
  // each part's home box [x, y, w, h]; o.pos[format][part] = { x, y, s, off } moves, scales or hides it
  const B = { date: [W - 564, Y.date - (sq ? 40 : 50), 520, sq ? 58 : 72], map: [mx, my, M, M], num: [55, Y.num - Y.size * .82, W - 110, Y.size * 1.02], stats: [50, Y.stat - 42, W - 100, 62] };
  const at = k => ({ x: 0, y: 0, s: 1, off: false, ...((o.pos[o.format] || {})[k] || {}) });
  const box = k => { const [x, y, w, h] = B[k], p = at(k); return { x: x + w / 2 + p.x - w * p.s / 2, y: y + h / 2 + p.y - h * p.s / 2, w: w * p.s, h: h * p.s, off: p.off }; };
  const put = (k, fn) => { const [x, y, w, h] = B[k], p = at(k); if (p.off) return; const X = x + w / 2, Yc = y + h / 2; c.save(); c.translate(X + p.x, Yc + p.y); c.scale(p.s, p.s); c.translate(-X, -Yc); fn(); c.restore(); };
  const c = canvas.getContext('2d');
  const layer = () => { const k = document.createElement('canvas'); k.width = k.height = M; const x = k.getContext('2d'); x.lineJoin = x.lineCap = 'round'; return x; };
  const web = layer(), lit = layer(), v = d.view, s = v ? R / v.r : 1;
  const px = d.items.map(i => i.segs.map(g => g.map(p => [M / 2 + (p[0] - v.c[0]) * s, M / 2 - (p[1] - v.c[1]) * s])));
  // traces the first n points; returns the last one
  const trace = (x, segs, n) => { let head = null; x.beginPath();
    for (const g of segs) { if (n <= 0) break; const k = Math.min(g.length, Math.max(2, Math.ceil(n))); n -= g.length;
      x.moveTo(g[0][0], g[0][1]); for (let i = 1; i < k; i++) x.lineTo(g[i][0], g[i][1]); head = g[k - 1]; }
    return head; };
  // longer days get more screen time, by the square root of distance
  const nDraw = Math.max(1, Math.round((o.secs - YR_END) * YR_FPS)), w = d.items.map(i => i.n ? Math.sqrt(Math.max(1000, i.dist)) : 6), sum = w.reduce((a, b) => a + b, 0) || 1;
  let acc = 0; const ends = w.map(x => (acc += x) / sum * nDraw);
  const cum = [[0, 0, 0]]; d.items.forEach((i, k) => { const p = cum[k]; cum.push([p[0] + i.dist, p[1] + i.time, p[2] + i.elev]); });
  let stamped = 0, litDone = false;
  const stamp = k => { if (k < stamped) { web.clearRect(0, 0, M, M); stamped = 0; }
    for (; stamped < k; stamped++) if (px[stamped].length) { trace(web, px[stamped], 1e9); web.strokeStyle = T.web; web.globalAlpha = .5; web.lineWidth = sq ? 2.2 : 3; web.stroke(); } };
  const glow = (segs, n, alpha) => { c.save(); c.globalAlpha = alpha; c.lineJoin = c.lineCap = 'round'; c.strokeStyle = T.hi; c.lineWidth = sq ? 5 : 7; c.shadowColor = T.hi; c.shadowBlur = 24; const h = trace(c, segs, n); c.stroke(); c.restore(); return h; };
  const fit = (font, t, size, max) => { c.font = font(size); const m = c.measureText(t).width; if (m > max) { size = Math.floor(size * max / m); c.font = font(size); } return size; };
  const mono = (t, x, y, col, al, size, max) => { fit(z => `600 ${z}px ${_MONO}`, t, size, max); c.fillStyle = col; c.textAlign = al; c.fillText(t, x, y); };
  const N = nDraw + YR_END * YR_FPS;

  function draw(f) {
    f = Math.max(0, Math.min(N - 1, f));
    const end = f >= nDraw, L = d.items.length; let i = end ? L : ends.findIndex(e => e > f); if (i < 0) i = L;
    const e0 = i ? ends[i - 1] : 0, p = i < L ? Math.min(1, (f - e0 + 1) / Math.max(1, ends[i] - e0)) : 1;
    stamp(i);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = T.bg; c.fillRect(0, 0, W, H);
    put('map', () => {
    c.translate(mx, my); c.beginPath(); c.arc(M / 2, M / 2, R + 6, 0, 7); c.clip();
    const lt = end ? Math.min(1, (f - nDraw) / 24) : 0, lit1 = lt * lt * (3 - 2 * lt);
    c.globalAlpha = 1 - lit1; c.drawImage(web.canvas, 0, 0);
    if (lit1) {
      if (!litDone) { lit.globalCompositeOperation = 'copy'; lit.drawImage(web.canvas, 0, 0); lit.globalCompositeOperation = 'source-in'; lit.fillStyle = T.hi; lit.fillRect(0, 0, M, M); litDone = true; }
      c.save(); c.globalAlpha = lit1; c.shadowColor = T.hi; c.shadowBlur = 16; c.drawImage(lit.canvas, 0, 0); c.restore(); }
    c.globalAlpha = 1;
    for (let k = Math.max(0, i - 4); k < i; k++) { const al = 1 - (f - ends[k]) / YR_FADE; if (al > 0 && px[k].length) glow(px[k], 1e9, al * al); }
    const head = i < L && px[i].length ? glow(px[i], d.items[i].n * p, 1) : null;
    if (head) { c.beginPath(); c.arc(head[0], head[1], sq ? 8 : 10, 0, 7); c.fillStyle = T.ink; c.fill(); }
    });
    const it = d.items[Math.min(i, L - 1)], a = cum[Math.min(i, L)], q = i < L ? p : 0, tot = [0, 1, 2].map(k => a[k] + (i < L ? (cum[i + 1][k] - a[k]) * q : 0));
    const [, mo, dy] = it.date.split('-').map(Number), num = x => Math.round(x).toLocaleString('en-US');
    const day = new Date(2000, mo - 1, 1).toLocaleDateString(document.documentElement.lang === 'id' ? 'id-ID' : 'en-US', { month: 'short' });
    put('date', () => mono((end ? d.label : `${day} ${dy}${d.years > 1 ? ' ' + it.date.slice(0, 4) : ''}, ${kmVal(it.dist).toFixed(1)} ${distUnit()}`).toUpperCase(), W - 64, Y.date, T.hi, 'right', sq ? 34 : 44, 500));
    // the big number; its unit sits on the same baseline
    put('num', () => { const t = num(kmVal(tot[0])), disp = z => `900 expanded ${z}px Archivo, "Arial Black", ${_DISP}`, u = distUnit().toUpperCase(), uz = sq ? 44 : 58;
    c.font = disp(uz); const uw = c.measureText(u).width + 14, z = fit(disp, t, Y.size, W - 110 - uw), nw = c.measureText(t).width, x0 = (W - nw - uw) / 2;
    c.fillStyle = T.ink; c.textAlign = 'left'; c.font = disp(z); c.fillText(t, x0, Y.num); c.font = disp(uz); c.fillText(u, x0 + nw + 14, Y.num); });
    put('stats', () => { const ms = sq ? 28 : 34;
    mono(`${num(Math.min(i + 1, L))} ${tr(d.word)}`.toUpperCase(), 64, Y.stat, T.ink, 'left', ms, 330);
    mono(`${num(tot[1] / 3600)} ${tr('hours')}`.toUpperCase(), W / 2, Y.stat, T.ink, 'center', ms, 280);
    mono(`+${num(elevVal(tot[2]))} ${elevUnit()}`.toUpperCase(), W - 64, Y.stat, T.ink, 'right', ms, 330); });
  }
  return { draw, box, W, H, frames: N };
}

/* ── MP4 ── */
async function _yrAudio(muxer, secs) {
  const rate = 48000, off = new OfflineAudioContext(2, rate * secs, rate);
  _wvMusic(off, off.createGain(), 0, secs);
  const buf = await off.startRendering(); let err = null;
  const enc = new AudioEncoder({ output: (ch, meta) => muxer.addAudioChunk(ch, meta), error: e => { err = e; } });
  enc.configure({ codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate: 160000 });
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  for (let i = 0; i < L.length; i += 4800) { const n = Math.min(4800, L.length - i), data = new Float32Array(n * 2); data.set(L.subarray(i, i + n)); data.set(R.subarray(i, i + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / rate * 1e6), data }); enc.encode(ad); ad.close(); }
  await enc.flush(); enc.close(); if (err) throw err;
}
async function yrEncode(canvas, r, o, onProgress) {
  if (typeof VideoEncoder === 'undefined') throw new Error(tr('Making a video needs a recent Chrome, Edge or Safari.'));
  await _v3dLoadMuxer();
  const width = canvas.width, height = canvas.height; let cfg = null, err = null, music = o.music;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) { const k = { codec, width, height, bitrate: 1e7, framerate: YR_FPS }; try { if ((await VideoEncoder.isConfigSupported(k)).supported) { cfg = k; break; } } catch {} }
  if (!cfg) throw new Error(tr('This browser can’t encode H.264 video.'));
  if (music) try { music = (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 })).supported; } catch { music = false; }
  const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width, height }, ...(music ? { audio: { codec: 'aac', sampleRate: 48000, numberOfChannels: 2 } } : {}), fastStart: 'in-memory' });
  const enc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: e => { err = e; } });
  enc.configure(cfg);
  try {
    if (music) await _yrAudio(muxer, r.frames / YR_FPS);
    for (let f = 0; f < r.frames; f++) {
      if (_yrRun.cancel) return null;
      if (err) throw err;
      r.draw(f);
      const vf = new VideoFrame(canvas, { timestamp: Math.round(f * 1e6 / YR_FPS), duration: Math.round(1e6 / YR_FPS) });
      enc.encode(vf, { keyFrame: f % (YR_FPS * 2) === 0 }); vf.close();
      do { if (f % 8 === 0 || enc.encodeQueueSize > 8) await new Promise(res => setTimeout(res, 0)); } while (enc.encodeQueueSize > 8 && !err && !_yrRun.cancel);
      onProgress((f + 1) / r.frames);
    }
    await enc.flush(); if (err) throw err;
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), silent: o.music && !music };
  } finally { if (enc.state !== 'closed') enc.close(); }
}

/* ── the dialog (shares the Year in Sport shell, css/story.css) ── */
function _yrEl() {
  let m = document.getElementById('yrModal'); if (m) return m;
  m = document.createElement('div'); m.id = 'yrModal'; m.className = 'wrap-modal yr-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
  document.body.appendChild(m);
  m.addEventListener('click', e => { if (e.target === m) closeYearRoutes(); });
  document.addEventListener('keydown', e => { if (!m.classList.contains('open')) return; if (e.key === 'Escape') closeYearRoutes(); });
  return m;
}
const _yr$ = id => document.getElementById(id);
function _yrSave() { const { from, to, ...p } = _yr; try { localStorage.setItem('yr_prefs', JSON.stringify(p)); } catch {} }
function _yrBuild() {
  const m = _yrEl(), ya = acts.filter(a => _yrIn(a, _yr)), whole = _yrWhole(_yr);
  const sports = [['all', 'All'], ...(ya.some(isRide) ? [['ride', 'Rides']] : []), ...(ya.some(_yrRunLike) ? [['run', 'Runs']] : [])];
  if (!sports.some(s => s[0] === _yr.sport)) _yr.sport = 'all';
  const chips = (key, list) => `<div class="wrap-chips" role="group">${list.map(([k, n]) => `<button type="button" class="wrap-chip${String(_yr[key]) === String(k) ? ' on' : ''}" aria-pressed="${String(_yr[key]) === String(k)}" data-key="${key}" data-k="${k}">${tr(n)}</button>`).join('')}</div>`;
  const col = { ...YR_THEMES[_yr.theme], ..._yr.colours }, dark = _lum(col.bg) < 128;
  m.innerHTML = `<div class="wrap-shell">
    <div class="wrap-stage${_yr.format === 'square' ? ' sq' : ''}"><canvas id="yrCanvas" width="1080" height="1920" role="img" aria-label="${tr('Year in Routes')}"></canvas><div class="yr-sel" id="yrSel" tabindex="0" role="application" aria-label="${tr('Selected part: drag it or use the arrow keys')}" hidden></div></div>
    <div class="wrap-side">
      <div class="wrap-head"><div><div class="wrap-kicker">Ascent</div><div class="wrap-title">${tr('Year in Routes')}</div></div><button class="wrap-x" type="button" id="yrClose" aria-label="${tr('Close')}">✕</button></div>
      <input type="range" id="yrSeek" class="yr-seek" min="0" max="1" value="0" aria-label="${tr('Position')}">
      <fieldset id="yrOpts" class="yr-opts">
        <label class="wrap-lbl" for="yrYear">${tr('Period')}</label><select id="yrYear" class="wrap-select">${whole ? '' : `<option value="" selected>${tr('Custom dates')}</option>`}${yrYears().map(y => `<option${y === whole ? ' selected' : ''}>${y}</option>`).join('')}</select>
        <div class="yr-dates"><label>${tr('From')}<input type="date" id="yrFrom" class="wrap-select" value="${_yr.from}"></label><label>${tr('To')}<input type="date" id="yrTo" class="wrap-select" value="${_yr.to}"></label></div>
        ${sports.length > 1 ? `<div class="wrap-lbl">${tr('Activities')}</div>${chips('sport', sports)}` : ''}
        <div class="wrap-lbl">${tr('Map area')}</div>${chips('area', [['main', 'Main area'], ['wide', 'Wide']])}
        <div class="wrap-lbl">${tr('Format')}</div>${chips('format', [['story', 'Story 9:16'], ['square', 'Square 1:1']])}
        <div class="wrap-lbl">${tr('Length')}</div>${chips('secs', [[15, '15 s'], [30, '30 s'], [45, '45 s']])}
        <div class="wrap-lbl">${tr('Mode')}</div><div class="wrap-chips" role="group">${[['paper', 'Light', !dark], ['night', 'Dark', dark]].map(([k, n, on]) => `<button type="button" class="wrap-chip${on ? ' on' : ''}" aria-pressed="${on}" data-mode="${k}">${tr(n)}</button>`).join('')}</div>
        <div class="wrap-lbl">${tr('Colour')}</div><div class="wrap-swatches yr-sw">${Object.entries(YR_THEMES).map(([k, t]) => `<button type="button" class="wrap-swatch${k === _yr.theme ? ' on' : ''}" data-theme="${k}" title="${t.name}" aria-label="${t.name}" aria-pressed="${k === _yr.theme}" style="background:radial-gradient(circle, ${t.hi} 0 38%, ${t.bg} 40%)"></button>`).join('')}</div>
        <div class="yr-cols">${YR_COLOURS.map(([k, n]) => `<label><input type="color" data-col="${k}" value="${col[k]}"><span>${tr(n)}</span></label>`).join('')}</div>
        <div class="wrap-lbl">${tr('Layout')}</div><div class="yr-hint">${tr('Tap a part of the preview, then drag it. Arrow keys nudge it.')}</div>
        <div class="wrap-chips" role="group" id="yrParts">${YR_PARTS.map(([k, n]) => `<button type="button" class="wrap-chip" data-part="${k}">${tr(n)}</button>`).join('')}</div>
        <div id="yrPart" class="yr-part" hidden><label>${tr('Size')}<input type="range" id="yrSize" class="yr-seek" min="40" max="160"></label><label class="yr-check"><input type="checkbox" id="yrShow"> ${tr('Show')}</label></div>
        <button type="button" class="wrap-chip yr-reset" id="yrReset">${tr('Reset layout')}</button>
        <label class="yr-check"><input type="checkbox" id="yrHide"${_yr.hide ? ' checked' : ''}> ${tr('Hide home and route ends')}</label>
        <label class="yr-check"><input type="checkbox" id="yrMusic"${_yr.music ? ' checked' : ''}> ${tr('Add music to the video')}</label>
      </fieldset>
      <div class="wrap-actions">
        <button class="wrap-btn" type="button" id="yrPlay"></button><button class="wrap-btn" type="button" id="yrShare" style="display:none">${tr('Share')}</button>
        <button class="wrap-btn wrap-video" type="button" id="yrGo">${tr('Make video')}</button>
      </div>
      <a class="wrap-vlink" id="yrLink" style="display:none"></a>
      <div class="wrap-note" id="yrNote" aria-live="polite"></div>
    </div></div>`;
  const set = (k, v) => { _yr[k] = v; _yrSave(); const top = m.querySelector('.wrap-side').scrollTop; _yrBuild(); m.querySelector('.wrap-side').scrollTop = top;
    const b = [...m.querySelectorAll(`[data-key="${k}"]`)].find(x => x.dataset.k === String(v)) || (k === 'theme' && m.querySelector(`[data-theme="${v}"]`)); if (b) b.focus({ preventScroll: true }); };
  m.querySelectorAll('[data-key]').forEach(b => b.onclick = () => set(b.dataset.key, b.dataset.key === 'secs' ? +b.dataset.k : b.dataset.k));
  m.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { _yr.colours = {}; set('theme', b.dataset.theme); });
  // light / dark swaps the background, text and web, and keeps a picked line colour
  m.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { const k = b.dataset.mode; _yr.colours = _yr.colours.hi ? { hi: _yr.colours.hi } : {}; set('theme', k); m.querySelector(`[data-mode="${k}"]`).focus({ preventScroll: true }); });
  m.querySelectorAll('[data-col]').forEach(i => { i.oninput = () => { _yr.colours[i.dataset.col] = i.value; _yrSave(); _yrRefresh(); }; });
  const setDates = (from, to, id) => { if (!from || !to) return; _yr.from = from; _yr.to = to; const top = m.querySelector('.wrap-side').scrollTop; _yrRun.f = 0; _yrBuild(); m.querySelector('.wrap-side').scrollTop = top; _yr$(id).focus({ preventScroll: true }); };
  _yr$('yrYear').onchange = e => { const y = e.target.value; if (y) setDates(y + '-01-01', y + '-12-31', 'yrYear'); };
  _yr$('yrFrom').onchange = e => setDates(e.target.value, _yr.to, 'yrFrom');
  _yr$('yrTo').onchange = e => setDates(_yr.from, e.target.value, 'yrTo');
  _yrLayoutUI(m);
  _yr$('yrHide').onchange = e => { set('hide', e.target.checked); _yr$('yrHide').focus({ preventScroll: true }); };
  _yr$('yrMusic').onchange = e => { _yr.music = e.target.checked; _yrSave(); };
  _yr$('yrClose').onclick = closeYearRoutes;
  _yr$('yrPlay').onclick = () => { if (!_yrRun.playing && _yrRun.f >= _yrRun.r.frames - 1) _yrRun.f = 0; _yrPlay(!_yrRun.playing); };
  _yr$('yrSeek').oninput = e => { _yrRun.f = +e.target.value; _yrPlay(false); _yrRun.r.draw(_yrRun.f); };
  _yr$('yrGo').onclick = _yrMake;
  // keep the place in the film while options change
  const d = _yrRun.d = yrData(_yr), has = !!d.view, was = _yrRun.r, part = was ? _yrRun.f / was.frames : 0, playing = was ? _yrRun.playing : !REDUCED_MOTION;
  cancelAnimationFrame(_yrRun.raf);
  _yrRun.r = has ? yrRenderer(_yr$('yrCanvas'), d, _yr) : null; _yrRun.f = has ? Math.floor(part * _yrRun.r.frames) : 0;
  ['yrGo', 'yrPlay', 'yrSeek'].forEach(id => { _yr$(id).disabled = !has; });
  const drawn = d.items.filter(i => i.n && i.segs.some(g => g.some(p => _yrD(p, d.view.c) <= d.view.r))).length;
  _yr$('yrNote').textContent = has ? trf('{0} of {1} activities are drawn on the map; all of them count in the totals.', drawn, d.items.length) : tr('No GPS routes to draw for this choice.');
  if (has) { if (!was && REDUCED_MOTION) _yrRun.f = _yrRun.r.frames - 1; _yr$('yrSeek').max = _yrRun.r.frames - 1; _yr$('yrSeek').value = _yrRun.f; _yrRun.r.draw(_yrRun.f); }
  _yrPlay(has && playing); _yrSelect(has ? _yrRun.sel : null);
}
// same data, new colours
function _yrRefresh() { if (!_yrRun.r) return; const on = _yrRun.playing; _yrPlay(false); _yrRun.r = yrRenderer(_yr$('yrCanvas'), _yrRun.d, _yr); _yrRun.r.draw(_yrRun.f); _yrPlay(on); }

/* ── layout: tap a part, drag it, resize or hide it. The outline is a DOM box
   over the canvas, so it can't end up in the video ── */
function _yrMove(k, change) {
  const all = _yr.pos[_yr.format] = _yr.pos[_yr.format] || {}, p = all[k] = { x: 0, y: 0, s: 1, off: false, ...all[k], ...change }, r = _yrRun.r;
  const b = r.box(k), cx = b.x + b.w / 2, cy = b.y + b.h / 2;                    // the middle stays on the card
  p.x += Math.max(0, Math.min(r.W, cx)) - cx; p.y += Math.max(0, Math.min(r.H, cy)) - cy;
  _yrSave(); r.draw(Math.floor(_yrRun.f)); _yrSelect(k);
}
function _yrSelect(k) {
  _yrRun.sel = k; const r = _yrRun.r, box = _yr$('yrSel'), b = k && r ? r.box(k) : null;
  document.querySelectorAll('#yrParts [data-part]').forEach(x => { x.classList.toggle('on', x.dataset.part === k); x.setAttribute('aria-pressed', x.dataset.part === k); });
  _yr$('yrPart').hidden = !b; box.hidden = !b || b.off || _yrRun.enc; if (!b) return;
  Object.assign(box.style, { left: b.x / r.W * 100 + '%', top: b.y / r.H * 100 + '%', width: b.w / r.W * 100 + '%', height: b.h / r.H * 100 + '%' });
  const p = (_yr.pos[_yr.format] || {})[k] || {}; _yr$('yrSize').value = Math.round((p.s || 1) * 100); _yr$('yrShow').checked = !p.off;
}
function _yrLayoutUI(m) {
  const cv = _yr$('yrCanvas'), sel = _yr$('yrSel');
  const pt = e => { const q = cv.getBoundingClientRect(); return [(e.clientX - q.left) / q.width * _yrRun.r.W, (e.clientY - q.top) / q.height * _yrRun.r.H]; };
  const hit = ([x, y]) => (['date', 'stats', 'num', 'map'].find(k => { const b = _yrRun.r.box(k); return !b.off && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }) || null);
  const drag = e => {
    const k = _yrRun.sel, from = pt(e), p = { x: 0, y: 0, ...((_yr.pos[_yr.format] || {})[k] || {}) }, snap = v => Math.abs(v) < 14 ? 0 : v;   // snaps back to its own place
    e.preventDefault(); sel.focus({ preventScroll: true }); try { sel.setPointerCapture(e.pointerId); } catch {}
    sel.onpointermove = ev => { const q = pt(ev); _yrMove(k, { x: snap(p.x + q[0] - from[0]), y: snap(p.y + q[1] - from[1]) }); };
    sel.onpointerup = sel.onpointercancel = () => { sel.onpointermove = null; };
  };
  // a mouse picks and drags in one go; touch taps first, so the page still scrolls
  cv.onpointerdown = e => { if (!_yrRun.r || _yrRun.enc || e.pointerType === 'touch') return; _yrSelect(hit(pt(e))); if (_yrRun.sel) drag(e); };
  cv.onclick = e => { if (_yrRun.r && !_yrRun.enc && e.pointerType === 'touch') _yrSelect(hit(pt(e))); };
  sel.onpointerdown = e => { if (_yrRun.enc) return; const k = hit(pt(e)); if (k && k !== _yrRun.sel && _yrRun.sel === 'map') _yrSelect(k); drag(e); };
  sel.onkeydown = e => { const s = e.shiftKey ? 40 : 8, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (!d) return; e.preventDefault();
    const p = (_yr.pos[_yr.format] || {})[_yrRun.sel] || {}; _yrMove(_yrRun.sel, { x: (p.x || 0) + d[0], y: (p.y || 0) + d[1] }); };
  m.querySelectorAll('[data-part]').forEach(b => b.onclick = () => { if (_yrRun.r) _yrSelect(_yrRun.sel === b.dataset.part ? null : b.dataset.part); });
  _yr$('yrSize').oninput = e => _yrMove(_yrRun.sel, { s: e.target.value / 100 });
  _yr$('yrShow').onchange = e => _yrMove(_yrRun.sel, { off: !e.target.checked });
  _yr$('yrReset').onclick = () => { _yr.pos[_yr.format] = {}; _yrSave(); if (_yrRun.r) { _yrRun.r.draw(Math.floor(_yrRun.f)); _yrSelect(null); } };
}
function _yrPlay(on) {
  cancelAnimationFrame(_yrRun.raf); _yrRun.playing = on; _yr$('yrPlay').textContent = on ? tr('Pause') : tr('Play');
  if (!on || !_yrRun.r) return;
  const r = _yrRun.r; _yrRun.last = 0;
  const step = now => { if (_yrRun.r !== r) return;
    _yrRun.f += _yrRun.last ? Math.min(200, now - _yrRun.last) / 1000 * YR_FPS : 0; _yrRun.last = now;
    const f = Math.min(r.frames - 1, Math.floor(_yrRun.f)); r.draw(f); _yr$('yrSeek').value = f;
    if (f >= r.frames - 1) { _yrPlay(false); return; }
    _yrRun.raf = requestAnimationFrame(step); };
  _yrRun.raf = requestAnimationFrame(step);
}
async function _yrMake() {
  if (_yrRun.enc) { _yrRun.cancel = true; return; }
  const go = _yr$('yrGo'), note = _yr$('yrNote'), link = _yr$('yrLink'), share = _yr$('yrShare'), lock = on => { ['yrOpts', 'yrPlay', 'yrSeek'].forEach(id => { _yr$(id).disabled = on; }); };
  _yrRun.enc = true; _yrRun.cancel = false; _yrPlay(false); _yrSelect(null); lock(true); link.style.display = share.style.display = 'none'; go.textContent = tr('Preparing…');
  try {
    await _yrFonts();
    const out = await yrEncode(_yr$('yrCanvas'), _yrRun.r, _yr, p => { go.textContent = trf('Making video… {0}% (tap to stop)', Math.round(p * 100)); _yr$('yrSeek').value = p * _yrRun.r.frames; });
    if (out) {
      if (_yrRun.url) URL.revokeObjectURL(_yrRun.url);
      const name = `ascent-${_yrWhole(_yr) || _yr.from + '-to-' + _yr.to}-in-routes${_yr.format === 'square' ? '-square' : ''}.mp4`, file = new File([out.blob], name, { type: 'video/mp4' });
      link.href = _yrRun.url = URL.createObjectURL(out.blob); link.download = name; link.style.display = '';
      link.textContent = tr('Download MP4') + ' (' + (out.blob.size / 1048576).toFixed(1) + ' MB)';
      if (navigator.canShare && navigator.canShare({ files: [file] })) { share.style.display = ''; share.onclick = () => navigator.share({ files: [file] }).catch(() => {}); }
      note.textContent = out.silent ? tr('This browser can’t add the music, so the video is silent.') : tr('Your video is ready.');
      link.click();
    } else note.textContent = tr('Cancelled.');
  } catch (e) { note.textContent = (e && e.message) || String(e); }
  _yrRun.enc = false; lock(false); go.textContent = tr('Make video'); _yrRun.f = _yrRun.r.frames - 1; _yr$('yrSeek').value = _yrRun.f; _yrRun.r.draw(_yrRun.f);
}
function openYearRoutes() {
  if (typeof acts === 'undefined' || !acts.length) { setStatus(tr('Load your activities first'), 'error'); return; }
  const ys = yrYears(); if (!ys.length) { setStatus(tr('No GPS routes to draw for this choice.'), 'error'); return; }
  if (_yrRun.enc) { _yrEl().classList.add('open'); return; }
  if (!_yr.from) { _yr.from = ys[0] + '-01-01'; _yr.to = ys[0] + '-12-31'; }
  _yrRun.r = null; _yrRun.sel = null;
  const m = _yrEl(); m.classList.add('open'); document.body.style.overflow = 'hidden'; _yrBuild(); _yr$('yrClose').focus({ preventScroll: true });
  _yrFonts().then(() => { if (m.classList.contains('open') && !_yrRun.playing && !_yrRun.enc && _yrRun.r) _yrRun.r.draw(_yrRun.f); });
}
function closeYearRoutes() {
  const m = _yrEl(); _yrRun.cancel = true; if (!_yrRun.enc && _yr$('yrPlay')) _yrPlay(false);
  m.classList.remove('open'); document.body.style.overflow = '';
}
