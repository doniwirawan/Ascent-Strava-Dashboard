/* ── STORY CARD ── */
// Repeated efforts as "200W × 3", from the ride's power stream (pcRepeats in
// power-curve.js). Power-meter rides only; '–' until the stream has loaded.
// Kept per stream because every template thumbnail asks for it on each redraw.
const _repsMemo = new WeakMap();
function _repsFor(a) {
  const p = ridePower(a), st = p && p.ftp && streamsCache[a.id], w = st && st.watts && st.watts.data;
  if (!w || !w.length) return null;
  let m = _repsMemo.get(st);
  if (!m || m.ftp !== p.ftp) { m = { ftp: p.ftp, r: pcRepeats(pcSeconds(w, st.time && st.time.data), p.ftp) }; _repsMemo.set(st, m); }
  return m.r;
}
function _fmtReps(a, kind) {
  const all = _repsFor(a), r = all && all[kind];
  return r ? Math.round(r.w / 5) * 5 + 'W\u00a0×\u00a0' + r.n : '–';   // no-break spaces: statVal() would shrink the count as a unit
}
const STAT_DEFS = [
  { key: 'distance', label: 'Distance', fmt: a => fmtD(a.distance || 0), unit: '' },
  { key: 'moving_time', label: 'Moving Time', fmt: a => fmtT(a.moving_time || 0), unit: '' },
  { key: 'pace', label: 'Pace', fmt: a => (typeof isSwim==='function' && isSwim(a)) ? _swimPace(a.average_speed || 0) + ' /100m' : fmtPace(a.average_speed || 0), unit: '', runOnly: true },
  { key: 'average_speed', label: 'Avg Speed', fmt: a => kmh(a.average_speed || 0) + ' ' + speedUnit(), unit: '' },
  { key: 'max_speed', label: 'Max Speed', fmt: a => cleanMax(a) ? kmh(cleanMax(a)) + ' ' + speedUnit() : '–', unit: '' },
  { key: 'average_heartrate', label: 'Avg Heart Rate', fmt: a => a.average_heartrate ? Math.round(a.average_heartrate) + ' bpm' : '–', unit: '' },
  { key: 'max_heartrate', label: 'Max Heart Rate', fmt: a => a.max_heartrate ? Math.round(a.max_heartrate) + ' bpm' : '–', unit: '' },
  { key: 'average_cadence', label: 'Avg Cadence', fmt: a => a.average_cadence ? (isRun(a) ? Math.round(a.average_cadence * 2) + ' spm' : Math.round(a.average_cadence) + ' rpm') : '–', unit: '' },
  { key: 'average_watts', label: 'Avg Power', fmt: a => a.average_watts ? Math.round(a.average_watts) + ' W' : '–', unit: '' },
  { key: 'norm_power', label: 'Norm Power', fmt: a => { const p = ridePower(a); return p && p.np ? Math.round(p.np) + ' W' : '–'; }, unit: '' },
  { key: 'max_watts', label: 'Max Power', fmt: a => { const p = ridePower(a); return p && p.max ? Math.round(p.max) + ' W' : '–'; }, unit: '' },
  { key: 'intervals', label: 'Intervals', fmt: a => _fmtReps(a, 'intervals'), unit: '' },
  { key: 'surges', label: 'Surges', fmt: a => _fmtReps(a, 'surges'), unit: '' },
  { key: 'w_per_kg', label: 'W/kg', fmt: a => { const p = ridePower(a); return p ? p.wkg.toFixed(2) + ' W/kg' : '–'; }, unit: '' },
  { key: 'intensity', label: 'Intensity (IF)', fmt: a => { const p = ridePower(a); return p && p.if ? p.if.toFixed(2) : '–'; }, unit: '' },
  { key: 'tss', label: 'TSS', fmt: a => { const p = ridePower(a); return p && p.tss ? Math.round(p.tss) : '–'; }, unit: '' },
  { key: 'total_elevation_gain', label: 'Elevation', fmt: a => fmtElev(a.total_elevation_gain || 0), unit: '' },
  { key: 'kilojoules', label: 'Energy', fmt: a => a.kilojoules ? Math.round(a.kilojoules) + ' kJ' : '–', unit: '' },
  { key: 'calories', label: 'Calories', fmt: a => a.calories ? Math.round(a.calories) + ' kcal' : '–', unit: '' },
  { key: 'suffer_score', label: 'Suffer Score', fmt: a => a.suffer_score || '–', unit: '' },
  { key: 'achievement_count', label: 'Achievements', fmt: a => a.achievement_count || 0, unit: '' },
];

let checkedStats = new Set(['distance', 'moving_time', 'pace', 'total_elevation_gain', 'average_heartrate', 'average_speed']);
let activeScheme = 'transp';
let customAccent = null; // override accent color
/* Graphs template: which streams to draw, split rows or one combined chart,
   time or distance along the bottom, and what sits above and below it */
const GRAPH_SERIES = [
  { k: 'velocity_smooth', name: 'Speed', col: '#ff6a1a' },
  { k: 'heartrate', name: 'Heart rate', col: '#ef4444' },
  { k: 'cadence', name: 'Cadence', col: '#22c55e' },
  { k: 'watts', name: 'Power', col: '#a855f7' },
  { k: 'altitude', name: 'Elevation', col: '#3b82f6' },
  { k: 'temp', name: 'Temperature', col: '#eab308' },
];
let graphOpts = { on: GRAPH_SERIES.map(s => s.k), mode: 'split', axis: 'time', top: 'both', bottom: 'stats' };
let activeLayout = 'strip';
let hideTitle = false, hideDate = false, hideRoute = false, hideLogo = false;
let hideTop = false;   // chart templates: draw only the bottom part
let collageCount = 30; // how many stickers the Collage layout scatters
let collageMinKm = 30; // Collage: only rides at least this many km (0 = all)
let collageClear = null; // Collage: normalized keep-clear box {x,y=centre, w,h}; null = default
let storyBgImage = null; // uploaded background image
let currentStreams = null; // altitude+distance streams for selected activity
const streamsCache = {}; // keyed by activity id

/* ── persist the whole story setup (layout, theme, stats, hidden parts) so the
   editor reopens exactly where you left off (positions live in customPos) ── */
function saveStorySettings() {
  try {
    localStorage.setItem('story_settings', JSON.stringify({
      layout: activeLayout, scheme: activeScheme, accent: customAccent,
      stats: [...checkedStats], hT: hideTitle, hD: hideDate, hR: hideRoute, hL: hideLogo, hTop: hideTop, gr: graphOpts,
      cc: collageCount, cmk: collageMinKm, cclr: collageClear,
    }));
  } catch {}
}
(function _loadStorySettings() {
  try {
    const o = JSON.parse(localStorage.getItem('story_settings') || 'null');
    if (!o) return;
    if (o.layout) activeLayout = o.layout;
    if (o.scheme) activeScheme = o.scheme;
    if ('accent' in o) customAccent = o.accent;
    if (Array.isArray(o.stats)) checkedStats = new Set(o.stats);
    hideTitle = !!o.hT; hideDate = !!o.hD; hideRoute = !!o.hR; hideLogo = !!o.hL; hideTop = !!o.hTop;
    if (o.gr && Array.isArray(o.gr.on)) graphOpts = { ...graphOpts, ...o.gr };
    if (typeof o.cc === 'number') collageCount = o.cc;
    if (typeof o.cmk === 'number') collageMinKm = o.cmk;
    if (o.cclr && typeof o.cclr.x === 'number') collageClear = o.cclr;
  } catch {}
})();

/* ── SCHEMES — sleek dark / minimal palette ──
   All cards are solid colours (gradients only render in the strava layout),
   near-black surfaces, soft off-white text, low-chroma muted tones and
   hairline dividers for a calm, modern look. transp.card stays 'transparent'
   and white.card keeps 'rgba(255,255,255' — the strava/ink layouts detect a
   light card by string-matching those. */
const SCHEMES = {
  transp:   { card: 'transparent',          text: '#ffffff', muted: 'rgba(255,255,255,0.5)',  icon: 'rgba(255,255,255,0.7)', div: 'rgba(255,255,255,0.12)', accent: '#FC4C02', bg: 'transparent' },
  dark:     { card: 'rgba(14,14,16,0.98)',  text: '#f4f4f5', muted: '#7a7a83', icon: '#9a9aa3', div: 'rgba(255,255,255,0.08)', accent: '#FC4C02', bg: 'transparent' },
  graphite: { card: 'rgba(24,24,27,0.98)',  text: '#e4e4e7', muted: '#71717a', icon: '#a1a1aa', div: 'rgba(255,255,255,0.07)', accent: '#fafafa', bg: 'transparent' },
  black:    { card: 'rgba(0,0,0,0.985)',    text: '#fafafa', muted: '#5a5a5a', icon: '#7a7a7a', div: 'rgba(255,255,255,0.06)', accent: '#FC4C02', bg: 'transparent' },
  white:    { card: 'rgba(255,255,255,0.98)', text: '#0a0a0a', muted: '#a1a1aa', icon: '#52525b', div: '#ececef', accent: '#FC4C02', bg: 'transparent' },
  night:    { card: 'rgba(12,14,24,0.98)',  text: '#dfe3f0', muted: '#5a6178', icon: '#7681a0', div: 'rgba(160,180,255,0.08)', accent: '#7c8fff', bg: 'transparent' },
  slate:    { card: 'rgba(16,20,28,0.98)',  text: '#dde4f0', muted: '#5c6a82', icon: '#7a8aa6', div: 'rgba(140,170,210,0.08)', accent: '#64a0ff', bg: 'transparent' },
  forest:   { card: 'rgba(12,18,14,0.98)',  text: '#d4e6d6', muted: '#5a7560', icon: '#7a9a80', div: 'rgba(120,190,140,0.08)', accent: '#4caf6a', bg: 'transparent' },
  plum:     { card: 'rgba(20,10,24,0.98)',  text: '#ebd9f5', muted: '#6a5878', icon: '#9a7aae', div: 'rgba(190,140,255,0.08)', accent: '#b07cff', bg: 'transparent' },
  orange:   { card: 'rgba(252,76,2,0.98)',  text: '#ffffff', muted: 'rgba(255,255,255,0.7)', icon: '#ffffff', div: 'rgba(255,255,255,0.18)', accent: '#ffffff', bg: 'transparent' },
  cream:    { card: 'rgba(236,231,220,0.98)', text: '#101010', muted: '#6b6659', icon: '#3a382f', div: 'rgba(0,0,0,0.12)', accent: '#101010', bg: 'transparent', light: true },
  blush:    { card: 'rgba(10,10,10,0.98)',  text: '#ffffff', muted: '#8a8a8a', icon: '#f2b8c6', div: 'rgba(255,255,255,0.1)', accent: '#f2b8c6', bg: 'transparent' },
};

/* ── icon ── */
const STAT_ICONS = { distance: 'distance', moving_time: 'time', pace: 'speed', average_speed: 'speed', max_speed: 'speed', average_heartrate: 'hr', max_heartrate: 'hr', average_cadence: 'cadence', average_watts: 'power', intervals: 'power', surges: 'power', total_elevation_gain: 'elev', kilojoules: 'power', calories: 'fire', suffer_score: 'hr', achievement_count: 'star' };

/* ── get resolved scheme ── */
function getScheme() {
  const s = { ...SCHEMES[activeScheme] || SCHEMES.transp };
  if (customAccent) { s.accent = customAccent; }
  return s;
}

/* ── stat value helper ── */
function statVal(s, act) { const v = String(s.fmt(act)); const p = v.split(' '); return { num: p[0], unit: p.slice(1).join(' ') }; }

/* whether a stat is relevant to this activity — e.g. Pace only makes sense for
   runs, so it's hidden (and never rendered) on rides/other activities */
// The pace stat suits any pace sport (run / walk / swim), not just runs.
function statApplies(s, act) {
  if (!s.runOnly) return true;
  return !!act && (isRun(act) || (typeof isWalk==='function' && isWalk(act)) || (typeof isSwim==='function' && isSwim(act)));
}

/* ── adapt the shown stats to the activity type (runs → pace/cadence,
   rides → speed/power, power-meter rides → NP and W/kg). Only re-picks when the sport category changes, so
   manual tweaks within the same sport are preserved. Returns true if it
   changed the selection. ── */
let _lastStatType = null;
function adaptStatsToActivity(act) {
  if (!act) return false;
  const t = isRun(act) ? 'run'
    : isRide(act) ? (act.device_watts === true ? 'ride-power' : 'ride')
    : (typeof isSwim==='function' && isSwim(act)) ? 'swim'
    : (typeof isWalk==='function' && isWalk(act)) ? 'walk'
    : 'other';
  if (t === _lastStatType) return false;
  _lastStatType = t;
  if (t === 'run')       checkedStats = new Set(['distance', 'moving_time', 'pace', 'total_elevation_gain', 'average_heartrate', 'average_cadence']);
  else if (t === 'ride-power') checkedStats = new Set(['distance', 'moving_time', 'average_speed', 'total_elevation_gain', 'norm_power', 'w_per_kg']);
  else if (t === 'ride') checkedStats = new Set(['distance', 'moving_time', 'average_speed', 'total_elevation_gain', 'average_heartrate', 'average_watts']);
  else if (t === 'swim') checkedStats = new Set(['distance', 'moving_time', 'pace', 'average_heartrate', 'calories']);
  else if (t === 'walk') checkedStats = new Set(['distance', 'moving_time', 'pace', 'total_elevation_gain', 'average_heartrate', 'calories']);
  else                   checkedStats = new Set(['distance', 'moving_time', 'average_speed', 'total_elevation_gain', 'average_heartrate', 'calories']);
  return true;
}

/* ── CUSTOM LAYOUT — free drag-and-place of every element ── */
let customEditMode = true; // draw drag affordances on the main canvas (never in export)
let customSel = new Set(); // ids of currently group-selected elements (transient)
let customPos = _loadCustomPos();
function _defaultCustomPos() {
  return {
    title: { x: 0.5, y: 0.09 },
    date:  { x: 0.5, y: 0.14 },
    route: { x: 0.5, y: 0.44, w: 0.82, h: 0.40 },
    logo:  { x: 0.5, y: 0.95 },
    stats: {},
  };
}
function _loadCustomPos() {
  try { const o = JSON.parse(localStorage.getItem('story_custom_pos') || 'null'); return (o && o.title && o.route) ? o : _defaultCustomPos(); }
  catch { return _defaultCustomPos(); }
}
function saveCustomPos() { try { localStorage.setItem('story_custom_pos', JSON.stringify(customPos)); } catch {} }
function resetCustomPos() { customPos = _defaultCustomPos(); saveCustomPos(); }
// give any newly-selected stat a sensible starting slot (3-col grid, lower third)
function ensureCustomPositions(selected) {
  selected.forEach(s => {
    if (!customPos.stats[s.key]) {
      const i = Object.keys(customPos.stats).length, col = i % 3, row = Math.floor(i / 3);
      customPos.stats[s.key] = { x: 0.22 + col * 0.28, y: 0.70 + row * 0.11 };
    }
  });
}

/* ── LAYOUTS ── */
const LAYOUTS = [
  { id: 'custom', name: 'Custom' },
  { id: 'strava', name: 'Strava' },
  { id: 'strip', name: 'Strip' },
  { id: 'grid', name: 'Grid' },
  { id: 'hero', name: 'Hero' },
  { id: 'map', name: 'Map' },
  { id: 'collage', name: 'Collage' },
  { id: 'minimal', name: 'Minimal' },
  { id: 'splits', name: 'Splits' },
  { id: 'split', name: 'Split' },
  { id: 'stacked', name: 'Stacked' },
  { id: 'cinema', name: 'Cinema' },
  { id: 'neon', name: 'Neon' },
  { id: 'sport', name: 'Sport' },
  { id: 'gradient', name: 'Gradient' },
  { id: 'badge', name: 'Badge' },
  { id: 'tiles', name: 'Tiles' },
  { id: 'ink', name: 'Ink' },
  { id: 'nightrun', name: 'Night Run' },
  { id: 'explorer', name: 'Explorer' },
  { id: 'topo', name: 'Topo' },
  { id: 'graphic', name: 'Graphic' },
  { id: 'field', name: 'Field' },
  { id: 'badgewave', name: 'Badge Wave' },
  { id: 'poster', name: 'Poster' },
  { id: 'ticket', name: 'Ticket' },
  { id: 'corners', name: 'Corners' },
  { id: 'bands', name: 'Bands' },
  { id: 'bigstat', name: 'Big Stat' },
  { id: 'frame', name: 'Frame' },
  { id: 'pace', name: 'Pace' },
  { id: 'column', name: 'Column' },
  { id: 'sky', name: 'Sky' },
  { id: 'outline', name: 'Outline' },
  { id: 'street', name: 'Street' },
  { id: 'photo', name: 'Photo' },
  { id: 'polaroid', name: 'Polaroid' },
  { id: 'cover', name: 'Cover' },
  { id: 'numbers', name: 'Numbers' },
  { id: 'climb', name: 'Climb' },
  { id: 'power', name: 'Power' },
  { id: 'ridge', name: 'Ridge' },
  { id: 'receipt', name: 'Receipt' },
  { id: 'board', name: 'Board' },
  { id: 'odometer', name: 'Odometer' },
  { id: 'logbook', name: 'Logbook' },
  { id: 'stamp', name: 'Stamp' },
  { id: 'facts', name: 'Facts' },
  { id: 'postcard', name: 'Postcard' },
  { id: 'label', name: 'Label' },
  { id: 'chrono', name: 'Chrono' },
  { id: 'gauge', name: 'Gauge' },
  { id: 'zones', name: 'Zones' },
  { id: 'peaks', name: 'Peaks' },
  { id: 'calendar', name: 'Calendar' },
  { id: 'pixel', name: 'Pixel' },
  { id: 'blueprint', name: 'Blueprint' },
  { id: 'record', name: 'Record' },
  { id: 'tank', name: 'Tank' },
  { id: 'spread', name: 'Spread' },
  { id: 'efforts', name: 'Efforts' },
  { id: 'bib', name: 'Bib' },
  { id: 'besteffort', name: 'Best Effort' },
  { id: 'topclimb', name: 'Top Climb' },
  { id: 'heart', name: 'Heart' },
  { id: 'cadence', name: 'Cadence' },
  { id: 'speed', name: 'Speed' },
  { id: 'slope', name: 'Slope' },
  { id: 'drift', name: 'Drift' },
  { id: 'graphs', name: 'Graphs' },

];
