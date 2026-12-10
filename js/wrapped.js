/* ── YEAR IN SPORT ───────────────────────────────────────────────────────────
   A tap-through story of one year of `acts`, drawn on 1080×1920 canvases so
   every card downloads or shares as a 9:16 PNG. Three card styles (bento
   tiles, headline outlines, poster rules) × five colour themes; numbers count
   up as a card opens. Everything is computed from the loaded activities, no
   API calls. No maps or start places: rides start at home. */

const WRAP_THEMES = {
  volt:   { name: 'Volt',   bg: '#0c0c0e', ink: '#ffffff', sub: 'rgba(255,255,255,0.56)', hi: '#d7ff3a', tiles: ['#d7ff3a', '#ff5ea8', '#c4b5fd', '#ff6b1a', '#3d3dff'] },
  pink:   { name: 'Pink',   bg: '#ff5ea8', ink: '#111111', sub: 'rgba(17,17,17,0.62)',    hi: '#111111', tiles: ['#111111', '#ffd84d', '#ffffff', '#7c3aed', '#d7ff3a'] },
  cobalt: { name: 'Cobalt', bg: '#2d34ff', ink: '#ffffff', sub: 'rgba(255,255,255,0.66)', hi: '#d7ff3a', tiles: ['#d7ff3a', '#ffffff', '#ff5ea8', '#111111', '#7cf0c5'] },
  mint:   { name: 'Mint',   bg: '#35d06a', ink: '#0d0d0d', sub: 'rgba(0,0,0,0.58)',       hi: '#0d0d0d', tiles: ['#0d0d0d', '#ffffff', '#ffd84d', '#2d34ff', '#ff5ea8'] },
  ember:  { name: 'Ember',  bg: '#140805', ink: '#ffffff', sub: 'rgba(255,255,255,0.56)', hi: '#fc4c02', tiles: ['#fc4c02', '#ffb38a', '#ffe1cc', '#7a1f00', '#ffd84d'], ribbon: true },
};
const WRAP_STYLES = [['bento', 'Bento'], ['headline', 'Headline'], ['poster', 'Poster']];
const WRAP_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WRAP_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WRAP_EVEREST = 8849, WRAP_AGUNG = 3031, WRAP_EARTH = 40075, WRAP_NASI = 600; // m, m, km, kcal a plate

let _wrap = { year: null, style: 'bento', theme: 'volt', accent: null, i: 0, playing: true, timer: null, anim: null, data: null };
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
  run = 0; d.weekStreak = 0; weeks.forEach(v => { run = v ? run + 1 : 0; d.weekStreak = Math.max(d.weekStreak, run); });
  // months, weekdays, start hours
  d.months = new Array(12).fill(0); d.monthTime = new Array(12).fill(0); d.dow = new Array(7).fill(0); d.hours = new Array(24).fill(0);
  ya.forEach(a => { const s = a.start_date_local || a.start_date || '', m = +s.slice(5, 7) - 1, dt = new Date(day(a) + 'T00:00:00Z');
    d.months[m] += a.distance || 0; d.monthTime[m] += a.moving_time || 0; d.dow[(dt.getUTCDay() + 6) % 7] += a.moving_time || 0; d.hours[+s.slice(11, 13) || 0]++; });
  d.bestMonth = d.monthTime.indexOf(Math.max(...d.monthTime)); d.bestDow = d.dow.indexOf(Math.max(...d.dow));
  const early = d.hours.slice(0, 7).reduce((a, b) => a + b, 0), late = d.hours.slice(19).reduce((a, b) => a + b, 0);
  d.earlyShare = d.count ? early / d.count : 0; d.lateShare = d.count ? late / d.count : 0;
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
    : d.earlyShare >= 0.5 ? ['Dawn Patrol', Math.round(d.earlyShare * 100) + '% of starts before 7 am']
    : d.lateShare >= 0.4 ? ['Night Owl', Math.round(d.lateShare * 100) + '% of starts after 7 pm']
    : ['All-Rounder', d.sports.length + ' sports, ' + d.count + ' sessions'];
  d.name = (typeof currentAthlete !== 'undefined' && currentAthlete && [currentAthlete.firstname, currentAthlete.lastname].filter(Boolean).join(' ')) || 'Athlete';
  return d;
}

/* ── drawing primitives ── */
const _W = 1080, _H = 1920, _P = 70, _T = 185, _B = 1835;
const _DISP = '-apple-system, "Helvetica Neue", Arial, sans-serif', _MONO = '"SF Mono", Menlo, Consolas, "Courier New", monospace';
const _lum = c => { const m = /^#([0-9a-f]{6})/i.exec(c); if (!m) return 0; const v = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); return 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]; };
const _on = c => _lum(c) > 150 ? '#111111' : '#ffffff';
const _ease = p => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);
const _n = v => Math.round(v).toLocaleString('en-US');
const _pct = (a, b) => b ? Math.round((a - b) / b * 100) : null;

function _mono(c, t, x, y, sz0, col, align, ls) { const sz = Math.round(sz0 * 1.15); c.font = `600 ${sz}px ${_MONO}`; c.fillStyle = col; c.textAlign = align || 'left'; c.letterSpacing = (ls == null ? 0.12 : ls) + 'em'; c.fillText(t, x, y); c.letterSpacing = '0px'; }
function _disp(c, t, x, y, sz, col, align, maxW, wt) { let s = sz; c.font = `${wt || 900} ${s}px ${_DISP}`; c.letterSpacing = '-0.04em';
  while (maxW && s > 20 && c.measureText(t).width > maxW) { s -= 4; c.font = `${wt || 900} ${s}px ${_DISP}`; }
  c.fillStyle = col; c.textAlign = align || 'left'; c.fillText(t, x, y); c.letterSpacing = '0px'; return s; }
function _ribbon(c, t, p) { if (!t.ribbon) return; c.save(); c.globalAlpha = 0.9; c.strokeStyle = t.hi; c.lineCap = 'round';
  c.lineWidth = 80; c.beginPath(); c.moveTo(-100, 330); c.bezierCurveTo(300, 200 + 40 * Math.sin(p * 3), 700, 400, 1180, 260); c.stroke(); c.restore(); }
function _frame(c, d, t, p) {
  c.fillStyle = t.bg; c.fillRect(0, 0, _W, _H); _ribbon(c, t, p);
  _mono(c, d.name.toUpperCase(), _P, _T, 26, t.sub); _mono(c, String(d.year), _W - _P, _T, 26, t.sub, 'right');
  c.fillStyle = t.ink; c.fillRect(_P, _B - 22, 18, 18); _mono(c, 'ascent', _P + 32, _B - 4, 24, t.ink, 'left', 0.04); _mono(c, 'YEAR IN SPORT ' + d.year, _W - _P, _B - 4, 24, t.sub, 'right');
}
// a stat block in the current style: bento fills a tile, headline outlines it, poster rules it
function _fact(c, st, t, x, y, w, h, label, value, idx, sub) {
  const fill = t.tiles[idx % t.tiles.length];
  if (st === 'bento') { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, 28); c.fill();
    _mono(c, label, x + 26, y + 46, 22, _on(fill)); _disp(c, value, x + 24, y + h - (sub ? 64 : 30), Math.min(110, h * 0.5), _on(fill), 'left', w - 48); if (sub) _mono(c, sub, x + 26, y + h - 26, 20, _on(fill), 'left', 0.04); }
  else if (st === 'headline') { const lit = idx === 0; c.lineWidth = 3; c.strokeStyle = t.ink; c.fillStyle = lit ? t.tiles[0] : 'transparent';
    c.beginPath(); c.roundRect(x, y, w, h, 18); if (lit) c.fill(); c.stroke(); const ink = lit ? _on(t.tiles[0]) : t.ink;
    _mono(c, label, x + 24, y + 42, 20, lit ? ink : t.sub); _disp(c, value, x + 22, y + h - (sub ? 60 : 28), Math.min(92, h * 0.46), ink, 'left', w - 44); if (sub) _mono(c, sub, x + 24, y + h - 24, 19, lit ? ink : t.sub, 'left', 0.04); }
  else { c.fillStyle = t.ink; c.fillRect(x, y, w, 3); _mono(c, label, x, y + h / 2 + 10, 22, t.sub);
    _disp(c, value, x + w, y + h / 2 + 30, Math.min(96, h * 0.6), t.ink, 'right', w * 0.6); if (sub && w > 600) _mono(c, sub, x, y + h / 2 + 40, 18, t.sub, 'left', 0.04); }
}
// every day of the year as a dot, Monday rows, lit by time active
function _dots(c, d, t, x, y, w, h, p, mark) {
  const cols = Math.ceil((d.daily.length + d.firstDow) / 7), cell = Math.min(w / cols, h / 7), r = cell * 0.36, mx = Math.max(...d.daily) || 1, shown = Math.floor(d.daily.length * _ease(p));
  for (let i = -d.firstDow; i < d.daily.length; i++) { const k = i + d.firstDow, cx = x + Math.floor(k / 7) * cell + cell / 2, cy = y + (k % 7) * cell + cell / 2;
    if (i < 0) continue; const v = i < shown ? d.daily[i] : 0, hot = mark && mark(i);
    c.fillStyle = v ? (hot ? t.ink : t.hi) : t.sub; c.globalAlpha = v ? 0.35 + 0.65 * Math.min(1, v / mx * 1.6) : 0.18;
    c.beginPath(); c.roundRect(cx - r, cy - r, r * 2, r * 2, r * 0.35); c.fill(); }
  c.globalAlpha = 1;
}
function _bars(c, t, x, y, w, h, vals, hiIdx, labels, p, round) {
  const n = vals.length, gap = w / n * 0.22, bw = (w - gap * (n - 1)) / n, mx = Math.max(...vals) || 1;
  vals.forEach((v, i) => { const bh = Math.max(6, v / mx * h * _ease(p - i * 0.03)), bx = x + i * (bw + gap);
    c.fillStyle = i === hiIdx ? t.hi : t.sub; c.globalAlpha = i === hiIdx ? 1 : 0.55; c.beginPath(); c.roundRect(bx, y + h - bh, bw, bh, round == null ? Math.min(14, bw / 2) : round); c.fill(); c.globalAlpha = 1;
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
    const pk = d.hours.indexOf(Math.max(...d.hours));
    _mono(c, 'YOU USUALLY START AROUND', _P, 1200, 30, t.sub); _disp(c, String(pk).padStart(2, '0') + ':00', _P - 6, 1380, 180, t.hi === t.ink ? t.ink : t.hi);
    _bars(c, t, _P, 1440, _W - _P * 2, 220, d.hours, pk, d.hours.map((_, i) => i % 6 ? '' : String(i).padStart(2, '0')), p, 4); },
  // 7 · streaks
  (c, d, t, st, p) => { _frame(c, d, t, p);
    _mono(c, 'LONGEST STREAK', _P, 420, 30, t.sub); _disp(c, _n(d.streak * _ease(p)), _P - 6, 720, 300, t.ink); _disp(c, d.streak === 1 ? 'day in a row' : 'days in a row', _P, 850, 80, t.hi === t.ink ? t.sub : t.hi);
    const s0 = d.streakEnd - d.streak + 1;
    _dots(c, d, t, _P, 980, _W - _P * 2, 420, p, i => i >= s0 && i <= d.streakEnd);
    _fact(c, st, t, _P, 1460, (_W - _P * 2 - 24) / 2, 220, 'WEEKS IN A ROW', _n(d.weekStreak), 1);
    _fact(c, st, t, _P + (_W - _P * 2 + 24) / 2, 1460, (_W - _P * 2 - 24) / 2, 220, 'DAYS ACTIVE', _n(d.days), 2); },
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
    [['STREAK', d.streak + ' days'], ['CLIMBED', _n(d.elev) + ' m'], ['BEST MONTH', WRAP_MONTHS[d.bestMonth]], ['BEST DAY', WRAP_DAYS[d.bestDow]], ['HOURS', _n(d.time / 3600)], ['ATHLETE TYPE', d.type[0]]]
      .forEach(([l, v], i) => _fact(c, st, t, x + (i % 2) * (h2 + 24), 830 + Math.floor(i / 2) * 210, h2, 186, l, v, i === 0 ? 0 : i));
    _dots(c, d, t, x, 1500, w, 230, 1);
  } else if (st === 'poster') {
    _disp(c, 'My ' + d.year, _P, 400, 120, t.ink);
    _dots(c, d, t, x, 460, w, 190, 1);
    _mono(c, 'TOP SPORTS', x, 730, 22, t.sub); _mono(c, 'PEAK MOMENTS', x + w / 2, 730, 22, t.sub);
    d.sports.slice(0, 4).forEach((s, i) => { _mono(c, String(i + 1), x, 790 + i * 56, 24, t.sub, 'left', 0); _disp(c, s.k.replace(/([a-z])([A-Z])/g, '$1 $2'), x + 34, 792 + i * 56, 40, t.ink, 'left', w / 2 - 50, 800); });
    _disp(c, WRAP_MONTHS[d.bestMonth], x + w / 2, 792, 40, t.ink, 'left', w / 2, 800); _mono(c, 'Best month', x + w / 2, 832, 22, t.sub, 'left', 0);
    _disp(c, WRAP_DAYS[d.bestDow] + 's', x + w / 2, 900, 40, t.ink, 'left', w / 2, 800); _mono(c, 'Best day', x + w / 2, 940, 22, t.sub, 'left', 0);
    [['KILOMETRES', _n(d.dist / 1000 * k)], ['HOURS', _n(d.time / 3600 * k)], ['METRES CLIMBED', _n(d.elev * k)], ['DAY STREAK', _n(d.streak)]]
      .forEach(([l, v], i) => _fact(c, st, t, x, 1060 + i * 170, w, 170, l, v, i));
  } else {
    const hw = (w - 24) / 2, tw = (w - 48) / 3;
    _disp(c, 'My ' + d.year, _P, 390, 120, t.ink); _mono(c, d.type[0].toUpperCase(), _W - _P, 380, 24, t.sub, 'right');
    _fact(c, st, t, x, 450, hw, 330, 'KILOMETRES', _n(d.dist / 1000 * k), 0);
    _fact(c, st, t, x + hw + 24, 450, hw, 330, 'DAY STREAK', _n(d.streak), 1, 'days in a row');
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

/* ── the player ── */
function _wrapEl() {
  let m = document.getElementById('wrapModal'); if (m) return m;
  m = document.createElement('div'); m.id = 'wrapModal'; m.className = 'wrap-modal';
  m.innerHTML = `<div class="wrap-shell">
    <div class="wrap-stage"><div class="wrap-bars" id="wrapBars"></div><canvas id="wrapCanvas" width="1080" height="1920"></canvas>
      <button class="wrap-tap wrap-prev" type="button" aria-label="Previous card"></button><button class="wrap-tap wrap-next" type="button" aria-label="Next card"></button></div>
    <div class="wrap-side">
      <div class="wrap-head"><div><div class="wrap-kicker">Ascent</div><div class="wrap-title">Year in Sport</div></div><button class="wrap-x" type="button" aria-label="Close" onclick="closeWrapped()">✕</button></div>
      <label class="wrap-lbl">Year</label><select id="wrapYear" class="wrap-select"></select>
      <label class="wrap-lbl">Style</label><div class="wrap-chips" id="wrapStyles"></div>
      <label class="wrap-lbl">Colour</label><div class="wrap-swatches" id="wrapThemes"></div>
      <label class="wrap-lbl">Accent</label><div class="wrap-accent"><input type="color" id="wrapAccent" aria-label="Accent colour"><button type="button" class="wrap-chip" id="wrapAccentReset">Theme default</button></div>
      <div class="wrap-actions">
        <button class="wrap-btn" type="button" id="wrapPlay">Pause</button>
        <button class="wrap-btn wrap-primary" type="button" onclick="wrapDownload()">Download card</button>
        <button class="wrap-btn" type="button" onclick="wrapDownloadAll()">Download all</button>
        <button class="wrap-btn" type="button" id="wrapShare" onclick="wrapShare()">Share</button>
      </div>
      <div class="wrap-note">Tap the sides of the card to move. Every card is a 1080×1920 story.</div>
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
function _wrapSave() { try { localStorage.setItem('wrap_prefs', JSON.stringify({ style: _wrap.style, theme: _wrap.theme, accent: _wrap.accent })); } catch {} }
function _wrapControls() {
  const ys = wrapYears(), sel = document.getElementById('wrapYear');
  sel.innerHTML = ys.map(y => `<option value="${y}"${String(y) === String(_wrap.year) ? ' selected' : ''}>${y}</option>`).join('');
  sel.onchange = () => { _wrap.year = sel.value; _wrap.data = wrapData(_wrap.year); wrapGo(0); };
  document.getElementById('wrapStyles').innerHTML = WRAP_STYLES.map(([k, n]) => `<button type="button" class="wrap-chip${k === _wrap.style ? ' on' : ''}" data-k="${k}">${n}</button>`).join('');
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
function _wrapDraw(canvas, i, p) { const c = canvas.getContext('2d'); c.clearRect(0, 0, _W, _H); WRAP_SLIDES[i](c, _wrap.data, _wrapTheme(), _wrap.style, p); }
function _wrapTimer() {
  clearTimeout(_wrap.timer); document.getElementById('wrapPlay').textContent = _wrap.playing ? 'Pause' : 'Play';
  const bar = document.querySelector(`#wrapBars span:nth-child(${_wrap.i + 1}) i`);
  if (bar) { bar.style.transition = 'none'; bar.style.width = _wrap.playing ? '0%' : bar.style.width; void bar.offsetWidth; if (_wrap.playing) { bar.style.transition = 'width 6s linear'; bar.style.width = '100%'; } }
  if (_wrap.playing && _wrap.i < WRAP_SLIDES.length - 1) _wrap.timer = setTimeout(() => wrapGo(_wrap.i + 1), 6000);
}
function wrapGo(i, still) {
  _wrap.i = Math.max(0, Math.min(WRAP_SLIDES.length - 1, i));
  const bars = document.getElementById('wrapBars');
  bars.innerHTML = WRAP_SLIDES.map((_, k) => `<span><i style="width:${k < _wrap.i ? 100 : 0}%"></i></span>`).join('');
  const cv = document.getElementById('wrapCanvas'); cancelAnimationFrame(_wrap.anim);
  if (still) _wrapDraw(cv, _wrap.i, 1);
  else { const t0 = performance.now(); const step = now => { const p = Math.min(1, (now - t0) / 1100); _wrapDraw(cv, _wrap.i, p); if (p < 1) _wrap.anim = requestAnimationFrame(step); }; _wrap.anim = requestAnimationFrame(step); }
  _wrapTimer();
}
function openWrapped() {
  if (typeof acts === 'undefined' || !acts.length) { if (typeof setStatus === 'function') setStatus('Load your activities first', 'error'); return; }
  const ys = wrapYears(); if (!ys.includes(String(_wrap.year))) _wrap.year = ys[0];
  _wrap.data = wrapData(_wrap.year); const m = _wrapEl(); _wrapControls(); m.classList.add('open'); document.body.style.overflow = 'hidden'; wrapGo(0);
}
function closeWrapped() { const m = document.getElementById('wrapModal'); if (!m) return; m.classList.remove('open'); document.body.style.overflow = ''; clearTimeout(_wrap.timer); cancelAnimationFrame(_wrap.anim); }
function _wrapBlob(i) { const cv = document.createElement('canvas'); cv.width = _W; cv.height = _H; _wrapDraw(cv, i, 1); return new Promise(r => cv.toBlob(r, 'image/png')); }
function _wrapFile(i) { return `ascent-${_wrap.data.year}-in-sport-${String(i + 1).padStart(2, '0')}.png`; }
async function wrapDownload(i = _wrap.i) { const b = await _wrapBlob(i), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = _wrapFile(i); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
async function wrapDownloadAll() { for (let i = 0; i < WRAP_SLIDES.length; i++) { await wrapDownload(i); await new Promise(r => setTimeout(r, 350)); } }
async function wrapShare() {
  const b = await _wrapBlob(_wrap.i), f = new File([b], _wrapFile(_wrap.i), { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: 'My ' + _wrap.data.year + ' in sport' }); } catch {} }
  else wrapDownload();
}
