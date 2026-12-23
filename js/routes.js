/* ── ROUTE BUILDER ───────────────────────────────────────────────────────────
   Generates a brand-new road loop of your chosen distance via OpenRouteService
   (round-trip routing), proxied through /api/route so the ORS key stays server
   side. You pick sport, start area, elevation preference and distance tolerance;
   a few candidate loops are generated (in parallel) and the best match is drawn.
   An optional AI pass (reuses the AI Coach provider) names & describes it, and
   the loop downloads as a GPX. Last-used inputs and every generated route are
   remembered in localStorage. */

let _rbRoute = null;   // { coordinates:[[lng,lat,ele]], distance, ascent, descent, name }
let _rbMap = null, _rbLine = null;

const rbEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const _rbVal = id => (document.getElementById(id) || {}).value;
function _rbSetVal(id, v) {
  if (v == null) return;
  const el = document.getElementById(id); if (!el) return;
  if (el.tagName === 'SELECT') { if ([...el.options].some(o => o.value === String(v))) el.value = v; }
  else el.value = v;
}

function openRouteModal() {
  const m = document.getElementById('routeModal');
  if (!m) return;
  rbBuildStartOptions();
  rbRestorePrefs();
  _rbSetVal('rb-start', rbHome()); // always start & finish at Home (never a stale GPS pick)
  // Save selections whenever they change (reassign, never stack listeners).
  ['rb-dist', 'rb-sport', 'rb-start', 'rb-elev', 'rb-tol'].forEach(id => {
    const el = document.getElementById(id); if (el) el.onchange = rbSavePrefs;
  });
  rbRenderHistory();
  m.classList.add('open');
  try { localStorage.setItem('route_modal_open', '1'); } catch {} // remember it was open
  rbInitMap(); // show the map (centred on Home) right away — before any route is generated
}

/* Create the map centred on Home so it's visible the moment the modal opens.
   Safe to call repeatedly; only builds the map once. */
function rbInitMap() {
  const el = document.getElementById('rb-map');
  if (!el || !window.L) return;
  const [hlat, hlng] = rbHome().split(',').map(Number);
  if (!_rbMap) {
    _rbMap = L.map(el, { zoomControl: true, scrollWheelZoom: true, attributionControl: false }).setView([hlat, hlng], 13);
    addBasemap(_rbMap,{switcher:true});
    L.circleMarker([hlat, hlng], { radius: 6, color: '#22c55e', fillColor: '#22c55e', fillOpacity: 1, weight: 0 }).addTo(_rbMap);
  }
  // Map containers measure 0×0 while hidden — fix once visible.
  setTimeout(() => { try { _rbMap.invalidateSize(); if (_rbLine) _rbMap.fitBounds(_rbLine.getBounds(), { padding: [24, 24] }); } catch {} }, 200);
}
function closeRouteModal() {
  const m = document.getElementById('routeModal');
  if (m) m.classList.remove('open');
  try { localStorage.setItem('route_modal_open', '0'); } catch {}
}

/* Default start/end: the rider's most common start point, worked out here in the
   browser from their own activities. Never hardcode it: this file is public. */
const RB_FALLBACK = '-8.4,115.2';   // middle of Bali, until there are activities
let _rbHome = null;
function rbHome() {
  if (_rbHome) return _rbHome;
  const groups = {};
  for (const a of (typeof acts !== 'undefined' && acts ? acts : [])) {
    const ll = a.start_latlng;
    if (!ll || ll.length !== 2) continue;
    const key = ll[0].toFixed(2) + ',' + ll[1].toFixed(2);
    (groups[key] = groups[key] || []).push(ll);
  }
  const top = Object.values(groups).sort((x, y) => y.length - x.length)[0];
  if (!top) return RB_FALLBACK;
  const mid = i => top.map(p => p[i]).sort((x, y) => x - y)[Math.floor(top.length / 2)];
  return (_rbHome = mid(0).toFixed(6) + ',' + mid(1).toFixed(6));
}
/* Sport labels + the short word used in auto-generated names. */
const RB_SPORTS = { road: 'Road ride', gravel: 'Gravel ride', ride: 'Ride', run: 'Run' };
const RB_SPORT_WORD = { road: 'road', gravel: 'gravel', ride: 'ride', run: 'run' };
const rbSportLabel = s => RB_SPORTS[s] || 'Ride';

/* ── Learn from ridden roads ──────────────────────────────────────────────────
   Sample GPS points from past activities (real, rideable roads). Route waypoints
   are then chosen from these so loops follow roads you've actually used — far
   more sensible than ORS's random round-trip points. */
let _rbPts = null;
function rbAllPoints() {
  if (_rbPts) return _rbPts;
  const pool = [];
  for (const a of (typeof acts !== 'undefined' ? acts : [])) {
    const enc = a.map && a.map.summary_polyline; if (!enc) continue;
    let pts; try { pts = decodePolyline(enc); } catch { continue; } // [[lat,lng], ...]
    for (let i = 0; i < pts.length; i += 4) pool.push(pts[i]);
    if (pool.length > 8000) break;
  }
  _rbPts = pool;
  return pool;
}
/* Fetch the main-road network (trunk/primary/secondary/tertiary) around home via
   OSM Overpass, weighted by class so routing prefers bigger roads. Slow (~10s)
   the first time, then cached in localStorage. Returns [[lat,lng,weight], …] or
   [] on failure (caller falls back to ridden roads / geometric ring). */
async function rbMainRoadPoints(hlat, hlng) {
  const key = 'rb_mainroads_' + hlat.toFixed(3) + '_' + hlng.toFixed(3);
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.t && Date.now() - c.t < 30 * 864e5 && Array.isArray(c.p)) return c.p; } catch {}
  const q = `[out:json][timeout:25];way["highway"~"^(trunk|primary|secondary|tertiary)$"](around:20000,${hlat},${hlng});out geom;`;
  const W = { trunk: 4, primary: 3, secondary: 2, tertiary: 1 };
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 22000);
  try {
    const r = await fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q), { signal: ctrl.signal });
    if (!r.ok) return [];
    const d = await r.json();
    const out = [];
    for (const el of (d.elements || [])) {
      if (!el.geometry) continue;
      const w = W[el.tags && el.tags.highway] || 1;
      for (let i = 0; i < el.geometry.length; i += 4) out.push([el.geometry[i].lat, el.geometry[i].lon, w]);
      if (out.length > 4000) break;
    }
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), p: out })); } catch {}
    return out;
  } catch { return []; }
  finally { clearTimeout(to); }
}
/* Tag a raw [lat,lng] with distance + bearing from home (and a road-class weight). */
function rbTag(hlat, hlng, lat, lng, w) {
  const rad = Math.PI / 180, R = 6371000;
  const x = (lng - hlng) * rad * Math.cos(hlat * rad), y = (lat - hlat) * rad;
  return { lat, lng, w, dist: Math.sqrt(x * x + y * y) * R, brng: (Math.atan2(x, y) * 180 / Math.PI + 360) % 360 };
}
/* Pick one waypoint per compass sector near ring radius r, strongly preferring
   higher road classes (main roads). Ordered by bearing → a loop. null if sparse. */
function rbPickWaypoints(pool, hlat, hlng, r, sectors, rot) {
  if (!pool || pool.length < sectors) return null;
  const half = (360 / sectors) / 2 + 15;
  const best = new Array(sectors).fill(null), bestErr = new Array(sectors).fill(Infinity);
  for (const p of pool) {
    if (p.dist < r * 0.45 || p.dist > r * 1.8) continue;
    for (let s = 0; s < sectors; s++) {
      const center = (rot + s * 360 / sectors) % 360;
      let diff = Math.abs(p.brng - center); if (diff > 180) diff = 360 - diff;
      if (diff > half) continue;
      const err = Math.abs(p.dist - r) + diff * 25 - p.w * 1500; // class weight prefers main roads
      if (err < bestErr[s]) { bestErr[s] = err; best[s] = p; }
    }
  }
  const wps = best.filter(Boolean);
  if (wps.length < 3) return null;
  wps.sort((a, b) => a.brng - b.brng);
  return [[hlng, hlat], ...wps.map(p => [p.lng, p.lat]), [hlng, hlat]];
}
/* Geometric ring fallback when there isn't enough ridden data near a sector. */
function rbGeoRing(hlat, hlng, r, n, rot) {
  const c = [[hlng, hlat]];
  for (let i = 0; i < n; i++) {
    const b = (rot + i * 360 / n) * Math.PI / 180;
    c.push([hlng + (r * Math.sin(b)) / (111320 * Math.cos(hlat * Math.PI / 180)), hlat + (r * Math.cos(b)) / 111320]);
  }
  c.push([hlng, hlat]);
  return c;
}

/* Build the "start area" dropdown from the start points of recent activities,
   de-duplicated by rough location, plus a live-GPS option. */
function rbBuildStartOptions() {
  const sel = document.getElementById('rb-start');
  if (!sel || sel.dataset.built) return;
  let html = '<option value="' + rbHome() + '">🏠 Home (start &amp; finish)</option>'
           + '<option value="geo">📍 My current location (GPS)</option>';
  const seen = new Set();
  for (const a of (typeof acts !== 'undefined' ? acts : [])) {
    const ll = a.start_latlng;
    if (!ll || ll.length !== 2) continue;
    const key = ll[0].toFixed(2) + ',' + ll[1].toFixed(2);
    if (seen.has(key)) continue;
    seen.add(key);
    const where = a.location_city || a.name || 'Activity start';
    html += `<option value="${ll[0]},${ll[1]}">${rbEsc(where)}</option>`;
    if (seen.size >= 15) break;
  }
  sel.innerHTML = html;
  if (_rbHome) sel.dataset.built = '1';   // no activities yet: build again next time
}

/* ── Remember last-used inputs ── */
function rbSavePrefs() {
  try {
    localStorage.setItem('route_prefs', JSON.stringify({
      dist: _rbVal('rb-dist'), sport: _rbVal('rb-sport'), start: _rbVal('rb-start'),
      elev: _rbVal('rb-elev'), tol: _rbVal('rb-tol'),
    }));
  } catch {}
}
function rbRestorePrefs() {
  let p; try { p = JSON.parse(localStorage.getItem('route_prefs') || '{}'); } catch { p = {}; }
  _rbSetVal('rb-dist', p.dist); _rbSetVal('rb-sport', p.sport); _rbSetVal('rb-start', p.start);
  _rbSetVal('rb-elev', p.elev); _rbSetVal('rb-tol', p.tol);
}

/* ── Remember generated routes (history) ── */
function rbLoadHistory() {
  try { const a = JSON.parse(localStorage.getItem('route_history') || '[]'); return Array.isArray(a) ? a : []; }
  catch { return []; }
}
function rbSaveHistory(list) {
  // Keep every loved route; cap the rest (newest first). On quota errors, drop
  // the oldest NON-loved entry first so favourites are never lost.
  const cap = 30;
  const favCount = list.filter(r => r.fav).length;
  let kept = 0;
  let arr = list.filter(r => r.fav || (++kept <= cap - favCount));
  while (arr.length) {
    try { localStorage.setItem('route_history', JSON.stringify(arr)); return; }
    catch {
      let idx = -1;
      for (let i = arr.length - 1; i >= 0; i--) { if (!arr[i].fav) { idx = i; break; } }
      arr.splice(idx === -1 ? arr.length - 1 : idx, 1);
    }
  }
  try { localStorage.removeItem('route_history'); } catch {}
}
function rbPushHistory(route) {
  const list = rbLoadHistory();
  const id = Date.now();
  list.unshift({
    id, ts: id, name: route.name || 'Route', sport: route.sport, target: route.target,
    distance: route.distance, ascent: route.ascent || 0, descent: route.descent || 0,
    coordinates: route.coordinates,
  });
  rbSaveHistory(list);
  rbRenderHistory();
  return id;
}
function rbUpdateHistoryName(id, name) {
  const list = rbLoadHistory();
  const e = list.find(r => r.id === id);
  if (e) { e.name = name; rbSaveHistory(list); rbRenderHistory(); }
}
function rbDeleteHistory(id) {
  rbSaveHistory(rbLoadHistory().filter(r => r.id !== id));
  rbRenderHistory();
}
function rbToggleFav(id) {
  const list = rbLoadHistory();
  const e = list.find(r => r.id === id);
  if (e) { e.fav = !e.fav; rbSaveHistory(list); rbRenderHistory(); }
}
function rbClearHistory() {
  if (!confirm('Clear generation history? Loved routes (♥) are kept.')) return;
  rbSaveHistory(rbLoadHistory().filter(r => r.fav)); // keep only loved routes
  rbRenderHistory();
}
function rbRenderHistory() {
  const el = document.getElementById('rb-history');
  if (!el) return;
  let list = rbLoadHistory();
  if (!list.length) { el.innerHTML = ''; return; }
  list = [...list].sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0)); // loved routes first
  el.innerHTML =
    `<div class="rb-hist-head"><span>Generation history (${list.length})</span><button class="rb-hist-clear" onclick="rbClearHistory()">Clear history</button></div>` +
    list.map(r => `<div class="rb-hist-item">
      <button class="rb-hist-main" onclick="rbLoadFromHistory(${r.id})" title="Load on map">
        <span class="rb-hist-name">${rbEsc(r.name)}</span>
        <span class="rb-hist-meta">${rbSportLabel(r.sport)} · ${fmtKm(r.distance)} ${distUnit()} · ${Math.round(elevVal(r.ascent || 0)).toLocaleString()} ${elevUnit()} · ${fmtDt(r.ts)}</span>
      </button>
      <button class="rb-hist-fav${r.fav ? ' on' : ''}" onclick="rbToggleFav(${r.id})" title="${r.fav ? 'Loved, click to remove' : 'Love this route (keeps it when clearing)'}" aria-label="Love">${r.fav ? '♥' : '♡'}</button>
      <button class="rb-hist-del" onclick="rbDeleteHistory(${r.id})" title="Delete" aria-label="Delete">✕</button>
    </div>`).join('');
}
function rbLoadFromHistory(id) {
  const r = rbLoadHistory().find(x => x.id === id);
  if (!r) return;
  _rbRoute = { coordinates: r.coordinates, distance: r.distance, ascent: r.ascent, descent: r.descent, name: r.name, sport: r.sport, target: r.target, histId: r.id };
  rbDrawRoute(_rbRoute);
  rbShowStats(_rbRoute);
  document.getElementById('rb-ai').innerHTML = `<div class="rb-ai-name">${rbEsc(r.name)}</div>`;
  document.getElementById('rb-download').disabled = false;
  rbStatus('Loaded a saved route, download the GPX, or generate a new one.', 'ok');
}

function rbStatus(msg, cls) {
  const el = document.getElementById('rb-status');
  if (!el) return;
  el.className = 'rb-status' + (cls ? ' ' + cls : '');
  el.innerHTML = msg || '';
}

/* Resolve the chosen start to {lat,lng}. Uses geolocation for the GPS option. */
function rbResolveStart() {
  const v = _rbVal('rb-start') || 'geo';
  if (v !== 'geo') {
    const [lat, lng] = v.split(',').map(Number);
    return Promise.resolve({ lat, lng });
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Geolocation is not available. Pick a start from the list instead.'));
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Could not get your location. Allow location access or pick a start from the list.')),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

async function rbToken() {
  try { if (isTokenExpired()) await doRefresh(); } catch {}
  return localStorage.getItem('strava_access_token');
}

/* One candidate request, with a hard timeout so it can never hang the UI. */
async function rbFetchRoute(body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 35000);
  try {
    const r = await fetch('/api/route', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, data };
  } finally { clearTimeout(t); }
}

/* "Loopiness": enclosed area ÷ perimeter² on the route polygon. A real circuit
   encloses a lot of area (≈0.08 for a perfect circle); an out-and-back / U-turn
   "bolak-balik" route retraces itself and encloses ≈0. Used to reject the weird
   back-and-forth routes. Planar (degrees) — fine for ranking small loops. */
function rbLoopiness(coords) {
  if (!coords || coords.length < 4) return 0;
  let area = 0, per = 0;
  for (let i = 0; i < coords.length; i++) {
    const a = coords[i], b = coords[(i + 1) % coords.length];
    area += a[0] * b[1] - b[0] * a[1];
    per += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return per > 0 ? Math.abs(area) / 2 / (per * per) : 0;
}

/* "Backtrack" fraction: how much the route retraces itself — out-and-back tails
   and little detour spurs (the "muter balik" problem). For each sampled point,
   check if a NON-adjacent earlier point is within ~45 m (i.e. the road is reused).
   0 = clean loop, higher = more spurs/U-turns. Used to reject ugly candidates. */
function rbBacktrack(coords) {
  if (!coords || coords.length < 8) return 0;
  const step = Math.max(1, Math.floor(coords.length / 150));
  const s = [];
  for (let i = 0; i < coords.length; i += step) s.push(coords[i]);
  const R = 6371000, rad = Math.PI / 180;
  let hits = 0;
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 3; j < s.length - (i === 0 ? 1 : 0); j++) { // skip the start/end closure
      const dlat = (s[j][1] - s[i][1]) * rad;
      const dlng = (s[j][0] - s[i][0]) * rad * Math.cos(s[i][1] * rad);
      if (Math.sqrt(dlat * dlat + dlng * dlng) * R < 45) { hits++; break; }
    }
  }
  return hits / s.length;
}
/* Combined quality score for a candidate: rounder loop is better, retracing is
   bad. Higher = a more sensible circuit. */
function rbScore(c) { return c.loop * 1000 - c.back * 60; }

/* Let the AI Coach provider (DeepSeek by default) pick the best finalist.
   Returns an index, or -1 if AI isn't available / fails (caller falls back). */
async function rbAIPickIndex(cands, opts) {
  const pm = (typeof aiProviderModel === 'function') ? aiProviderModel() : null;
  if (!pm || cands.length < 2) return -1;
  const lines = cands.map((c, i) =>
    `${i}: ${(c.distance / 1000).toFixed(1)}km, climb ${Math.round(c.ascent || 0)}m, loopScore ${(c.loop * 1000).toFixed(1)}, spurScore ${(c.back * 100).toFixed(0)}`
  ).join('\n');
  const prompt =
    `You pick the best ${rbSportLabel(opts.sport)} loop for a rider. Target ≈${opts.dist} km, ` +
    `elevation preference: ${opts.elev}. STRONGLY prefer a sensible round circuit: high loopScore ` +
    `(rounder) AND low spurScore (spurScore = how much the route retraces itself / back-and-forth / ` +
    `U-turns, lower is much better, reject high ones), close to the target distance and matching the ` +
    `elevation preference. Candidates:\n${lines}\n` +
    `Reply with ONLY the index number of your pick.`;
  try {
    const token = await rbToken();
    const r = await fetch('/api/ai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, provider: pm.provider, model: pm.model, messages: [{ role: 'user', content: prompt }] }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.text) return -1;
    const m = d.text.match(/\d+/);
    const idx = m ? parseInt(m[0], 10) : -1;
    return (idx >= 0 && idx < cands.length) ? idx : -1;
  } catch { return -1; }
}

async function routeGenerate() {
  const btn = document.getElementById('rb-generate');
  const dist = Math.max(2, Math.min(200, parseFloat(_rbVal('rb-dist')) || 0));
  const sport = _rbVal('rb-sport') || 'ride';
  const elev = _rbVal('rb-elev') || 'any';
  const tol = (parseInt(_rbVal('rb-tol'), 10) || 15) / 100;
  if (!dist) { rbStatus('Enter a distance first.', 'err'); return; }
  rbSavePrefs();

  btn.disabled = true;
  document.getElementById('rb-download').disabled = true;
  _rbRoute = null;
  rbStatus('<span class="rb-spin"></span> Finding your start…');

  let start;
  try { start = await rbResolveStart(); }
  catch (e) { rbStatus(e.message, 'err'); btn.disabled = false; return; }

  const token = await rbToken();
  const targetM = dist * 1000;

  // Build a waypoint pool that PREFERS main roads (OSM trunk/primary/secondary,
  // class-weighted) and falls back to roads you've ridden, then a geometric ring.
  rbStatus('<span class="rb-spin"></span> Loading main-road map (first time can take ~10s)…');
  const mainRaw = await rbMainRoadPoints(start.lat, start.lng); // [] if Overpass unavailable
  const wpPool = [
    ...mainRaw.map(p => rbTag(start.lat, start.lng, p[0], p[1], p[2])),
    ...rbAllPoints().map(p => rbTag(start.lat, start.lng, p[0], p[1], 0.5)),
  ];

  rbStatus('<span class="rb-spin"></span> Building loops on main roads…');
  // Several radius scales + rotations bracket the target distance and add variety;
  // route through the waypoints on real roads (proper circuits, not back-and-forth).
  const combos = [];
  for (const sc of [0.5, 0.65, 0.8]) for (const rot of [0, 24, 48]) {
    const r = targetM / (2 * Math.PI) * sc;
    const coords = rbPickWaypoints(wpPool, start.lat, start.lng, r, 6, rot) || rbGeoRing(start.lat, start.lng, r, 6, rot);
    combos.push(coords);
  }
  const results = await Promise.allSettled(combos.map(coords =>
    rbFetchRoute({ token, sport, coordinates: coords, radiuses: coords.map(() => 5000) })
  ));

  const cands = [];
  let lastErr = null;
  for (const res of results) {
    if (res.status !== 'fulfilled') continue; // aborted/network — ignore
    const { ok, data } = res.value;
    if (ok && data.coordinates && data.coordinates.length > 1) {
      data.loop = rbLoopiness(data.coordinates);
      data.back = rbBacktrack(data.coordinates);
      cands.push(data);
    } else if (!ok) lastErr = data;
  }
  if (!cands.length) {
    rbStatus(lastErr ? rbErr(lastErr) : 'No route could be generated from that point. Try another start or distance.', 'err');
    btn.disabled = false; return;
  }

  // Candidates close enough to the target distance (fall back to the 3 closest).
  const within = cands.filter(c => Math.abs(c.distance - targetM) / targetM <= tol);
  const pool = within.length ? within
    : [...cands].sort((a, b) => Math.abs(a.distance - targetM) - Math.abs(b.distance - targetM)).slice(0, 3);
  // Best quality first: rounder loops with the least retracing/spurs.
  const finalists = [...pool].sort((a, b) => rbScore(b) - rbScore(a)).slice(0, 4);
  // Heuristic default per elevation preference (used if AI can't pick).
  let hi = 0;
  if (elev === 'flat')       hi = finalists.reduce((bi, c, i, a) => c.ascent < a[bi].ascent ? i : bi, 0);
  else if (elev === 'hilly') hi = finalists.reduce((bi, c, i, a) => c.ascent > a[bi].ascent ? i : bi, 0);

  rbStatus('<span class="rb-spin"></span> Choosing the best loop…');
  let idx = await rbAIPickIndex(finalists, { dist, sport, elev });
  if (idx < 0) idx = hi;
  const pick = finalists[idx];

  pick.sport = sport;
  pick.target = targetM;
  pick.name = `${Math.round(dist)} ${distUnit()} ${RB_SPORT_WORD[sport] || 'ride'} loop`; // until AI renames
  _rbRoute = pick;
  rbDrawRoute(pick);
  rbShowStats(pick);
  pick.histId = rbPushHistory(pick);           // remember it now (AI may rename it shortly)
  rbStatus(within.length ? 'Route ready, download the GPX or generate again for a different loop.'
                         : 'Closest match shown (none hit your tolerance), try a wider tolerance or different start.', within.length ? 'ok' : '');
  document.getElementById('rb-download').disabled = false;
  btn.disabled = false;

  // Optional AI naming/description — only if a provider is configured.
  rbNameRoute(pick, { dist, sport, elev });
}

function rbDrawRoute(route) {
  const el = document.getElementById('rb-map');
  if (!el || !window.L) return;
  const latlngs = route.coordinates.map(c => [c[1], c[0]]);
  if (!_rbMap) {
    _rbMap = L.map(el, { zoomControl: true, scrollWheelZoom: true, attributionControl: false });
    addBasemap(_rbMap,{switcher:true});
  }
  if (_rbLine) { try { _rbMap.removeLayer(_rbLine); } catch {} }
  // Group the route line + start marker so they draw, fit and clear together.
  _rbLine = L.featureGroup([
    L.polyline(latlngs, { color: '#FC4C02', weight: 4, opacity: .95 }),
    L.circleMarker(latlngs[0], { radius: 6, color: '#22c55e', fillColor: '#22c55e', fillOpacity: 1, weight: 0 }),
  ]).addTo(_rbMap);
  setTimeout(() => { try { _rbMap.invalidateSize(); _rbMap.fitBounds(_rbLine.getBounds(), { padding: [24, 24] }); } catch {} }, 120);
}

function rbShowStats(route) {
  const asc = Math.round(elevVal(route.ascent || 0));
  document.getElementById('rb-stats').innerHTML = `
    <div class="rb-stat"><div class="rb-stat-v">${fmtKm(route.distance)}</div><div class="rb-stat-l">${distUnit()}</div></div>
    <div class="rb-stat"><div class="rb-stat-v">${asc.toLocaleString()}</div><div class="rb-stat-l">${elevUnit()} climb</div></div>
    <div class="rb-stat"><div class="rb-stat-v">${route.coordinates.length}</div><div class="rb-stat-l">points</div></div>`;
}

/* Ask the AI Coach provider for a name + one-line description (best-effort). */
async function rbNameRoute(route, opts) {
  const aiBox = document.getElementById('rb-ai');
  if (!aiBox) return;
  aiBox.innerHTML = '';
  // Reuse the AI Coach provider/model if that helper is loaded.
  const pm = (typeof aiProviderModel === 'function') ? aiProviderModel() : null;
  if (!pm) return;

  const place = document.getElementById('rb-start')?.selectedOptions?.[0]?.textContent || 'the start';
  const ascDisp = Math.round(elevVal(route.ascent || 0)) + ' ' + elevUnit();
  const langLine = (typeof aiLangLine === 'function') ? aiLangLine() : '';
  const prompt = `Name a ${rbSportLabel(opts.sport)} route loop and describe it in one short sentence. ` +
    `It is ${fmtKm(route.distance)} ${distUnit()} long with ${ascDisp} of climbing, starting near "${place}". ` +
    `Elevation preference: ${opts.elev}. ${langLine}Reply EXACTLY as two lines:\nName: <max 4 words>\nDesc: <one sentence>`;

  aiBox.innerHTML = '<span class="rb-spin"></span> ' + ((typeof tr==='function')?tr('Naming your route…'):'Naming your route…') + '';
  try {
    const token = await rbToken();
    const r = await fetch('/api/ai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, provider: pm.provider, model: pm.model, messages: [{ role: 'user', content: prompt }] }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.text) { aiBox.innerHTML = ''; return; }
    const name = (data.text.match(/Name:\s*(.+)/i) || [])[1]?.trim();
    const desc = (data.text.match(/Desc:\s*(.+)/i) || [])[1]?.trim() || '';
    if (name && _rbRoute) { _rbRoute.name = name; if (_rbRoute.histId) rbUpdateHistoryName(_rbRoute.histId, name); }
    aiBox.innerHTML = `<div class="rb-ai-name">${rbEsc(name || (_rbRoute && _rbRoute.name))}</div>${desc ? `<div class="rb-ai-desc">${rbEsc(desc)}</div>` : ''}`;
  } catch { aiBox.innerHTML = ''; }
}

/* Build GPX 1.1 from the route's [lng,lat,ele] points and trigger a download. */
function routeDownloadGpx() {
  if (!_rbRoute || !_rbRoute.coordinates.length) return;
  const name = _rbRoute.name || 'Ascent route';
  const pts = _rbRoute.coordinates.map(c =>
    `<trkpt lat="${c[1].toFixed(6)}" lon="${c[0].toFixed(6)}">${c[2] != null ? `<ele>${(+c[2]).toFixed(1)}</ele>` : ''}</trkpt>`
  ).join('\n');
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Ascent: Strava Dashboard" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${rbEsc(name)}</name></metadata>
  <trk><name>${rbEsc(name)}</name><trkseg>
${pts}
  </trkseg></trk>
</gpx>`;
  const blob = new Blob([gpx], { type: 'application/gpx+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-|-$/g, '') + '.gpx';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* Map an /api/route error payload to a clear message. */
function rbErr(data) {
  const code = data && data.error;
  if (code === 'provider_not_configured') return 'Route engine isn\'t set up: add <code>' + ((data && data.envVar) || 'ORS_API_KEY') + '</code> in Vercel → Settings → Environment Variables, then redeploy.';
  if (code === 'not_authorized' || code === 'invalid_strava_token') return 'Your Strava session expired. Hit Refresh and try again.';
  if (code === 'provider_error') return 'The routing service rejected the request: ' + (data.detail || '') + '. Try a different start or distance.';
  return 'Could not generate a route right now. Try again shortly.';
}
