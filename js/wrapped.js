/* ── YEAR IN SPORT ───────────────────────────────────────────────────────────
   A tap-through story of one year of `acts`, drawn on 1080×1920 canvases so
   every card downloads or shares as a 9:16 PNG. Three card styles (bento
   tiles, headline outlines, poster rules) × five colour themes; numbers count
   up as a card opens. Everything is computed from the loaded activities, no
   API calls. No maps or start places: rides start at home.
   For the owner a Recap picker adds Sleep & body (the watch nights from
   sleep.js) and Both (sport + sleep, plus the ride-vs-rest-night join). */

const WRAP_THEMES = {
  volt:   { name: 'Volt',   bg: '#0c0c0e', ink: '#ffffff', sub: 'rgba(255,255,255,0.56)', hi: '#d7ff3a', tiles: ['#d7ff3a', '#ff5ea8', '#c4b5fd', '#ff6b1a', '#3d3dff'] },
  pink:   { name: 'Pink',   bg: '#ff5ea8', ink: '#111111', sub: 'rgba(17,17,17,0.62)',    hi: '#111111', tiles: ['#111111', '#ffd84d', '#ffffff', '#7c3aed', '#d7ff3a'] },
  cobalt: { name: 'Cobalt', bg: '#2d34ff', ink: '#ffffff', sub: 'rgba(255,255,255,0.66)', hi: '#d7ff3a', tiles: ['#d7ff3a', '#ffffff', '#ff5ea8', '#111111', '#7cf0c5'] },
  mint:   { name: 'Mint',   bg: '#35d06a', ink: '#0d0d0d', sub: 'rgba(0,0,0,0.58)',       hi: '#0d0d0d', tiles: ['#0d0d0d', '#ffffff', '#ffd84d', '#2d34ff', '#ff5ea8'] },
  ember:  { name: 'Ember',  bg: '#140805', ink: '#ffffff', sub: 'rgba(255,255,255,0.56)', hi: '#fc4c02', tiles: ['#fc4c02', '#ffb38a', '#ffe1cc', '#7a1f00', '#ffd84d'], ribbon: true },
};
const WRAP_STYLES = [['bento', 'Bento'], ['headline', 'Headline'], ['poster', 'Poster'], ['glass', 'Glass'], ['ring', 'Ring'], ['pop', 'Pop']];
const WRAP_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WRAP_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WRAP_EVEREST = 8849, WRAP_AGUNG = 3031, WRAP_EARTH = 40075, WRAP_NASI = 600; // m, m, km, kcal a plate

let _wrap = { year: null, deck: 'sport', style: 'bento', theme: 'volt', accent: null, format: 'story', i: 0, playing: true, timer: null, anim: null, data: null };
try { Object.assign(_wrap, JSON.parse(localStorage.getItem('wrap_prefs') || '{}')); } catch {}

/* ── the numbers ── */
function wrapYears() {
  const ys = new Set((typeof acts !== 'undefined' ? acts : []).map(a => (a.start_date_local || a.start_date || '').slice(0, 4)).filter(Boolean));
  return [...ys].sort().reverse();
}
function wrapData(year) {
  const ofYear = y => acts.filter(a => (a.start_date_local || a.start_date || '').startsWith(String(y)));
  const ya = ofYear(year), prev = ofYear(+year - 1);
  const sum = (list, k) => list.reduce((s, a) => s + (a[k] || 0), 0);
  const day = a => (a.start_date_local || a.start_date || '').slice(0, 10);
  const d = { year: +year, count: ya.length, dist: sum(ya, 'distance'), time: sum(ya, 'moving_time'), elev: sum(ya, 'total_elevation_gain'), kudos: sum(ya, 'kudos_count'), kj: sum(ya, 'kilojoules') };
  d.prev = prev.length ? { dist: sum(prev, 'distance'), time: sum(prev, 'moving_time'), elev: sum(prev, 'total_elevation_gain'), days: new Set(prev.map(day)).size } : null;
  // every day of the year: seconds active
  const y0 = Date.UTC(+year, 0, 1), nDays = (Date.UTC(+year + 1, 0, 1) - y0) / 864e5;
  d.daily = new Array(nDays).fill(0); d.firstDow = (new Date(y0).getUTCDay() + 6) % 7;   // Monday = 0
  ya.forEach(a => { const i = Math.floor((Date.parse(day(a) + 'T00:00:00Z') - y0) / 864e5); if (i >= 0 && i < nDays) d.daily[i] += a.moving_time || 0; });
  d.days = d.daily.filter(v => v > 0).length;
  // streaks: consecutive days, and consecutive Monday-weeks
  let run = 0; d.streak = 0; d.streakEnd = -1;
  d.daily.forEach((v, i) => { run = v > 0 ? run + 1 : 0; if (run > d.streak) { d.streak = run; d.streakEnd = i; } });
  const weeks = new Array(Math.ceil((nDays + d.firstDow) / 7)).fill(0); d.daily.forEach((v, i) => { if (v) weeks[Math.floor((i + d.firstDow) / 7)] = 1; });
  run = 0; d.weekStreak = 0; d.weekEnd = -1; weeks.forEach((v, i) => { run = v ? run + 1 : 0; if (run > d.weekStreak) { d.weekStreak = run; d.weekEnd = i; } });
  d.weeks = weeks; d.activeWeeks = weeks.filter(Boolean).length;
  // months and weekdays (start times are never shown)
  d.months = new Array(12).fill(0); d.monthTime = new Array(12).fill(0); d.dow = new Array(7).fill(0);
  ya.forEach(a => { const s = a.start_date_local || a.start_date || '', m = +s.slice(5, 7) - 1, dt = new Date(day(a) + 'T00:00:00Z');
    d.months[m] += a.distance || 0; d.monthTime[m] += a.moving_time || 0; d.dow[(dt.getUTCDay() + 6) % 7] += a.moving_time || 0; });
  d.bestMonth = d.monthTime.indexOf(Math.max(...d.monthTime)); d.bestDow = d.dow.indexOf(Math.max(...d.dow));
  // sports by time
  const sp = {}; ya.forEach(a => { const k = a.sport_type || a.type || 'Other'; sp[k] = sp[k] || { n: 0, time: 0, dist: 0 }; sp[k].n++; sp[k].time += a.moving_time || 0; sp[k].dist += a.distance || 0; });
  d.sports = Object.entries(sp).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.time - a.time);
  // the big days (virtual rides never count for speed)
  const top = (list, f) => list.filter(a => f(a) > 0).sort((a, b) => f(b) - f(a))[0] || null;
  const rides = ya.filter(a => typeof isRide === 'function' ? isRide(a) : /Ride/.test(a.type || ''));
  d.big = [
    ['Longest', top(ya, a => a.distance || 0), a => fmtD(a.distance)],
    ['Biggest climb', top(ya, a => a.total_elevation_gain || 0), a => fmtElev(a.total_elevation_gain)],
    ['Longest time', top(ya, a => a.moving_time || 0), a => fmtT(a.moving_time)],
    ['Fastest ride', top(rides.filter(a => (a.distance || 0) >= 20000 && (typeof realSpeed !== 'function' || realSpeed(a))), a => a.average_speed || 0), a => kmh(a.average_speed) + ' ' + speedUnit()],
    ['Most kudos', top(ya, a => a.kudos_count || 0), a => a.kudos_count + ' kudos'],
  ].filter(r => r[1]);
  // most used bike
  const g = {}; rides.forEach(a => { if (a.gear_id) g[a.gear_id] = (g[a.gear_id] || 0) + (a.distance || 0); });
  const gid = Object.keys(g).sort((a, b) => g[b] - g[a])[0], bikes = (typeof currentAthlete !== 'undefined' && currentAthlete && currentAthlete.bikes) || [];
  const bk = gid && bikes.find(b => b.id === gid); d.bike = gid ? { name: bk ? (bk.nickname || bk.name) : 'Your bike', dist: g[gid] } : null;
  // Eddington for the year's riding (km)
  const rideKm = {}; rides.forEach(a => { rideKm[day(a)] = (rideKm[day(a)] || 0) + (a.distance || 0) / 1000; });
  const kms = Object.values(rideKm).sort((a, b) => b - a); d.eddington = 0; kms.forEach((v, i) => { if (v >= i + 1) d.eddington = i + 1; });
  // athlete type, from this year's own numbers
  const rideDist = sum(rides, 'distance'), elevPerKm = rideDist ? sum(rides, 'total_elevation_gain') / (rideDist / 1000) : 0, avgRide = rides.length ? rideDist / rides.length / 1000 : 0;
  d.type = elevPerKm >= 14 ? ['Mountain Goat', Math.round(elevPerKm) + ' m of climbing for every km ridden']
    : avgRide >= 60 ? ['Diesel Engine', 'Your average ride was ' + Math.round(avgRide) + ' km']
    : d.days >= 200 ? ['Streak Machine', 'Out there ' + d.days + ' days of the year']
    : ['All-Rounder', d.sports.length + ' sports, ' + d.count + ' sessions'];
  d.name = (typeof currentAthlete !== 'undefined' && currentAthlete && [currentAthlete.firstname, currentAthlete.lastname].filter(Boolean).join(' ')) || 'Athlete';
  d.sleep = wrapSleepData(year); d.bridge = d.sleep ? _wrapBridge(year) : null;
  return d;
}

/* ── sleep & body: the owner's watch nights (loaded by sleep.js) for the same
   year. Shared cards carry durations and dates only, never bed or wake clock
   times: like ride start times, they give away a routine at home. ── */
function _wrapNights() { return (typeof _slpIsOwner === 'function' && _slpIsOwner() && typeof _slpNights !== 'undefined' && _slpNights) || []; }
const _avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const _hm = m => { const r = Math.round(m || 0); return Math.floor(r / 60) + 'h ' + String(r % 60).padStart(2, '0') + 'm'; };
const _dm = s => +s.slice(8, 10) + ' ' + WRAP_MONTHS[+s.slice(5, 7) - 1].slice(0, 3);
const _nextDay = s => { const t = new Date(s + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
function wrapSleepYears() {
  const c = {}; _wrapNights().forEach(n => { if (n.asleep >= 60) c[n.date.slice(0, 4)] = (c[n.date.slice(0, 4)] || 0) + 1; });
  return Object.keys(c).filter(y => c[y] >= 20).sort().reverse();
}
function wrapSleepData(year) {
  const ofY = y => _wrapNights().filter(n => n.date.startsWith(String(y)));
  const days = ofY(year), real = days.filter(n => n.asleep >= 60);
  if (real.length < 20) return null;
  const prev = ofY(+year - 1).filter(n => n.asleep >= 60), pos = k => days.map(n => n[k]).filter(v => v != null && v > 0);
  const s = { nights: real.length, last: real[real.length - 1].date, total: real.reduce((a, n) => a + n.asleep, 0) };
  s.avg = s.total / real.length; s.prevAvg = prev.length >= 20 ? _avg(prev.map(n => n.asleep)) : null;
  s.over7 = real.filter(n => n.asleep >= 420).length; s.under6 = real.filter(n => n.asleep < 360).length;
  // every day of the year, lit by minutes asleep (same shape as the sport dots)
  const y0 = Date.UTC(+year, 0, 1), nD = (Date.UTC(+year + 1, 0, 1) - y0) / 864e5;
  s.daily = new Array(nD).fill(0); s.firstDow = (new Date(y0).getUTCDay() + 6) % 7;
  real.forEach(n => { const i = Math.round((Date.parse(n.date + 'T00:00:00Z') - y0) / 864e5); if (i >= 0 && i < nD) s.daily[i] = n.asleep; });
  const byMonth = (list, f) => Array.from({ length: 12 }, (_, m) => { const l = list.filter(n => +n.date.slice(5, 7) === m + 1); return l.length >= 5 ? _avg(l.map(f)) : 0; });
  s.month = byMonth(real, n => n.asleep); s.bestMonth = s.month.indexOf(Math.max(...s.month));
  ['deep', 'light', 'rem', 'wake'].forEach(k => { s[k] = _avg(real.map(n => n[k] || 0)); });
  // the week: a night belongs to the evening it starts (labelled by the morning woken, Monday = 0)
  s.dow = Array.from({ length: 7 }, (_, k) => _avg(real.filter(n => (new Date(n.date + 'T00:00:00Z').getUTCDay() + 5) % 7 === k).map(n => n.asleep)) || 0);
  s.bestDow = s.dow.indexOf(Math.max(...s.dow)); s.worstDow = s.dow.indexOf(Math.min(...s.dow.filter(v => v > 0)));
  const mids = real.filter(n => n.bed != null && n.up != null).map(n => (n.bed + n.up) / 2), mm = _avg(mids);
  s.swing = mids.length ? Math.round(60 * Math.sqrt(_avg(mids.map(v => (v - mm) ** 2)))) : null;
  // stress and body, from every watch day
  const st = days.filter(n => n.stress > 0);
  s.stress = _avg(st.map(n => n.stress)); s.stressDays = st.length;
  s.stressMonth = byMonth(st, n => n.stress);
  const sm = s.stressMonth.map((v, i) => [v, i]).filter(x => x[0] > 0);
  s.calmMonth = sm.length ? sm.reduce((a, b) => b[0] < a[0] ? b : a)[1] : -1; s.tenseMonth = sm.length ? sm.reduce((a, b) => b[0] > a[0] ? b : a)[1] : -1;
  s.rhr = _avg(pos('rhr')); s.hrv = _avg(pos('hrv')); s.spo2 = _avg(pos('spo2'));
  const steps = pos('steps'); s.steps = steps.reduce((a, b) => a + b, 0); s.stepsDay = _avg(steps);
  // records
  const top = k => real.reduce((m, n) => (n[k] || 0) > (m[k] || 0) ? n : m, real[0]);
  s.longest = top('asleep'); s.deepest = top('deep');
  let best = null, run = 0, runEnd = null; s.run7 = 0;
  real.forEach((n, i) => {
    if (i >= 6 && Date.parse(n.date) - Date.parse(real[i - 6].date) === 6 * 864e5) { const a = _avg(real.slice(i - 6, i + 1).map(x => x.asleep)); if (!best || a > best.avg) best = { avg: a, from: real[i - 6].date, to: n.date }; }
    const cont = i && Date.parse(n.date) - Date.parse(real[i - 1].date) === 864e5;
    run = n.asleep >= 420 ? (cont ? run + 1 : 1) : 0; if (run > s.run7) { s.run7 = run; runEnd = n.date; }
  });
  s.best7 = best; s.run7End = runEnd;
  const naps = days.filter(n => n.nap > 0); s.naps = naps.length; s.napMin = naps.reduce((a, n) => a + n.nap, 0);
  return s;
}
// the join neither app makes on its own: the night after a ride against the night after a rest day
function _wrapBridge(year) {
  const by = new Map(_wrapNights().filter(n => n.asleep >= 60).map(n => [n.date, n])), tr = new Map();
  acts.forEach(a => { const d = (a.start_date_local || a.start_date || '').slice(0, 10); if (d.startsWith(String(year))) tr.set(d, (tr.get(d) || 0) + (a.moving_time || 0) / 60); });
  const aT = [], aR = [], aB = [];
  for (let t = Date.UTC(+year, 0, 1); t < Date.UTC(+year + 1, 0, 1); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10), n = by.get(_nextDay(d)); if (!n) continue;
    const m = tr.get(d) || 0; (m ? aT : aR).push(n); if (m >= 120) aB.push(n);
  }
  if (aT.length < 5 || aR.length < 5) return null;
  const st = l => _avg(l.filter(n => n.stress > 0).map(n => n.stress));
  return { train: _avg(aT.map(n => n.asleep)), rest: _avg(aR.map(n => n.asleep)), nT: aT.length, nR: aR.length,
           big: aB.length >= 3 ? _avg(aB.map(n => n.asleep)) : null, bigDeep: aB.length >= 3 ? _avg(aB.map(n => n.deep || 0)) : null, nB: aB.length,
           deepT: _avg(aT.map(n => n.deep || 0)), deepR: _avg(aR.map(n => n.deep || 0)), stressT: st(aT), stressR: st(aR) };
}

/* ── drawing primitives ── */
// cards are laid out in a virtual space: 1080×1920 for a story; a square is
// drawn 1920×1920 and scaled to 1080, so every card fits it unchanged
let _W = 1080, _H = 1920, _P = 70; const _T = 185, _B = 1835;
function _wrapDims() { const sq = _wrap.format === 'square'; _W = sq ? 1920 : 1080; _H = 1920; _P = sq ? 130 : 70; return sq ? 1080 / 1920 : 1; }
const _DISP = '"Bricolage Grotesque", -apple-system, "Helvetica Neue", Arial, sans-serif', _MONO = '"Geist Mono", "SF Mono", Menlo, Consolas, monospace';
// the card fonts, fetched once when Year in Sport first opens
let _wrapFontsP = null;
function _wrapFonts() {
  if (_wrapFontsP) return _wrapFontsP;
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Geist+Mono:wght@500;600&display=swap';
  document.head.appendChild(l);
  _wrapFontsP = new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 4000); })
    .then(() => Promise.all(['800 100px "Bricolage Grotesque"', '700 40px "Bricolage Grotesque"', '500 30px "Bricolage Grotesque"', '600 30px "Geist Mono"'].map(f => document.fonts.load(f).catch(() => {}))));
  return _wrapFontsP;
}
const _lum = c => { const m = /^#([0-9a-f]{6})/i.exec(c); if (!m) return 0; const v = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); return 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]; };
const _on = c => _lum(c) > 150 ? '#111111' : '#ffffff';
const _ease = p => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);
const _n = v => Math.round(v).toLocaleString('en-US');
const _pct = (a, b) => b ? Math.round((a - b) / b * 100) : null;

function _mono(c, t, x, y, sz0, col, align, ls) { const sz = Math.round(sz0 * 1.15); c.font = `600 ${sz}px ${_MONO}`; c.fillStyle = col; c.textAlign = align || 'left'; c.letterSpacing = (ls == null ? 0.12 : ls) + 'em'; c.fillText(t, x, y); c.letterSpacing = '0px'; }
function _disp(c, t, x, y, sz, col, align, maxW, wt) { let s = sz; wt = Math.min(800, wt || 800); c.font = `${wt} ${s}px ${_DISP}`; c.letterSpacing = '-0.025em';
  while (maxW && s > 20 && c.measureText(t).width > maxW) { s -= 4; c.font = `${wt} ${s}px ${_DISP}`; }
  c.fillStyle = col; c.textAlign = align || 'left'; c.fillText(t, x, y); c.letterSpacing = '0px'; return s; }
function _ribbon(c, t, p) { if (!t.ribbon) return; c.save(); c.globalAlpha = 0.9; c.strokeStyle = t.hi; c.lineCap = 'round';
  c.lineWidth = 80; const k = _W / 1080; c.beginPath(); c.moveTo(-100, 330); c.bezierCurveTo(300 * k, 200 + 40 * Math.sin(p * 3), 700 * k, 400, 1180 * k, 260); c.stroke(); c.restore(); }
function _frame(c, d, t, p, label) {
  c.fillStyle = t.bg; c.fillRect(0, 0, _W, _H); _ribbon(c, t, p);
  const st = _wrap.style;
  if (st === 'headline') { c.strokeStyle = t.ink; c.lineWidth = 5; c.beginPath(); c.roundRect(34, 110, _W - 68, _H - 160, 44); c.stroke(); }
  if (st === 'poster') { c.fillStyle = t.ink; c.fillRect(_P, _T + 34, _W - _P * 2, 10); c.fillRect(_P, _B - 66, _W - _P * 2, 4); }
  if (st === 'bento') { c.fillStyle = t.ink; c.globalAlpha = 0.06; c.beginPath(); c.roundRect(_P - 34, 330, _W - (_P - 34) * 2, 730, 40); c.fill(); c.globalAlpha = 1; }
  if (st === 'glass') { c.strokeStyle = t.ink; c.globalAlpha = 0.045; c.lineWidth = 1.5;
    for (let g = 60; g < _W; g += 60) { c.beginPath(); c.moveTo(g, 0); c.lineTo(g, _H); c.stroke(); } for (let g = 60; g < _H; g += 60) { c.beginPath(); c.moveTo(0, g); c.lineTo(_W, g); c.stroke(); } c.globalAlpha = 1; }
  if (st === 'pop') { c.save(); c.translate(_W * 0.86, _H * 0.9); c.rotate(p * 0.25); c.fillStyle = t.ink; c.globalAlpha = 0.07;
    for (let r = 0; r < 18; r++) { c.rotate(Math.PI * 2 / 18); c.beginPath(); c.moveTo(0, 0); c.lineTo(1500, -110); c.lineTo(1500, 110); c.closePath(); c.fill(); } c.restore();
    const g = c.createLinearGradient(0, 0, _W, _H * 0.6); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.45, 'rgba(255,255,255,0.10)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, _W, _H); }
  _mono(c, d.name.toUpperCase(), _P, _T, 26, t.sub); _mono(c, String(d.year), _W - _P, _T, 26, t.sub, 'right');
  c.fillStyle = t.ink; c.fillRect(_P, _B - 22, 18, 18); _mono(c, 'ascent', _P + 32, _B - 4, 24, t.ink, 'left', 0.04); _mono(c, (label || 'YEAR IN SPORT') + ' ' + d.year, _W - _P, _B - 4, 24, t.sub, 'right');
}
// a stat block in the current style: bento fills a tile, headline outlines it, poster rules it
function _fact(c, st, t, x, y, w, h, label, value, idx, sub) {
  const fill = t.tiles[idx % t.tiles.length];
  if (st === 'bento') { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, 28); c.fill();
    _mono(c, label, x + 26, y + 46, 22, _on(fill)); _disp(c, value, x + 24, y + h - (sub ? 64 : 30), Math.min(110, h * 0.5), _on(fill), 'left', w - 48); if (sub) _mono(c, sub, x + 26, y + h - 26, 20, _on(fill), 'left', 0.04); }
  else if (st === 'headline') { const lit = idx === 0; c.lineWidth = 3; c.strokeStyle = t.ink; c.fillStyle = lit ? t.tiles[0] : 'transparent';
    c.beginPath(); c.roundRect(x, y, w, h, 18); if (lit) c.fill(); c.stroke(); const ink = lit ? _on(t.tiles[0]) : t.ink;
    _mono(c, label, x + 24, y + 42, 20, lit ? ink : t.sub); _disp(c, value, x + 22, y + h - (sub ? 60 : 28), Math.min(92, h * 0.46), ink, 'left', w - 44); if (sub) _mono(c, sub, x + 24, y + h - 24, 19, lit ? ink : t.sub, 'left', 0.04); }
  else if (st === 'glass') { c.fillStyle = t.ink; c.globalAlpha = 0.07; c.beginPath(); c.roundRect(x, y, w, h, 26); c.fill(); c.globalAlpha = 0.14; c.strokeStyle = t.ink; c.lineWidth = 2; c.stroke(); c.globalAlpha = 1;
    c.fillStyle = idx ? fill : t.hi; c.beginPath(); c.arc(x + 32, y + 44, 7, 0, Math.PI * 2); c.fill();
    c.font = `500 26px ${_DISP}`; c.fillStyle = t.sub; c.textAlign = 'left'; c.fillText(label.charAt(0) + label.slice(1).toLowerCase(), x + 50, y + 53);
    _disp(c, value, x + 26, y + h - (sub ? 62 : 32), Math.min(84, h * 0.42), t.ink, 'left', w - 52, 700); if (sub) { c.font = `500 22px ${_DISP}`; c.fillStyle = t.sub; c.fillText(sub, x + 28, y + h - 26); } }
  else if (st === 'ring') { c.fillStyle = idx ? fill : t.hi; c.beginPath(); c.roundRect(x, y + 14, 8, h - 28, 4); c.fill();
    _mono(c, label, x + 30, y + 46, 22, t.sub); _disp(c, value, x + 28, y + h - (sub ? 56 : 24), Math.min(96, h * 0.5), t.ink, 'left', w - 56);
    if (sub) _mono(c, sub, x + 30, y + h - 18, 20, idx ? t.sub : (t.hi === t.ink ? t.ink : t.hi), 'left', 0.02); }
  else if (st === 'pop') { c.save(); c.translate(x + w / 2, y + h / 2); c.rotate((idx % 2 ? 1 : -1) * 0.025); c.fillStyle = fill; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, Math.min(h / 2, 70)); c.fill();
    _mono(c, label, -w / 2 + 40, -h / 2 + 52, 22, _on(fill)); _disp(c, value, -w / 2 + 38, h / 2 - (sub ? 62 : 34), Math.min(110, h * 0.5), _on(fill), 'left', w - 80); if (sub) _mono(c, sub, -w / 2 + 40, h / 2 - 28, 20, _on(fill), 'left', 0.04); c.restore(); }
  else { c.fillStyle = t.ink; c.fillRect(x, y, w, 3); _mono(c, label, x, y + h / 2 + 10, 22, t.sub);
    _disp(c, value, x + w, y + h / 2 + 30, Math.min(96, h * 0.6), t.ink, 'right', w * 0.6); if (sub && w > 600) _mono(c, sub, x, y + h / 2 + 40, 18, t.sub, 'left', 0.04); }
}
// every day of the year as a dot, Monday rows, lit by time active
function _dots(c, d, t, x, y, w, h, p, mark) {
  const cols = Math.ceil((d.daily.length + d.firstDow) / 7), cell = Math.min(w / cols, h / 7), r = cell * 0.36, mx = Math.max(...d.daily) || 1, shown = Math.floor(d.daily.length * _ease(p));
  for (let i = -d.firstDow; i < d.daily.length; i++) { const k = i + d.firstDow, cx = x + Math.floor(k / 7) * cell + cell / 2, cy = y + (k % 7) * cell + cell / 2;
    if (i < 0) continue; const v = i < shown ? d.daily[i] : 0, hot = mark && mark(i);
    c.fillStyle = v ? (hot ? t.ink : t.hi) : t.sub; c.globalAlpha = v ? 0.35 + 0.65 * Math.min(1, v / mx * 1.6) : 0.18;
    const st = _wrap.style; c.beginPath();
    if (st === 'glass' || st === 'ring' || st === 'pop') c.arc(cx, cy, r, 0, Math.PI * 2); else c.roundRect(cx - r, cy - r, r * 2, r * 2, st === 'poster' ? 0 : r * 0.35);
    if (st === 'headline' && !v) { c.lineWidth = 1.5; c.strokeStyle = t.sub; c.stroke(); } else c.fill(); }
  c.globalAlpha = 1;
}
// one pill per week of the year, the longest weekly streak lit
function _weeks(c, d, t, x, y, w, p) {
  const n = d.weeks.length, per = Math.ceil(n / 4), cw = w / per, s0 = d.weekEnd - d.weekStreak + 1, shown = n * _ease(p);
  d.weeks.forEach((v, i) => { const cx = x + (i % per) * cw, cy = y + Math.floor(i / per) * 100, hot = i >= s0 && i <= d.weekEnd;
    c.globalAlpha = i < shown ? (v ? 1 : 0.18) : 0.1; c.fillStyle = hot ? (t.hi === t.ink ? t.tiles[1] : t.hi) : v ? t.ink : t.sub;
    c.beginPath(); c.roundRect(cx + cw * 0.12, cy, cw * 0.76, 76, cw * 0.3); c.fill(); });
  c.globalAlpha = 1;
}
function _bars(c, t, x, y, w, h, vals, hiIdx, labels, p, round) {
  const n = vals.length, gap = w / n * 0.22, bw = (w - gap * (n - 1)) / n, mx = Math.max(...vals) || 1;
  const st = _wrap.style, hc = t.hi === t.ink ? t.tiles[1] : t.hi;
  vals.forEach((v, i) => { const bh = Math.max(6, v / mx * h * _ease(p - i * 0.03)), bx = x + i * (bw + gap), on = i === hiIdx, top = y + h - bh;
    c.globalAlpha = on ? 1 : 0.55; c.fillStyle = on ? (st === 'pop' ? t.ink : hc) : t.sub;
    if (st === 'headline') { c.lineWidth = 4; c.strokeStyle = on ? t.ink : t.sub; c.beginPath(); c.roundRect(bx + 2, top + 2, bw - 4, Math.max(4, bh - 4), 10); if (on) { c.fillStyle = hc; c.fill(); } c.stroke(); }
    else if (st === 'poster') { const lw = Math.max(4, bw * 0.18); c.fillRect(bx + bw / 2 - lw / 2, top, lw, bh); c.beginPath(); c.arc(bx + bw / 2, top, Math.min(bw * 0.42, 18), 0, Math.PI * 2); c.fill(); }
    else if (st === 'glass') { const g = c.createLinearGradient(0, top, 0, y + h); g.addColorStop(0, on ? hc : t.ink); g.addColorStop(1, 'rgba(255,255,255,0)'); c.globalAlpha = on ? 1 : 0.25; c.fillStyle = g; c.beginPath(); c.roundRect(bx, top, bw, bh, [12, 12, 0, 0]); c.fill(); }
    else if (st === 'ring') { const r = Math.min(bw / 2, 14), n = Math.max(1, Math.round(bh / (r * 2.4))); for (let k = 0; k < n; k++) { c.beginPath(); c.arc(bx + bw / 2, y + h - r - k * r * 2.4, r, 0, Math.PI * 2); c.fill(); } }
    else if (st === 'pop') { c.fillStyle = on ? t.ink : t.tiles[(i + 1) % t.tiles.length]; c.globalAlpha = on ? 1 : 0.85; c.beginPath(); c.roundRect(bx, top, bw, bh, bw / 2); c.fill(); }
    else { c.beginPath(); c.roundRect(bx, top, bw, bh, round == null ? Math.min(14, bw / 2) : round); c.fill(); }
    c.globalAlpha = 1;
    if (labels) _mono(c, labels[i], bx + bw / 2, y + h + 40, 22, i === hiIdx ? t.ink : t.sub, 'center', 0); });
}
function _vs(c, t, x, y, now, before, label) { const v = _pct(now, before); if (v == null) return;
  const txt = (v >= 0 ? '▲ ' : '▼ ') + Math.abs(v) + '% vs ' + label; c.font = `600 ${Math.round(30 * 1.15)}px ${_MONO}`; const w = c.measureText(txt).width + 44;
  c.fillStyle = t.ink; c.beginPath(); c.roundRect(x, y - 40, w, 58, 29); c.fill(); _mono(c, txt, x + 22, y, 30, t.bg, 'left', 0); }

/* ── the cards: each draws itself at animation progress p (0 → 1) ── */
const WRAP_SLIDES = [
  // 1 · intro
  (c, d, t, st, p) => { _frame(c, d, t, p);
    _mono(c, 'YOUR YEAR IN SPORT', _P, 420, 30, t.sub);
    _disp(c, String(d.year), _P - 10, 720, 360, t.ink);
    _disp(c, _n(d.days * _ease(p)) + ' days', _P, 900, 120, t.hi === t.ink ? t.ink : t.hi, 'left', _W - _P * 2);
    _mono(c, 'out there · ' + _n(d.count) + ' sessions', _P, 975, 34, t.sub, 'left', 0.04);
    _dots(c, d, t, _P, 1180, _W - _P * 2, 420, p);
    _mono(c, 'EVERY DAY OF ' + d.year, _P, 1660, 22, t.sub); },
  // 2 · distance
  (c, d, t, st, p) => { _frame(c, d, t, p); const km = d.dist / 1000;
    _mono(c, 'YOU COVERED', _P, 420, 30, t.sub);
    _disp(c, _n(km * _ease(p)), _P - 6, 700, 300, t.ink, 'left', _W - _P * 2); _disp(c, 'kilometres', _P, 830, 90, t.hi === t.ink ? t.sub : t.hi);
    if (d.prev) _vs(c, t, _P, 925, d.dist, d.prev.dist, d.year - 1);
    _mono(c, '≈ ' + (km / WRAP_EARTH * 100).toFixed(1) + '% of the way around the Earth', _P, 1010, 32, t.sub, 'left', 0.02);
    _bars(c, t, _P, 1220, _W - _P * 2, 380, d.months, d.months.indexOf(Math.max(...d.months)), WRAP_MONTHS.map(m => m[0]), p);
    _mono(c, 'DISTANCE BY MONTH', _P, 1180, 22, t.sub); },
  // 3 · time, split by sport
  (c, d, t, st, p) => { _frame(c, d, t, p); const hrs = d.time / 3600;
    _mono(c, 'YOU SPENT', _P, 420, 30, t.sub);
    _disp(c, _n(hrs * _ease(p)), _P - 6, 700, 300, t.ink); _disp(c, 'hours moving', _P, 830, 90, t.hi === t.ink ? t.sub : t.hi);
    if (d.prev) _vs(c, t, _P, 925, d.time, d.prev.time, d.year - 1);
    _mono(c, "that's " + (hrs / 24).toFixed(1) + ' full days, non-stop', _P, 1010, 32, t.sub, 'left', 0.02);
    const sp = d.sports.slice(0, 5), tot = d.time || 1; let x = _P; const bw = _W - _P * 2;
    sp.forEach((s, i) => { const w = bw * s.time / tot * _ease(p); c.fillStyle = t.tiles[i % t.tiles.length]; c.beginPath(); c.roundRect(x, 1240, Math.max(4, w - 6), 110, 18); c.fill(); x += w; });
    sp.forEach((s, i) => { const y = 1440 + i * 74; c.fillStyle = t.tiles[i % t.tiles.length]; c.beginPath(); c.roundRect(_P, y - 30, 34, 34, 8); c.fill();
      _disp(c, s.k.replace(/([a-z])([A-Z])/g, '$1 $2'), _P + 56, y, 44, t.ink, 'left', 560, 800); _mono(c, Math.round(s.time / tot * 100) + '%  ·  ' + _n(s.time / 3600) + ' h', _W - _P, y - 2, 26, t.sub, 'right', 0); }); },
  // 4 · climbing
  (c, d, t, st, p) => { _frame(c, d, t, p); const ev = d.elev / WRAP_EVEREST;
    _mono(c, 'YOU CLIMBED', _P, 420, 30, t.sub);
    _disp(c, _n(d.elev * _ease(p)), _P - 6, 700, 280, t.ink, 'left', _W - _P * 2); _disp(c, 'metres up', _P, 830, 90, t.hi === t.ink ? t.sub : t.hi);
    if (d.prev) _vs(c, t, _P, 925, d.elev, d.prev.elev, d.year - 1);
    _mono(c, '= ' + ev.toFixed(1) + ' × Everest  ·  ' + (d.elev / WRAP_AGUNG).toFixed(1) + ' × Mt Agung', _P, 1010, 32, t.sub, 'left', 0.02);
    // one peak per Everest, the last one partial
    const n = Math.min(24, Math.ceil(ev)), per = Math.min(12, n), pw = (_W - _P * 2) / per, ph = 200;
    for (let i = 0; i < n; i++) { const row = Math.floor(i / per), col = i % per, f = i < Math.floor(ev) ? 1 : ev % 1 || 1, k = _ease(p * 1.6 - i * 0.04);
      const x0 = _P + col * pw, base = 1420 + row * (ph + 60), hgt = ph * f * k;
      c.fillStyle = i % 2 ? t.tiles[1 % t.tiles.length] : t.hi; c.beginPath(); c.moveTo(x0, base); c.lineTo(x0 + pw / 2, base - hgt); c.lineTo(x0 + pw, base); c.closePath(); c.fill(); }
    _mono(c, 'EACH PEAK = ONE EVEREST (8,849 M)', _P, 1720, 22, t.sub); },
  // 5 · best month
  (c, d, t, st, p) => { _frame(c, d, t, p);
    _mono(c, 'YOUR BIGGEST MONTH', _P, 420, 30, t.sub);
    _disp(c, WRAP_MONTHS[d.bestMonth], _P - 6, 640, 220, t.ink, 'left', _W - _P * 2);
    _mono(c, fmtT(d.monthTime[d.bestMonth]) + ' moving · ' + fmtD(d.months[d.bestMonth]), _P, 730, 32, t.sub, 'left', 0.02);
    _bars(c, t, _P, 900, _W - _P * 2, 680, d.monthTime, d.bestMonth, WRAP_MONTHS.map(m => m.slice(0, 3)), p); },
  // 6 · rhythm: weekday and start hour
  (c, d, t, st, p) => { _frame(c, d, t, p);
    _mono(c, 'YOUR DAY', _P, 420, 30, t.sub); _disp(c, WRAP_DAYS[d.bestDow] + 's', _P - 6, 620, 200, t.ink, 'left', _W - _P * 2);
    _bars(c, t, _P, 720, _W - _P * 2, 300, d.dow, d.bestDow, WRAP_DAYS.map(x => x.slice(0, 3)), p);
    // weekend against weekday share of the time moving
    const wk = d.dow[5] + d.dow[6], all = d.dow.reduce((a, b) => a + b, 0) || 1, ws = wk / all, hc = t.hi === t.ink ? t.tiles[1] : t.hi;
    _mono(c, 'WEEKENDS', _P, 1200, 30, t.sub); _disp(c, Math.round(ws * 100 * _ease(p)) + '%', _P - 6, 1380, 180, hc);
    _mono(c, 'of your time moving was at the weekend', _P, 1440, 30, t.sub, 'left', 0.02);
    const bw = (_W - _P * 2) * _ease(p); c.fillStyle = hc; c.beginPath(); c.roundRect(_P, 1500, Math.max(8, bw * ws), 90, 22); c.fill();
    c.fillStyle = t.sub; c.globalAlpha = 0.5; c.beginPath(); c.roundRect(_P + bw * ws + 8, 1500, Math.max(8, bw * (1 - ws) - 8), 90, 22); c.fill(); c.globalAlpha = 1;
    _mono(c, 'SAT + SUN', _P, 1640, 22, t.ink); _mono(c, 'MON – FRI', _W - _P, 1640, 22, t.sub, 'right'); },
  // 7 · streaks
  (c, d, t, st, p) => { _frame(c, d, t, p);
    _mono(c, 'LONGEST WEEKLY STREAK', _P, 420, 30, t.sub); _disp(c, _n(d.weekStreak * _ease(p)), _P - 6, 720, 300, t.ink); _disp(c, d.weekStreak === 1 ? 'week in a row' : 'weeks in a row', _P, 850, 80, t.hi === t.ink ? t.sub : t.hi);
    _mono(c, d.weekStreak >= 8 ? 'Rest weeks? Not this year.' : 'Every week counts. Keep it going.', _P, 930, 32, t.sub, 'left', 0.02);
    _weeks(c, d, t, _P, 1010, _W - _P * 2, p);
    _fact(c, st, t, _P, 1460, (_W - _P * 2 - 24) / 2, 220, 'ACTIVE WEEKS', d.activeWeeks + '/' + d.weeks.length, 1);
    _fact(c, st, t, _P + (_W - _P * 2 + 24) / 2, 1460, (_W - _P * 2 - 24) / 2, 220, 'DAYS IN A ROW', _n(d.streak), 2); },
  // 8 · top achievements
  (c, d, t, st, p) => { _frame(c, d, t, p);
    _mono(c, 'TOP ACHIEVEMENTS', _P, 420, 30, t.sub); _disp(c, 'Your big days', _P - 6, 560, 130, t.ink, 'left', _W - _P * 2);
    d.big.forEach(([lbl, a, val], i) => { const y = 700 + i * 200, k = _ease(p * 2 - i * 0.15); c.globalAlpha = k;
      c.fillStyle = t.sub; c.fillRect(_P, y, _W - _P * 2, 2);
      _disp(c, '#' + (i + 1), _P, y + 110, 70, i ? t.ink : (t.hi === t.ink ? t.ink : t.hi));
      _mono(c, lbl.toUpperCase(), _P + 150, y + 62, 22, t.sub); _disp(c, (a.name || 'Activity'), _P + 150, y + 130, 46, t.ink, 'left', 470, 700);
      _disp(c, val(a), _W - _P, y + 120, 64, t.ink, 'right', 330); c.globalAlpha = 1; }); },
  // 9 · bike, kudos, energy
  (c, d, t, st, p) => { _frame(c, d, t, p);
    _mono(c, 'THE EXTRAS', _P, 420, 30, t.sub); _disp(c, 'Ride or die', _P - 6, 560, 130, t.ink);
    const w = _W - _P * 2, half = (w - 24) / 2;
    if (d.bike) _fact(c, st, t, _P, 640, w, 300, 'MOST RIDDEN BIKE', d.bike.name, 0, fmtD(d.bike.dist * _ease(p)) + ' this year');
    _fact(c, st, t, _P, 970, half, 300, 'KUDOS', _n(d.kudos * _ease(p)), 1, 'from your people');
    _fact(c, st, t, _P + half + 24, 970, half, 300, 'EDDINGTON', String(d.eddington), 2, d.eddington + ' days of ' + d.eddington + '+ km');
    if (d.kj) _fact(c, st, t, _P, 1300, w, 300, 'ENERGY OUT', _n(d.kj * _ease(p)) + ' kJ', 3, '≈ ' + _n(d.kj / WRAP_NASI) + ' plates of nasi goreng'); },
  // 10 · athlete type
  (c, d, t, st, p) => { _frame(c, d, t, p);
    _mono(c, 'THIS YEAR YOU WERE A', _P, 620, 30, t.sub);
    c.save(); c.globalAlpha = _ease(p * 1.4); _disp(c, d.type[0], _P - 6, 860, 190, t.hi === t.ink ? t.ink : t.hi, 'left', _W - _P * 2); c.restore();
    _mono(c, d.type[1], _P, 960, 32, t.ink, 'left', 0.02);
    const big = Math.round(220 + 40 * Math.sin(p * Math.PI));
    c.globalAlpha = 0.12; _disp(c, String(d.year), _W / 2, 1640, big * 2, t.ink, 'center', _W - _P); c.globalAlpha = 1; },
  // 11 · the share card, in the chosen style
  (c, d, t, st, p) => wrapSummary(c, d, t, st, p),
];

function wrapSummary(c, d, t, st, p) {
  _frame(c, d, t, p); const w = _W - _P * 2, x = _P, k = _ease(p);
  if (st === 'headline') {
    _disp(c, 'This year I moved', _P, 400, 64, t.ink, 'left', w, 800);
    _disp(c, _n(d.dist / 1000 * k), _P - 8, 640, 260, t.hi === t.ink ? t.ink : t.hi, 'left', w);
    _disp(c, 'km. ' + _n(d.days) + ' days out there.', _P, 740, 70, t.ink, 'left', w, 800);
    const h2 = (w - 24) / 2;
    [['WEEK STREAK', d.weekStreak + ' weeks'], ['CLIMBED', _n(d.elev) + ' m'], ['BEST MONTH', WRAP_MONTHS[d.bestMonth]], ['BEST DAY', WRAP_DAYS[d.bestDow]], ['HOURS', _n(d.time / 3600)], ['ATHLETE TYPE', d.type[0]]]
      .forEach(([l, v], i) => _fact(c, st, t, x + (i % 2) * (h2 + 24), 830 + Math.floor(i / 2) * 210, h2, 186, l, v, i === 0 ? 0 : i));
    _dots(c, d, t, x, 1500, w, 230, 1);
  } else if (st === 'poster') {
    _disp(c, 'My ' + d.year, _P, 400, 120, t.ink);
    _dots(c, d, t, x, 460, w, 190, 1);
    _mono(c, 'TOP SPORTS', x, 730, 22, t.sub); _mono(c, 'PEAK MOMENTS', x + w / 2, 730, 22, t.sub);
    d.sports.slice(0, 4).forEach((s, i) => { _mono(c, String(i + 1), x, 790 + i * 56, 24, t.sub, 'left', 0); _disp(c, s.k.replace(/([a-z])([A-Z])/g, '$1 $2'), x + 34, 792 + i * 56, 40, t.ink, 'left', w / 2 - 50, 800); });
    _disp(c, WRAP_MONTHS[d.bestMonth], x + w / 2, 792, 40, t.ink, 'left', w / 2, 800); _mono(c, 'Best month', x + w / 2, 832, 22, t.sub, 'left', 0);
    _disp(c, WRAP_DAYS[d.bestDow] + 's', x + w / 2, 900, 40, t.ink, 'left', w / 2, 800); _mono(c, 'Best day', x + w / 2, 940, 22, t.sub, 'left', 0);
    [['KILOMETRES', _n(d.dist / 1000 * k)], ['HOURS', _n(d.time / 3600 * k)], ['METRES CLIMBED', _n(d.elev * k)], ['WEEK STREAK', _n(d.weekStreak)]]
      .forEach(([l, v], i) => _fact(c, st, t, x, 1060 + i * 170, w, 170, l, v, i));
  } else if (st === 'glass') {
    _disp(c, 'My ' + d.year, _P, 380, 110, t.ink, 'left', w, 700); c.font = `500 34px ${_DISP}`; c.fillStyle = t.sub; c.textAlign = 'left'; c.fillText(d.year + ' Year in Sport · ' + d.type[0], _P, 440);
    c.fillStyle = t.ink; c.globalAlpha = 0.07; c.beginPath(); c.roundRect(x, 490, w, 300, 26); c.fill(); c.globalAlpha = 1;
    _dots(c, d, t, x + 26, 515, w - 52, 210, p); c.font = `500 24px ${_DISP}`; c.fillStyle = t.sub; c.fillText(d.days + ' active days in ' + d.year, x + 28, 765);
    const hw = (w - 24) / 2, top = d.sports[0] ? d.sports[0].k.replace(/([a-z])([A-Z])/g, '$1 $2') : '–';
    [['WEEK STREAK', d.weekStreak + ' weeks'], ['KILOMETRES', _n(d.dist / 1000 * k)], ['HOURS MOVING', _n(d.time / 3600 * k)], ['CLIMBED', _n(d.elev * k) + ' m'],
     ['BEST MONTH', WRAP_MONTHS[d.bestMonth]], ['BEST DAY', WRAP_DAYS[d.bestDow]], ['TOP SPORT', top], ['ATHLETE TYPE', d.type[0]]]
      .forEach(([l, v], i) => _fact(c, st, t, x + (i % 2) * (hw + 24), 820 + Math.floor(i / 2) * 230, hw, 206, l, v, i));
  } else if (st === 'ring') {
    // Strava's weekly-streak ring: arc = share of the year's weeks active
    const cx = _W / 2, cy = 720, R = 250, frac = d.activeWeeks / d.weeks.length * k, hc = t.hi === t.ink ? t.tiles[1] : t.hi;
    c.lineCap = 'round'; c.lineWidth = 46; c.strokeStyle = t.sub; c.globalAlpha = 0.25; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
    c.strokeStyle = hc; c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); c.stroke();
    _mono(c, 'LONGEST WEEKLY STREAK', cx, 420, 24, t.sub, 'center'); _disp(c, _n(d.weekStreak * k), cx, cy + 70, 210, t.ink, 'center', R * 1.5); _mono(c, 'WEEKS', cx, cy + 130, 30, t.sub, 'center');
    _mono(c, d.activeWeeks + ' of ' + d.weeks.length + ' weeks active', cx, cy + R + 90, 30, t.ink, 'center', 0.04);
    const rows = [['TOTAL DAYS ACTIVE', _n(d.days), d.prev && d.prev.days], ['TOTAL DISTANCE', fmtD(d.dist), d.prev && d.prev.dist, d.dist], ['TOTAL TIME', _n(d.time / 3600) + ' hrs', d.prev && d.prev.time, d.time], ['TOTAL ELEVATION', _n(d.elev) + ' m', d.prev && d.prev.elev, d.elev]];
    rows.forEach(([l, v, before, now], i) => { const pc = before ? _pct(now == null ? d.days : now, before) : null;
      _fact(c, st, t, x + (i % 2) * (w / 2 + 12), 1130 + Math.floor(i / 2) * 290, w / 2 - 12, 250, l, v, i, pc == null ? '' : (pc >= 0 ? '▲ ' : '▼ ') + Math.abs(pc) + '% vs ' + (d.year - 1)); });
  } else if (st === 'pop') {
    // unwrapped-style: a line of copy, one huge number, then ranked pills
    _disp(c, 'Breaks?', _P, 380, 64, t.ink, 'left', w, 800); _disp(c, "Where we're going we don't need breaks.", _P, 450, 46, t.ink, 'left', w, 700);
    _disp(c, _n(d.weekStreak * k), _P - 8, 690, 230, t.hi === t.ink ? t.ink : t.hi); c.font = `800 230px ${_DISP}`; c.letterSpacing = '-0.025em'; const nw = c.measureText(_n(d.weekStreak)).width; c.letterSpacing = '0px';
    _disp(c, 'weeks', _P + nw + 10, 690, 80, t.ink, 'left', w - nw, 800); _mono(c, 'IN A ROW, ACTIVE EVERY WEEK', _P, 750, 26, t.ink);
    _mono(c, 'MY TOP SPORTS', _P, 850, 24, t.ink);
    const sp = d.sports.slice(0, 4), tot = d.time || 1;
    sp.forEach((s, i) => { const pw = w * (1 - i * 0.14) * _ease(p * 1.5 - i * 0.12), yy = 880 + i * 130, fill = t.tiles[(i + 1) % t.tiles.length];
      c.fillStyle = fill; c.beginPath(); c.roundRect(x, yy, Math.max(140, pw), 110, 55); c.fill();
      _disp(c, '#' + (i + 1) + ' ' + s.k.replace(/([a-z])([A-Z])/g, '$1 $2'), x + 40, yy + 72, 48, _on(fill), 'left', Math.max(100, pw - 200), 800);
      _mono(c, Math.round(s.time / tot * 100) + '%', x + Math.max(140, pw) - 36, yy + 68, 26, _on(fill), 'right', 0); });
    const hw = (w - 24) / 2;
    _fact(c, st, t, x, 1440, hw, 250, 'KILOMETRES', _n(d.dist / 1000 * k), 0);
    _fact(c, st, t, x + hw + 24, 1440, hw, 250, 'CLIMBED', _n(d.elev / 1000 * k) + 'k m', 1);
  } else {
    const hw = (w - 24) / 2, tw = (w - 48) / 3;
    _disp(c, 'My ' + d.year, _P, 390, 120, t.ink); _mono(c, d.type[0].toUpperCase(), _W - _P, 380, 24, t.sub, 'right');
    _fact(c, st, t, x, 450, hw, 330, 'KILOMETRES', _n(d.dist / 1000 * k), 0);
    _fact(c, st, t, x + hw + 24, 450, hw, 330, 'WEEK STREAK', _n(d.weekStreak), 1, 'weeks in a row');
    _fact(c, st, t, x, 804, tw, 250, 'BEST MONTH', WRAP_MONTHS[d.bestMonth].slice(0, 3), 2);
    _fact(c, st, t, x + tw + 24, 804, tw, 250, 'BEST DAY', WRAP_DAYS[d.bestDow].slice(0, 3), 3);
    _fact(c, st, t, x + (tw + 24) * 2, 804, tw, 250, 'CLIMBED', _n(d.elev / 1000) + 'k', 4, 'metres');
    // sports share as one bar
    _mono(c, 'SPORTS', x, 1120, 22, t.sub); let bx = x; const tot = d.time || 1;
    d.sports.slice(0, 5).forEach((s, i) => { const sw = w * s.time / tot; c.fillStyle = t.tiles[i % t.tiles.length]; c.beginPath(); c.roundRect(bx, 1140, Math.max(4, sw - 6), 34, 8); c.fill(); bx += sw; });
    _mono(c, d.sports.slice(0, 4).map(s => s.k + ' ' + Math.round(s.time / tot * 100) + '%').join('  ·  '), x, 1214, 20, t.sub, 'left', 0);
    c.lineWidth = 3; c.strokeStyle = t.ink; c.beginPath(); c.roundRect(x, 1260, w, 110, 22); c.stroke();
    _mono(c, 'HOURS MOVING', x + 28, 1325, 22, t.sub); _disp(c, _n(d.time / 3600 * k), x + w - 28, 1345, 70, t.ink, 'right');
    _dots(c, d, t, x, 1420, w, 300, 1);
  }
}

/* ── the sleep & body cards, then the two that join both years ── */
const _hiC = t => t.hi === t.ink ? t.ink : t.hi, _hiS = t => t.hi === t.ink ? t.sub : t.hi;
const _or = (v, f) => v == null || isNaN(v) ? '–' : f(v);
// a block of stats between y0 and y1: two columns of tiles, or full-width rules for poster
function _grid(c, st, t, items, y0, y1) {
  const w = _W - _P * 2, hw = (w - 24) / 2, poster = st === 'poster', rows = poster ? items.length : Math.ceil(items.length / 2), rh = (y1 - y0) / rows;
  items.forEach(([l, v], i) => poster ? _fact(c, st, t, _P, y0 + i * rh, w, rh, l, v, i) : _fact(c, st, t, _P + (i % 2) * (hw + 24), y0 + Math.floor(i / 2) * rh, hw, rh - 24, l, v, i));
}
const WRAP_SLEEP = [
  // 1 · intro
  (c, d, t, st, p) => { const s = d.sleep; _frame(c, d, t, p, 'YEAR IN SLEEP');
    _mono(c, 'YOUR YEAR IN SLEEP', _P, 420, 30, t.sub);
    _disp(c, String(d.year), _P - 10, 720, 360, t.ink);
    _disp(c, _n(s.total / 60 * _ease(p)) + ' hours', _P, 900, 120, _hiC(t), 'left', _W - _P * 2);
    _mono(c, 'asleep · ' + _n(s.nights) + ' nights tracked', _P, 975, 34, t.sub, 'left', 0.04);
    _dots(c, s, t, _P, 1180, _W - _P * 2, 420, p);
    _mono(c, 'EVERY NIGHT OF ' + d.year + ' · BRIGHTER = LONGER', _P, 1660, 22, t.sub); },
  // 2 · the average night
  (c, d, t, st, p) => { const s = d.sleep; _frame(c, d, t, p, 'YEAR IN SLEEP');
    _mono(c, 'YOUR AVERAGE NIGHT', _P, 420, 30, t.sub);
    _disp(c, _hm(s.avg * _ease(p)), _P - 6, 680, 240, t.ink, 'left', _W - _P * 2); _disp(c, 'asleep a night', _P, 810, 90, _hiS(t));
    if (s.prevAvg && Math.abs(_pct(s.avg, s.prevAvg)) >= 1) _vs(c, t, _P, 905, s.avg, s.prevAvg, d.year - 1);
    _mono(c, Math.round(s.over7 / s.nights * 100) + '% of nights 7h+  ·  ' + Math.round(s.under6 / s.nights * 100) + '% under 6h', _P, 1000, 32, t.sub, 'left', 0.02);
    _bars(c, t, _P, 1220, _W - _P * 2, 380, s.month, s.bestMonth, WRAP_MONTHS.map(m => m[0]), p);
    _mono(c, 'SLEEP BY MONTH · BEST: ' + WRAP_MONTHS[s.bestMonth].toUpperCase(), _P, 1180, 22, t.sub); },
  // 3 · stages
  (c, d, t, st, p) => { const s = d.sleep; _frame(c, d, t, p, 'YEAR IN SLEEP');
    _mono(c, 'HOW YOUR NIGHT DIVIDES', _P, 420, 30, t.sub);
    _disp(c, _n(s.deep * _ease(p)) + ' min', _P - 6, 680, 240, t.ink, 'left', _W - _P * 2); _disp(c, 'of deep sleep a night', _P, 810, 80, _hiS(t), 'left', _W - _P * 2);
    _mono(c, _n(s.deep / (s.deep + s.light + s.rem) * 100) + '% of your sleep, when the body repairs', _P, 900, 28, t.sub, 'left', 0.02);
    const parts = [['Deep', s.deep], ['REM', s.rem], ['Light', s.light], ['Awake', s.wake]], tot = parts.reduce((a, x) => a + x[1], 0) || 1, bw = _W - _P * 2; let x = _P;
    parts.forEach(([, v], i) => { const w = bw * v / tot * _ease(p); c.fillStyle = t.tiles[i % t.tiles.length]; c.beginPath(); c.roundRect(x, 1110, Math.max(4, w - 6), 110, 18); c.fill(); x += w; });
    parts.forEach(([k, v], i) => { const y = 1340 + i * 90; c.fillStyle = t.tiles[i % t.tiles.length]; c.beginPath(); c.roundRect(_P, y - 30, 34, 34, 8); c.fill();
      _disp(c, k, _P + 56, y, 48, t.ink, 'left', 400, 800); _mono(c, Math.round(v / tot * 100) + '%  ·  ' + _n(v) + ' min', _W - _P, y - 2, 28, t.sub, 'right', 0); }); },
  // 4 · the week of sleep (durations only, never bed or wake times)
  (c, d, t, st, p) => { const s = d.sleep; _frame(c, d, t, p, 'YEAR IN SLEEP');
    _mono(c, 'YOUR BEST NIGHT OF THE WEEK', _P, 420, 30, t.sub); _disp(c, WRAP_DAYS[s.bestDow] + 's', _P - 6, 620, 200, t.ink, 'left', _W - _P * 2);
    _mono(c, _hm(s.dow[s.bestDow]) + ' on a ' + WRAP_DAYS[s.bestDow] + ' night · ' + _hm(s.dow[s.worstDow]) + ' on a ' + WRAP_DAYS[s.worstDow], _P, 700, 28, t.sub, 'left', 0.02);
    _bars(c, t, _P, 790, _W - _P * 2, 300, s.dow, s.bestDow, WRAP_DAYS.map(x => x.slice(0, 3)), p);
    const half = (_W - _P * 2 - 24) / 2;
    _fact(c, st, t, _P, 1250, half, 260, '7H+ NIGHTS', _n(s.over7), 0, Math.round(s.over7 / s.nights * 100) + '% of the year');
    _fact(c, st, t, _P + half + 24, 1250, half, 260, 'TIMING SWING', s.swing == null ? '–' : '±' + s.swing + ' min', 1, 'night to night'); },
  // 5 · stress
  (c, d, t, st, p) => { const s = d.sleep; _frame(c, d, t, p, 'YEAR IN SLEEP');
    _mono(c, 'YOUR STRESS', _P, 420, 30, t.sub);
    _disp(c, _or(s.stress, v => _n(v * _ease(p))), _P - 6, 720, 300, t.ink); _disp(c, 'average stress score', _P, 840, 80, _hiS(t), 'left', _W - _P * 2);
    _mono(c, _n(s.stressDays) + ' days measured · out of 100, under 30 is relaxed', _P, 930, 28, t.sub, 'left', 0.02);
    if (s.calmMonth >= 0) {
      _bars(c, t, _P, 1170, _W - _P * 2, 380, s.stressMonth, s.calmMonth, WRAP_MONTHS.map(m => m[0]), p);
      _mono(c, 'STRESS BY MONTH · CALMEST LIT', _P, 1130, 22, t.sub);
      _mono(c, 'Calmest: ' + WRAP_MONTHS[s.calmMonth] + '  ·  Most stressed: ' + WRAP_MONTHS[s.tenseMonth], _P, 1690, 28, t.ink, 'left', 0.02); } },
  // 6 · heart and body
  (c, d, t, st, p) => { const s = d.sleep; _frame(c, d, t, p, 'YEAR IN SLEEP');
    _mono(c, 'YOUR BODY', _P, 420, 30, t.sub); _disp(c, 'Under the hood', _P - 6, 560, 130, t.ink, 'left', _W - _P * 2);
    const w = _W - _P * 2, half = (w - 24) / 2;
    _fact(c, st, t, _P, 640, half, 300, 'RESTING HR', _or(s.rhr, v => Math.round(v) + ' bpm'), 0, 'average morning');
    _fact(c, st, t, _P + half + 24, 640, half, 300, 'HRV', _or(s.hrv, v => Math.round(v) + ' ms'), 1, 'heart rate variability');
    _fact(c, st, t, _P, 970, half, 300, 'BLOOD OXYGEN', _or(s.spo2, v => v.toFixed(1) + '%'), 2, 'average SpO2');
    _fact(c, st, t, _P + half + 24, 970, half, 300, 'NAPS', _n(s.naps), 3, _n(s.napMin / 60) + ' h of daytime sleep');
    if (s.steps) _fact(c, st, t, _P, 1300, w, 300, 'STEPS', _n(s.steps * _ease(p)), 4, _n(s.stepsDay) + ' a day on the watch'); },
  // 7 · records
  (c, d, t, st, p) => { const s = d.sleep; _frame(c, d, t, p, 'YEAR IN SLEEP');
    _mono(c, 'SLEEP RECORDS', _P, 420, 30, t.sub); _disp(c, 'Your big nights', _P - 6, 560, 130, t.ink, 'left', _W - _P * 2);
    const rows = [['Longest night', _dm(s.longest.date), _hm(s.longest.asleep)], ['Most deep sleep', _dm(s.deepest.date), _n(s.deepest.deep) + ' min'],
      s.best7 && ['Best week', _dm(s.best7.from) + ' – ' + _dm(s.best7.to), _hm(s.best7.avg)], s.run7 > 1 && ['7h+ nights in a row', 'to ' + _dm(s.run7End), s.run7 + ' nights']].filter(Boolean);
    rows.forEach(([lbl, when, val], i) => { const y = 700 + i * 220, k = _ease(p * 2 - i * 0.15); c.globalAlpha = k;
      c.fillStyle = t.sub; c.fillRect(_P, y, _W - _P * 2, 2);
      _disp(c, '#' + (i + 1), _P, y + 110, 70, i ? t.ink : _hiC(t));
      _mono(c, lbl.toUpperCase(), _P + 150, y + 62, 22, t.sub); _disp(c, when, _P + 150, y + 130, 46, t.ink, 'left', 440, 700);
      _disp(c, val, _W - _P, y + 120, 64, t.ink, 'right', 340); c.globalAlpha = 1; }); },
  // 8 · the sleep share card
  (c, d, t, st, p) => { const s = d.sleep, k = _ease(p), w = _W - _P * 2; _frame(c, d, t, p, 'YEAR IN SLEEP');
    _disp(c, 'My ' + d.year + ' in sleep', _P, 390, 110, t.ink, 'left', w);
    _grid(c, st, t, [['AVERAGE NIGHT', _hm(s.avg)], ['HOURS ASLEEP', _n(s.total / 60 * k)], ['7H+ NIGHTS', _n(s.over7)], ['DEEP A NIGHT', _n(s.deep) + ' min'],
     ['STRESS', _or(s.stress, v => _n(v))], ['RESTING HR', _or(s.rhr, v => Math.round(v) + ' bpm')]], 450, 1190);
    _dots(c, s, t, _P, 1260, w, 400, 1); },
];
const WRAP_BRIDGE = [
  // ride & rest: what the training did to the night after
  (c, d, t, st, p) => { const b = d.bridge, w = _W - _P * 2, hw = (w - 24) / 2, more = b.train >= b.rest; _frame(c, d, t, p, 'YEAR IN REVIEW');
    _mono(c, 'RIDE & REST', _P, 420, 30, t.sub);
    const gap = Math.abs(b.train - b.rest) * _ease(p);
    _disp(c, (more ? '+' : '−') + (gap < 59.5 ? Math.round(gap) + ' min' : _hm(gap)), _P - 6, 660, 220, _hiC(t), 'left', w);
    _disp(c, more ? 'more sleep after you train' : 'less sleep after you train', _P, 780, 70, t.ink, 'left', w);
    _mono(c, 'the night after a training day vs a rest day', _P, 860, 26, t.sub, 'left', 0.02);
    _fact(c, st, t, _P, 940, hw, 280, 'AFTER A RIDE', _hm(b.train), 0, b.nT + ' nights · ' + _n(b.deepT) + ' min deep');
    _fact(c, st, t, _P + hw + 24, 940, hw, 280, 'AFTER A REST DAY', _hm(b.rest), 1, b.nR + ' nights · ' + _n(b.deepR) + ' min deep');
    if (b.big) _fact(c, st, t, _P, 1250, w, 280, 'AFTER A 2H+ DAY', _hm(b.big), 2, b.nB + ' big days · ' + _n(b.bigDeep) + ' min deep sleep that night');
    if (b.stressT && b.stressR && Math.round(b.stressT) !== Math.round(b.stressR)) _mono(c, 'Next-day stress: ' + _n(b.stressT) + ' after a ride, ' + _n(b.stressR) + ' after rest', _P, 1620, 28, t.ink, 'left', 0.02); },
  // the whole year on one card
  (c, d, t, st, p) => { const s = d.sleep, k = _ease(p), w = _W - _P * 2; _frame(c, d, t, p, 'YEAR IN REVIEW');
    _disp(c, 'My ' + d.year, _P, 380, 120, t.ink, 'left', w); _mono(c, 'MOVED · SLEPT · RECOVERED', _P, 440, 24, t.sub);
    _grid(c, st, t, [['KILOMETRES', _n(d.dist / 1000 * k)], ['HOURS MOVING', _n(d.time / 3600 * k)], ['CLIMBED', _n(d.elev * k) + ' m'], ['ACTIVE DAYS', _n(d.days)],
     ['HOURS ASLEEP', _n(s.total / 60 * k)], ['AVERAGE NIGHT', _hm(s.avg)], ['STRESS', _or(s.stress, v => _n(v))], ['RESTING HR', _or(s.rhr, v => Math.round(v) + ' bpm')]], 490, 1420);
    _mono(c, 'RIDES', _P, 1450, 22, t.sub); _dots(c, d, t, _P, 1470, w, 130, 1);
    _mono(c, 'SLEEP', _P, 1625, 22, t.sub); _dots(c, s, t, _P, 1645, w, 130, 1); },
];
// which cards play: Sport, Sleep & body, or both years joined
const WRAP_DECKS = [['sport', 'Sport'], ['sleep', 'Sleep & body'], ['both', 'Both']];
function _wrapDeckKey() { return (_wrap.deck === 'sleep' || _wrap.deck === 'both') && _wrap.data && _wrap.data.sleep ? _wrap.deck : 'sport'; }
function _wrapDeck() {
  const k = _wrapDeckKey();
  if (k === 'sleep') return WRAP_SLEEP;
  if (k === 'both') return [...WRAP_SLIDES.slice(0, -1), ...WRAP_SLEEP.slice(0, -1), ...(_wrap.data.bridge ? [WRAP_BRIDGE[0]] : []), WRAP_BRIDGE[1]];
  return WRAP_SLIDES;
}
const _wrapWord = () => ({ sport: 'YEAR IN SPORT', sleep: 'YEAR IN SLEEP', both: 'YEAR IN REVIEW' })[_wrapDeckKey()];
function _wrapYearList() { const k = _wrap.deck, sy = wrapSleepYears(), ys = k === 'sleep' ? sy : k === 'both' ? wrapYears().filter(y => sy.includes(y) && acts.filter(a => (a.start_date_local || a.start_date || '').startsWith(y)).length >= 10) : [];
  return ys.length ? ys : wrapYears(); }

/* ── the player ── */
function _wrapEl() {
  let m = document.getElementById('wrapModal'); if (m) return m;
  m = document.createElement('div'); m.id = 'wrapModal'; m.className = 'wrap-modal';
  m.innerHTML = `<div class="wrap-shell">
    <div class="wrap-stage"><div class="wrap-bars" id="wrapBars"></div><canvas id="wrapCanvas" width="1080" height="1920"></canvas>
      <button class="wrap-tap wrap-prev" type="button" aria-label="Previous card"></button><button class="wrap-tap wrap-next" type="button" aria-label="Next card"></button></div>
    <div class="wrap-side">
      <div class="wrap-head"><div><div class="wrap-kicker">Ascent</div><div class="wrap-title" id="wrapTitle">Year in Sport</div></div><button class="wrap-x" type="button" aria-label="Close" onclick="closeWrapped()">✕</button></div>
      <div id="wrapDeckBox" style="display:none"><label class="wrap-lbl">Recap</label><div class="wrap-chips" id="wrapDecks"></div></div>
      <label class="wrap-lbl">Year</label><select id="wrapYear" class="wrap-select"></select>
      <label class="wrap-lbl">Style</label><div class="wrap-chips" id="wrapStyles"></div>
      <label class="wrap-lbl">Format</label><div class="wrap-chips" id="wrapFormats"></div>
      <label class="wrap-lbl">Colour</label><div class="wrap-swatches" id="wrapThemes"></div>
      <label class="wrap-lbl">Accent</label><div class="wrap-accent"><input type="color" id="wrapAccent" aria-label="Accent colour"><button type="button" class="wrap-chip" id="wrapAccentReset">Theme default</button></div>
      <div class="wrap-actions">
        <button class="wrap-btn" type="button" id="wrapPlay">Pause</button>
        <button class="wrap-btn wrap-primary" type="button" onclick="wrapDownload()">Download card</button>
        <button class="wrap-btn" type="button" onclick="wrapDownloadAll()">Download all</button>
        <button class="wrap-btn" type="button" id="wrapShare" onclick="wrapShare()">Share</button>
        <button class="wrap-btn wrap-video" type="button" id="wrapVideo" onclick="wrapVideo()">▶ Make video with music</button>
      </div>
      <a class="wrap-vlink" id="wrapVLink" style="display:none"></a>
      <div class="wrap-note">Tap the sides of the card to move. Cards save as 1080×1920 stories or 1080×1080 squares.</div>
    </div></div>`;
  document.body.appendChild(m);
  m.querySelector('.wrap-prev').onclick = () => wrapGo(_wrap.i - 1);
  m.querySelector('.wrap-next').onclick = () => wrapGo(_wrap.i + 1);
  m.querySelector('#wrapPlay').onclick = () => { _wrap.playing = !_wrap.playing; _wrapTimer(); };
  m.onclick = e => { if (e.target === m) closeWrapped(); };
  document.addEventListener('keydown', e => { if (!m.classList.contains('open')) return; if (e.key === 'Escape') closeWrapped(); if (e.key === 'ArrowRight') wrapGo(_wrap.i + 1); if (e.key === 'ArrowLeft') wrapGo(_wrap.i - 1); });
  if (!(navigator.canShare)) m.querySelector('#wrapShare').style.display = 'none';
  return m;
}
function _wrapSave() { try { localStorage.setItem('wrap_prefs', JSON.stringify({ deck: _wrap.deck, style: _wrap.style, theme: _wrap.theme, accent: _wrap.accent, format: _wrap.format })); } catch {} }
function _wrapControls() {
  const sleepOk = wrapSleepYears().length > 0, box = document.getElementById('wrapDeckBox');
  box.style.display = sleepOk ? '' : 'none';
  document.getElementById('wrapDecks').innerHTML = WRAP_DECKS.map(([k, n]) => `<button type="button" class="wrap-chip${k === _wrap.deck ? ' on' : ''}" data-k="${k}">${n}</button>`).join('');
  document.querySelectorAll('#wrapDecks .wrap-chip').forEach(b => b.onclick = () => { _wrap.deck = b.dataset.k; _wrapSave(); _wrapPickYear(); _wrapControls(); wrapGo(0); });
  document.getElementById('wrapTitle').textContent = { sport: 'Year in Sport', sleep: 'Year in Sleep', both: 'Year in Review' }[_wrapDeckKey()];
  const ys = _wrapYearList(), sel = document.getElementById('wrapYear');
  sel.innerHTML = ys.map(y => `<option value="${y}"${String(y) === String(_wrap.year) ? ' selected' : ''}>${y}</option>`).join('');
  sel.onchange = () => { _wrap.year = sel.value; _wrap.data = wrapData(_wrap.year); wrapGo(0); };
  document.getElementById('wrapStyles').innerHTML = WRAP_STYLES.map(([k, n]) => `<button type="button" class="wrap-chip${k === _wrap.style ? ' on' : ''}" data-k="${k}">${n}</button>`).join('');
  document.getElementById('wrapFormats').innerHTML = [['story', 'Story 9:16'], ['square', 'Square 1:1']].map(([k, n]) => `<button type="button" class="wrap-chip${k === _wrap.format ? ' on' : ''}" data-k="${k}">${n}</button>`).join('');
  document.querySelectorAll('#wrapFormats .wrap-chip').forEach(b => b.onclick = () => { _wrap.format = b.dataset.k; _wrapSave(); _wrapControls(); wrapGo(_wrap.i, true); });
  document.querySelector('.wrap-stage').classList.toggle('sq', _wrap.format === 'square');
  document.querySelectorAll('#wrapStyles .wrap-chip').forEach(b => b.onclick = () => { _wrap.style = b.dataset.k; _wrapSave(); _wrapControls(); wrapGo(_wrap.i, true); });
  document.getElementById('wrapThemes').innerHTML = Object.entries(WRAP_THEMES).map(([k, t]) => `<button type="button" class="wrap-swatch${k === _wrap.theme ? ' on' : ''}" data-k="${k}" title="${t.name}" style="background:${t.bg};box-shadow:inset 0 0 0 6px ${t.bg}, inset 0 0 0 30px ${t.hi === t.ink ? t.tiles[1] : t.hi}"></button>`).join('');
  document.querySelectorAll('#wrapThemes .wrap-swatch').forEach(b => b.onclick = () => { _wrap.theme = b.dataset.k; _wrapSave(); _wrapControls(); wrapGo(_wrap.i, true); });
  document.getElementById('wrapPlay').textContent = _wrap.playing ? 'Pause' : 'Play';
  const ac = document.getElementById('wrapAccent'), th = WRAP_THEMES[_wrap.theme], rs = document.getElementById('wrapAccentReset');
  ac.value = _wrap.accent || (th.hi === th.ink ? th.tiles[1] : th.hi); rs.classList.toggle('on', !_wrap.accent);
  ac.oninput = () => { _wrap.accent = ac.value; rs.classList.remove('on'); _wrapSave(); wrapGo(_wrap.i, true); };
  rs.onclick = () => { _wrap.accent = null; _wrapSave(); _wrapControls(); wrapGo(_wrap.i, true); };
}
// the theme with a picked accent in place of its highlight and first tile
function _wrapTheme() { const t = WRAP_THEMES[_wrap.theme]; return _wrap.accent ? { ...t, hi: _wrap.accent, tiles: [_wrap.accent, ...t.tiles.slice(1)] } : t; }
function _wrapDraw(canvas, i, p) { const k = _wrapDims(), h = Math.round(_H * k); if (canvas.width !== 1080 || canvas.height !== h) { canvas.width = 1080; canvas.height = h; }
  const c = canvas.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, _W, _H); _wrapDeck()[i](c, _wrap.data, _wrapTheme(), _wrap.style, p); }
function _wrapTimer() {
  clearTimeout(_wrap.timer); document.getElementById('wrapPlay').textContent = _wrap.playing ? 'Pause' : 'Play';
  const bar = document.querySelector(`#wrapBars span:nth-child(${_wrap.i + 1}) i`);
  if (bar) { bar.style.transition = 'none'; bar.style.width = _wrap.playing ? '0%' : bar.style.width; void bar.offsetWidth; if (_wrap.playing) { bar.style.transition = 'width 6s linear'; bar.style.width = '100%'; } }
  if (_wrap.playing && _wrap.i < _wrapDeck().length - 1) _wrap.timer = setTimeout(() => wrapGo(_wrap.i + 1), 6000);
}
function wrapGo(i, still) {
  _wrap.i = Math.max(0, Math.min(_wrapDeck().length - 1, i));
  const bars = document.getElementById('wrapBars');
  bars.innerHTML = _wrapDeck().map((_, k) => `<span><i style="width:${k < _wrap.i ? 100 : 0}%"></i></span>`).join('');
  const cv = document.getElementById('wrapCanvas'); cancelAnimationFrame(_wrap.anim);
  if (still) _wrapDraw(cv, _wrap.i, 1);
  else { const t0 = performance.now(); const step = now => { const p = Math.min(1, (now - t0) / 1100); _wrapDraw(cv, _wrap.i, p); if (p < 1) _wrap.anim = requestAnimationFrame(step); }; _wrap.anim = requestAnimationFrame(step); }
  _wrapTimer();
}
// keep the chosen year if the deck has it, else the newest it has
function _wrapPickYear() { const ys = _wrapYearList(); if (!ys.includes(String(_wrap.year))) _wrap.year = ys[0] || wrapYears()[0]; _wrap.data = wrapData(_wrap.year); }
function openWrapped() {
  if (typeof acts === 'undefined' || !acts.length) { if (typeof setStatus === 'function') setStatus('Load your activities first', 'error'); return; }
  _wrapPickYear(); const m = _wrapEl(); _wrapControls(); m.classList.add('open'); document.body.style.overflow = 'hidden'; wrapGo(0);
  _wrapFonts().then(() => { if (m.classList.contains('open')) wrapGo(_wrap.i, true); });
  // the owner's sleep loads on demand; once it lands the Sleep & body recap appears
  if (typeof _slpIsOwner === 'function' && _slpIsOwner() && typeof _slpLoad === 'function' && !(typeof _slpNights !== 'undefined' && _slpNights))
    _slpLoad().then(() => { if (!m.classList.contains('open')) return; const k = _wrapDeckKey(); _wrapPickYear(); _wrapControls(); if (_wrapDeckKey() !== k) wrapGo(0); else wrapGo(_wrap.i, true); }).catch(() => {});
}
function closeWrapped() { const m = document.getElementById('wrapModal'); if (!m) return; if (_wv) _wv.stop(); m.classList.remove('open'); document.body.style.overflow = ''; clearTimeout(_wrap.timer); cancelAnimationFrame(_wrap.anim); }
function _wrapBlob(i) { const cv = document.createElement('canvas'); _wrapDraw(cv, i, 1); return new Promise(r => cv.toBlob(r, 'image/png')); }
function _wrapFile(i) { return `ascent-${_wrap.data.year}-${_wrapDeckKey() === 'sport' ? 'in-sport' : _wrapDeckKey() === 'sleep' ? 'in-sleep' : 'in-review'}-${_wrap.format === 'square' ? 'square-' : ''}${String(i + 1).padStart(2, '0')}.png`; }
async function wrapDownload(i = _wrap.i) { const b = await _wrapBlob(i), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = _wrapFile(i); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
async function wrapDownloadAll() { for (let i = 0; i < _wrapDeck().length; i++) { await wrapDownload(i); await new Promise(r => setTimeout(r, 350)); } }
async function wrapShare() {
  const b = await _wrapBlob(_wrap.i), f = new File([b], _wrapFile(_wrap.i), { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: 'My ' + _wrap.data.year + ' ' + _wrapWord().toLowerCase().replace('year ', '') }); } catch {} }
  else wrapDownload();
}

/* ── the video: intro, every card animating in on the beat, outro, and an
   original synth track made with Web Audio, recorded off the canvas with
   MediaRecorder (MP4 where the browser can, else WebM) and downloaded ── */
const WV_BPM = 120, WV_BEAT = 60 / WV_BPM, WV_INTRO = 4 * WV_BEAT * 2, WV_SLIDE = 6 * WV_BEAT, WV_OUTRO = 4 * WV_BEAT * 2, WV_TR = 0.5;
let _wv = null;
function _wvTotal() { return WV_INTRO + _wrapDeck().length * WV_SLIDE + WV_OUTRO; }
// seeded confetti so every render is the same
const _wvBits = Array.from({ length: 70 }, (_, i) => { const r = k => (Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1; const a = Math.abs;
  return { x: a(r(1)), y: a(r(2)), s: 10 + a(r(3)) * 22, v: 0.25 + a(r(4)) * 0.5, rot: a(r(5)) * 6, c: Math.floor(a(r(6)) * 5) }; });
function _wvConfetti(c, t, tt, alpha) { c.save(); c.globalAlpha = alpha;
  _wvBits.forEach(b => { const y = ((b.y + tt * b.v * 0.35) % 1.1 - 0.05) * _H, x = b.x * _W + Math.sin(tt * 2 + b.rot) * 30;
    c.save(); c.translate(x, y); c.rotate(b.rot + tt * 2 * b.v); c.fillStyle = t.tiles[b.c % t.tiles.length]; c.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); c.restore(); });
  c.restore(); }
function _wvRays(c, t, tt, alpha) { c.save(); c.translate(_W / 2, _H * 0.42); c.rotate(tt * 0.3); c.fillStyle = t.hi === t.ink ? t.tiles[1] : t.hi; c.globalAlpha = alpha;
  for (let r = 0; r < 16; r++) { c.rotate(Math.PI / 8); c.beginPath(); c.moveTo(0, 0); c.lineTo(2400, -150); c.lineTo(2400, 150); c.closePath(); c.fill(); } c.restore(); }
// intro and outro scenes, drawn in the same virtual space as the cards
function _wvScene(canvas, kind, lt) {
  const k = _wrapDims(), c = canvas.getContext('2d'), t = _wrapTheme(), d = _wrap.data, hc = t.hi === t.ink ? t.tiles[1] : t.hi;
  if (canvas.width !== 1080 || canvas.height !== Math.round(_H * k)) { canvas.width = 1080; canvas.height = Math.round(_H * k); }
  c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = t.bg; c.fillRect(0, 0, _W, _H);
  if (kind === 'intro') {
    _wvRays(c, t, lt, 0.12 * _ease(lt / 1.5)); _wvConfetti(c, t, lt, _ease((lt - 2) / 1));
    const a = _ease(lt / 0.9), b = _ease((lt - 1) / 0.8), e = _ease((lt - 2.2) / 0.8), cy = _H * 0.44;
    _mono(c, d.name.toUpperCase(), _W / 2, cy - 330, 30, t.sub, 'center'); c.globalAlpha = a;
    const word = _wrapWord(); c.font = `600 ${Math.round(40 * 1.15)}px ${_MONO}`; let x0 = _W / 2 - c.measureText(word).width * 0.6;
    [...word].forEach((ch, i) => { const ca = _ease((lt - i * 0.05) / 0.4); c.globalAlpha = ca; _mono(c, ch, x0, cy - 200 + (1 - ca) * 40, 40, t.ink, 'left', 0); c.font = `600 ${Math.round(40 * 1.15)}px ${_MONO}`; x0 += c.measureText(ch).width * 1.2; });
    c.globalAlpha = 1; c.save(); c.translate(_W / 2, cy + 120); const sc = 0.4 + 0.6 * b + 0.04 * Math.sin(lt * 4) * b; c.scale(sc, sc); c.globalAlpha = b;
    _disp(c, String(d.year), 0, 0, 380, t.ink, 'center'); c.restore(); c.globalAlpha = e;
    _disp(c, 'Let’s rewind.', _W / 2, cy + 330, 90, hc, 'center', _W - _P * 2); c.globalAlpha = 1;
  } else {
    _wvRays(c, t, lt, 0.1); _wvConfetti(c, t, lt + 3, 0.9);
    const a = _ease(lt / 0.8), b = _ease((lt - 0.8) / 0.8), cy = _H * 0.44; c.globalAlpha = a;
    _disp(c, 'That was ' + d.year + '.', _W / 2, cy, 130, t.ink, 'center', _W - _P * 2); c.globalAlpha = b;
    _disp(c, (_wrapDeckKey() === 'sleep' ? 'Sleep well in ' : 'See you on the road in ') + (d.year + 1) + '.', _W / 2, cy + 130, 64, hc, 'center', _W - _P * 2, 700);
    const dk = _wrapDeckKey(), sl = d.sleep;
    _mono(c, dk === 'sleep' ? _n(sl.total / 60) + ' H ASLEEP · ' + _hm(sl.avg).toUpperCase() + ' A NIGHT' : _n(d.dist / 1000) + ' KM · ' + _n(d.time / 3600) + ' H · ' + (dk === 'both' ? _n(sl.total / 60) + ' H ASLEEP' : _n(d.elev) + ' M'), _W / 2, cy + 260, 30, t.sub, 'center');
    c.fillStyle = t.ink; c.fillRect(_W / 2 - 110, _B - 140, 26, 26); _mono(c, 'ascent', _W / 2 - 70, _B - 116, 44, t.ink, 'left', 0.02); c.globalAlpha = 1;
  }
  const fade = kind === 'outro' ? _ease((lt - (WV_OUTRO - 0.6)) / 0.6) : 1 - _ease(lt / 0.4);   // black in at the start, out at the end
  if (fade > 0) { c.globalAlpha = fade; c.fillStyle = '#000'; c.fillRect(0, 0, _W, _H); c.globalAlpha = 1; }
}
// the next scene opens as a growing circle, settling from a slight zoom
function _wvWipe(o, out, A, lt) { const e = _ease(lt / WV_TR), r = Math.hypot(out.width, out.height) / 2 * e, s = 1.08 - 0.08 * e;
  o.save(); o.beginPath(); o.arc(out.width / 2, out.height / 2, r, 0, Math.PI * 2); o.clip(); o.translate(out.width / 2, out.height / 2); o.scale(s, s); o.drawImage(A, -out.width / 2, -out.height / 2); o.restore(); }
// one frame of the whole video at time tt (s)
function _wvFrame(out, A, B, tt) {
  const o = out.getContext('2d'), beat = (tt % WV_BEAT) / WV_BEAT, pulse = 1 + 0.008 * Math.pow(1 - beat, 3);
  let src;
  if (tt < WV_INTRO) { _wvScene(A, 'intro', tt); src = A; }
  else if (tt >= WV_INTRO + _wrapDeck().length * WV_SLIDE) { const lt = tt - WV_INTRO - _wrapDeck().length * WV_SLIDE; _wvScene(A, 'outro', lt); src = A;
    if (lt < WV_TR) { _wrapDraw(B, _wrapDeck().length - 1, 1); o.setTransform(1, 0, 0, 1, 0, 0); o.drawImage(B, 0, 0); _wvWipe(o, out, A, lt); return; } }
  else {
    const i = Math.floor((tt - WV_INTRO) / WV_SLIDE), lt = tt - WV_INTRO - i * WV_SLIDE;
    _wrapDraw(A, i, Math.min(1, Math.max(0, (lt - 0.15) / 1.3)));
    if (lt < WV_TR) {   // circle wipe in from the centre over the card before (or the intro)
      if (i) _wrapDraw(B, i - 1, 1); else _wvScene(B, 'intro', WV_INTRO);
      o.setTransform(1, 0, 0, 1, 0, 0); o.drawImage(B, 0, 0); _wvWipe(o, out, A, lt);
      return;
    }
    src = A;
  }
  o.setTransform(1, 0, 0, 1, 0, 0); o.save(); o.translate(out.width / 2, out.height / 2); o.scale(pulse, pulse); o.drawImage(src, -out.width / 2, -out.height / 2); o.restore();
}
// the soundtrack: Am–F–C–G at 120 bpm, kick/clap/hats, saw bass, pad, arp
function _wvMusic(ac, dest, t0, dur) {
  const master = ac.createGain(), comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(dest); comp.connect(ac.destination);
  master.gain.setValueAtTime(0.0001, t0); master.gain.exponentialRampToValueAtTime(0.8, t0 + 1); master.gain.setValueAtTime(0.8, t0 + dur - 1.5); master.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  const noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const kick = t => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); env(g, t, 0.003, 0.9, 0.32); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.4); };
  const nz = (t, type, f, peak, d) => { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; fl.type = type; fl.frequency.value = f; env(g, t, 0.002, peak, d); s.connect(fl); fl.connect(g); g.connect(master); s.start(t); s.stop(t + d + 0.05); };
  const tone = (t, f, type, peak, a, d, lp) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; env(g, t, a, peak, d);
    if (lp) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); fl.connect(g); } else o.connect(g); g.connect(master); o.start(t); o.stop(t + a + d + 0.05); };
  const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];   // Am F C G
  const bars = Math.ceil(dur / (WV_BEAT * 4)), introBars = WV_INTRO / (WV_BEAT * 4);
  for (let b = 0; b < bars; b++) { const tb = t0 + b * WV_BEAT * 4, ch = chords[b % 4], full = b >= introBars && tb < t0 + dur - WV_OUTRO + WV_BEAT * 4;
    ch.forEach(f => tone(tb, f, 'triangle', 0.045, 0.6, WV_BEAT * 4 - 0.4));
    if (b === introBars - 1) nz(tb, 'highpass', 1200, 0.12, WV_BEAT * 4);   // riser into the first card
    for (let q = 0; q < 8; q++) { const t = tb + q * WV_BEAT / 2;
      if (full || b >= 1) nz(t + WV_BEAT / 2 * (q % 2 ? 0 : 0.5), 'highpass', 7500, 0.09, 0.05);
      if (full) tone(t, ch[0] / 2, 'sawtooth', 0.16, 0.005, WV_BEAT / 2 - 0.05, 700);
      if (full && b % 2) tone(t, ch[(q % 3)] * 2, 'square', 0.025, 0.005, 0.18, 2400);
      if (q % 2 === 0 && (full || b === introBars - 1 && q >= 4)) kick(t);
      if (full && (q === 2 || q === 6)) nz(t, 'bandpass', 1800, 0.35, 0.16); } }
}
async function wrapVideo() {
  const btn = document.getElementById('wrapVideo'), link = document.getElementById('wrapVLink');
  if (_wv) { _wv.stop(); return; }
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { btn.textContent = 'Video needs Chrome, Edge or Safari 14.5+'; return; }
  await _wrapFonts();
  _wrap.playing = false; clearTimeout(_wrap.timer); cancelAnimationFrame(_wrap.anim);
  const out = document.getElementById('wrapCanvas'), A = document.createElement('canvas'), B = document.createElement('canvas');
  _wrapDims(); out.width = 1080; out.height = Math.round(_H * (_wrap.format === 'square' ? 1080 / 1920 : 1));
  const ac = new (window.AudioContext || window.webkitAudioContext)(), dest = ac.createMediaStreamDestination();
  const stream = new MediaStream([...out.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 }), chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const total = _wvTotal(), bars = document.getElementById('wrapBars'); let raf = 0, cancelled = false;
  _wv = { stop: () => { cancelled = true; if (rec.state !== 'inactive') rec.stop(); } };
  rec.onstop = () => { cancelAnimationFrame(raf); ac.close(); _wv = null; btn.textContent = '▶ Make video with music';
    if (cancelled || !chunks.length) { wrapGo(_wrap.i, true); return; }
    const ext = /mp4/.test(rec.mimeType || mime) ? 'mp4' : 'webm', blob = new Blob(chunks, { type: (rec.mimeType || mime || 'video/webm').split(';')[0] });
    if (link.href) URL.revokeObjectURL(link.href);
    link.href = URL.createObjectURL(blob); link.download = `ascent-${_wrap.data.year}-${_wrapDeckKey() === 'sport' ? 'in-sport' : _wrapDeckKey() === 'sleep' ? 'in-sleep' : 'in-review'}${_wrap.format === 'square' ? '-square' : ''}.${ext}`;
    link.textContent = '⬇ Download video (' + ext.toUpperCase() + ', ' + (blob.size / 1048576).toFixed(1) + ' MB)'; link.style.display = ''; link.click();
    wrapGo(_wrap.i, true); };
  link.style.display = 'none';
  await ac.resume(); const t0 = ac.currentTime + 0.15; _wvMusic(ac, dest, t0, total);
  _wvFrame(out, A, B, 0); rec.start(500);
  const tick = () => { const tt = ac.currentTime - t0;
    if (tt >= total) { _wvFrame(out, A, B, total - 0.01); setTimeout(() => rec.state !== 'inactive' && rec.stop(), 250); return; }
    _wvFrame(out, A, B, Math.max(0, tt)); btn.textContent = '■ Recording ' + Math.floor(Math.max(0, tt)) + ' / ' + Math.round(total) + ' s · tap to stop';
    const i = Math.floor((tt - WV_INTRO) / WV_SLIDE); if (bars) bars.innerHTML = _wrapDeck().map((_, k) => `<span><i style="width:${k < i ? 100 : k === i ? Math.min(100, (tt - WV_INTRO - i * WV_SLIDE) / WV_SLIDE * 100) : 0}%"></i></span>`).join('');
    raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
}
