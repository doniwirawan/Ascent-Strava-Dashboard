/* ── AI COACH ──────────────────────────────────────────────────────────────
   Sends a COMPACT aggregated summary of `acts` (not the raw 200 activities) to
   the /api/ai serverless proxy, which forwards to DeepSeek. Small payloads keep
   each request cheap. The proxy holds the key and gates access to the owner. */

const AI_SYS =
  'You are a concise, encouraging endurance-sports coach analysing ONE athlete\'s ' +
  'Strava history. Use only the numbers in the provided JSON. Never invent data. ' +
  'Reply in short markdown (a heading or two, bullets). Stay under ~250 words unless ' +
  'asked for more. Distances are km, elevation m, durations as given, speed km/h. ' +
  'avg_kmh is average speed, max_kmh is peak/top speed. Never confuse the two. ' +
  '`fastest_rides_all_time` covers the ENTIRE history; `recent` is only the latest activities. ' +
  'If a `sleep` object is present it is real measured sleep (Huawei TruSleep) joined to the training ' +
  'history, read its `_README` before using it. Sleep durations are MINUTES, and a night is labelled ' +
  'by the morning of waking, so `sleep_before_min` is the sleep going INTO that ride and ' +
  '`sleep_after_min` is the recovery sleep following it. When asked about recovery, tiredness, ' +
  'form or why a ride felt hard, USE the sleep data and connect it to the training numbers. ' +
  'Respect the sample sizes and correlations given: call a relationship weak when |r| < 0.2, ' +
  'and never state a causal claim the data does not support. ' +
  'Rides with an `indoor` field (Zwift, MyWhoosh…) were ridden on a smart trainer: their power, heart rate and ' +
  'time are real, but speed and distance are game physics. Never compare their speed with outdoor rides. ' +
  'If `training_plan` is present it is the athlete’s own plan (event, this week’s TSS target, the next 14 days ' +
  'of planned workouts), read its `_README` and coach against it.';

/* AI insights follow the app's language switch: Indonesian when the UI is in
   `id` mode, English otherwise. Evaluated per request (window.LANG can change at
   runtime), so it can't be baked into the AI_SYS const above. */
function aiLangLine() {
  return (typeof window !== 'undefined' && window.LANG === 'id')
    ? 'Reply entirely in natural Bahasa Indonesia; keep numbers, units and proper nouns unchanged. '
    : 'Always reply in English. ';
}

/* Inline SVG used wherever the assistant is represented (no emoji). */
const AI_ICON = '<svg class="ai-icon-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l1.5 4.1 4.1 1.5-4.1 1.5L12 13.8l-1.5-4.1L6.4 8.2l4.1-1.5L12 2.6zM18.5 12l.85 2.35 2.35.85-2.35.85-.85 2.35-.85-2.35-2.35-.85 2.35-.85L18.5 12zM5.4 12.6l.75 2.05 2.05.75-2.05.75-.75 2.05-.75-2.05L4.6 15.4l2.05-.75L5.4 12.6z"/></svg>';

/* Credit appended to captions written via the app, so they're identifiable. */
/* Caption tone. 'spicy' and 'savage' roast the weakest numbers like a mate in the
   group chat; none of them touch looks, body, or anything personal. */
const AI_ROAST_LEVELS = ['off', 'light', 'spicy', 'savage'];
function aiToneLine(level) {
  const lv = level === true ? 'spicy' : level === false ? 'off' : (AI_ROAST_LEVELS.includes(level) ? level : 'spicy');
  if (lv === 'off') return 'Keep an upbeat, motivating tone. ';
  if (lv === 'light') return 'Be fun and witty with a light, good-natured roast of the effort. ';
  const base = 'ROAST me in first person like a friend in the group chat who just opened my file: specific, sharp, funny. '
    + 'Find the weakest or most ridiculous number and go after it. A slow average speed, a long "stopped_min" (café stop longer than the riding?), low cadence, a short distance, barely any elevation, a high heart rate for a gentle pace. And twist the good numbers into backhanded compliments. '
    + 'Use exaggeration and absurd comparisons (a scooter, a pensioner on a sunday stroll, a sloth, a delivery driver), one punchline per sentence, no explaining the joke. '
    + 'Keep the real numbers in. Never mock body, weight, looks, age, gender, race, religion or money; no slurs. ';
  return lv === 'savage'
    ? base + 'Go savage: merciless deadpan, brutal comic timing, mild swearing is fine (damn, hell). End the description with a one-line burn. '
    : base + 'Spicy, not cruel: PG-13, no swearing. ';
}
function aiRoastSelect(id, level) {
  const labels = { off: 'No roast', light: 'Light roast', spicy: 'Spicy roast', savage: 'Savage roast' };
  return '<select id="' + id + '" class="ai-cap-roast-sel" aria-label="Roast level">' + AI_ROAST_LEVELS.map(l => '<option value="' + l + '"' + (l === level ? ' selected' : '') + '>' + labels[l] + '</option>').join('') + '</select>';
}

function aiCredit(desc, isAI) {
  desc = (desc || '').trim();
  if (!desc || /Ascent Analytics/.test(desc)) return desc;
  const url = 'https://ascent-analytics.doniwirawan.xyz';
  return desc + (isAI ? `\n\n— AI-written by Ascent Analytics · ${url}` : `\n\n— by Ascent Analytics · ${url}`);
}

/* Persist edited acts (new names/descriptions) to the local + remote cache so a
   reload doesn't restore the old names. */
function aiSyncCache() {
  try { const aid = localStorage.getItem('strava_athlete_id'); if (aid && typeof cacheSave === 'function') cacheSave(acts, aid); } catch {}
}

/* ── Conversations ──
   Every chat is {id, title, ts, messages}. The list lives in localStorage
   ('ai_chats_v2') and, for the owner, in Supabase through /api/ai-chats, so the
   history follows you across devices. SAFE: only the question/answer text —
   never the API key or Strava tokens. */
let aiMessages = [];       // turns of the open conversation (display + context)
let aiChatId = null;       // its id; null = a new chat not saved yet
let aiSummaryCache = null; // rebuilt whenever data reloads (see clearAISummary)

function clearAISummary() { aiSummaryCache = null; }

const AI_CHATS_LS = 'ai_chats_v2', AI_DEL_LS = 'ai_chats_deleted';
const _aiTitle = msgs => { const u = msgs.find(m => m.role === 'user'); return (u ? u.content : 'Conversation').replace(/\s+/g, ' ').trim().slice(0, 60); };

function aiLoadChats() {
  try { const a = JSON.parse(localStorage.getItem(AI_CHATS_LS) || 'null'); if (Array.isArray(a)) return a; } catch {}
  // first run: bring over the popup's open chat and its saved ones
  let old = [], cur = [];
  try { old = JSON.parse(localStorage.getItem('ai_chats') || '[]') || []; } catch {}
  try { cur = JSON.parse(localStorage.getItem('ai_chat') || '[]') || []; } catch {}
  const chats = old.filter(c => c && Array.isArray(c.messages) && c.messages.length)
    .map(c => ({ id: String(c.id), title: c.title || _aiTitle(c.messages), ts: c.ts || Date.now(), messages: c.messages }));
  if (Array.isArray(cur) && cur.length) {
    const id = String(Date.now());
    chats.unshift({ id, title: _aiTitle(cur), ts: Date.now(), messages: cur });
    try { localStorage.setItem('ai_chat_open', id); } catch {} // it was the open one
  }
  aiSaveChats(chats);
  return chats;
}
function aiSaveChats(a) { try { localStorage.setItem(AI_CHATS_LS, JSON.stringify(a.slice(0, 200))); } catch {} }

// reopen the conversation that was open last time
(function () {
  const chats = aiLoadChats(); // first, so a migrated popup chat can set the open id
  let id = null; try { id = localStorage.getItem('ai_chat_open'); } catch {}
  const c = id && chats.find(x => x.id === id);
  if (c) { aiChatId = c.id; aiMessages = c.messages.slice(); }
})();

/* Save the open conversation (newest first) after every turn. */
function aiPersist() {
  if (!aiMessages.length) return;
  if (!aiChatId) aiChatId = String(Date.now());
  const chats = aiLoadChats().filter(c => c.id !== aiChatId);
  const chat = { id: aiChatId, title: _aiTitle(aiMessages), ts: Date.now(), messages: aiMessages.slice() };
  chats.unshift(chat);
  aiSaveChats(chats);
  try { localStorage.setItem('ai_chat_open', aiChatId); } catch {}
  aiRenderChatList();
  aiCloudPush(chat);
}

function aiRenderHistory() {
  const log = document.getElementById('aiLog');
  if (!log) return;
  log.innerHTML = '';
  aiMessages.forEach(m => aiAppend(m.role === 'user' ? 'user' : 'bot', aiMd(m.content)));
  log.scrollTop = log.scrollHeight;
}

/* "New chat" — the current one is already saved in the list. */
function aiNewChat() {
  aiChatId = null; aiMessages = [];
  try { localStorage.removeItem('ai_chat_open'); } catch {}
  aiRenderHistory(); aiRenderChatList();
  const i = document.getElementById('aiInput'); if (i) i.focus();
}
const aiClearChat = aiNewChat; // old name

function aiOpenChat(id) {
  const c = aiLoadChats().find(x => x.id === String(id));
  if (!c) return;
  aiChatId = c.id; aiMessages = c.messages.slice();
  try { localStorage.setItem('ai_chat_open', aiChatId); } catch {}
  aiRenderHistory(); aiRenderChatList();
}

function aiDeleteChat(id) {
  id = String(id);
  aiSaveChats(aiLoadChats().filter(c => c.id !== id));
  if (id === aiChatId) aiNewChat(); else aiRenderChatList();
  if (_aiCloudOn()) {
    // remember it until the cloud copy is gone too, so a later sync can't bring it back
    const del = _aiDeleted(); del.add(id); _aiDeletedSave(del);
    _aiCloud({ action: 'delete', id }).then(() => { const d = _aiDeleted(); d.delete(id); _aiDeletedSave(d); }).catch(() => {});
  }
}

function aiTimeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60); if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
  const d = Math.floor(h / 24); if (d < 7) return d + 'd ago';
  return new Date(ts).toLocaleDateString();
}

// sidebar of the AI Coach page: every conversation, newest first, grouped by day
function aiRenderChatList() {
  const wrap = document.getElementById('aiHistory');
  if (!wrap) return;
  const T = typeof tr === 'function' ? tr : (x => x);
  const chats = aiLoadChats();
  if (!chats.length) { wrap.innerHTML = '<div class="ai-hist-empty">' + T('No conversations yet, ask something to start one.') + '</div>'; return; }
  const day = ts => { const d = Math.floor((Date.now() - ts) / 864e5); return d < 1 ? T('Today') : d < 2 ? T('Yesterday') : d < 7 ? T('Previous 7 days') : d < 30 ? T('Previous 30 days') : T('Older'); };
  let last = '';
  wrap.innerHTML = chats.map(c => {
    const g = day(c.ts), head = g !== last ? '<div class="ai-hist-title">' + g + '</div>' : '';
    last = g;
    return head + '<div class="ai-hist-row' + (c.id === aiChatId ? ' on' : '') + '" role="button" tabindex="0" data-id="' + c.id + '">'
      + '<div class="ai-hist-info"><div class="ai-hist-name">' + (c.title || 'Conversation').replace(/</g, '&lt;') + '</div>'
      + '<div class="ai-hist-meta">' + aiTimeAgo(c.ts) + ' · ' + Math.ceil(c.messages.length / 2) + ' ' + T('messages') + '</div></div>'
      + '<button class="ai-hist-del" type="button" title="' + T('Delete') + '" data-del="' + c.id + '">✕</button></div>';
  }).join('');
  wrap.querySelectorAll('.ai-hist-row').forEach(r => {
    r.onclick = e => { if (e.target.dataset.del) { aiDeleteChat(e.target.dataset.del); return; } aiOpenChat(r.dataset.id); };
    r.onkeydown = e => { if (e.key === 'Enter') aiOpenChat(r.dataset.id); };
  });
}

/* ── cloud copy (owner only, like the sleep data) ── */
const _aiCloudOn = () => typeof _slpIsOwner === 'function' && _slpIsOwner();
function _aiDeleted() { try { return new Set(JSON.parse(localStorage.getItem(AI_DEL_LS) || '[]')); } catch { return new Set(); } }
function _aiDeletedSave(s) { try { localStorage.setItem(AI_DEL_LS, JSON.stringify([...s])); } catch {} }
function _aiSyncNote(t) { const el = document.getElementById('aiSync'); if (el) el.textContent = t; }

async function _aiCloud(body, retry) {
  const r = await fetch('/api/ai-chats', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: CONFIG.accessToken, ...body }) });
  if (r.status === 401 && !retry && typeof doRefresh === 'function') { await doRefresh(); return _aiCloud(body, true); }
  if (!r.ok) throw new Error('ai-chats ' + r.status);
  return r.json();
}

const _aiPushT = {};
function aiCloudPush(chat) {
  if (!_aiCloudOn()) return;
  clearTimeout(_aiPushT[chat.id]);
  _aiPushT[chat.id] = setTimeout(() => {
    const T = typeof tr === 'function' ? tr : (x => x);
    _aiCloud({ action: 'save', chat }).then(() => _aiSyncNote('☁ ' + T('Synced to the cloud')))
      .catch(() => _aiSyncNote(T('Saved on this device, cloud sync failed')));
  }, 600);
}

/* Merge the cloud list with this device's (newer copy of each chat wins),
   push what the cloud lacks, and finish deletes made while offline. */
let _aiSyncing = false;
async function aiCloudSync() {
  const T = typeof tr === 'function' ? tr : (x => x);
  if (!_aiCloudOn()) { _aiSyncNote(T('Saved on this device')); return; }
  if (_aiSyncing) return;
  _aiSyncing = true; _aiSyncNote(T('Syncing…'));
  try {
    const del = _aiDeleted();
    for (const id of del) { try { await _aiCloud({ action: 'delete', id }); del.delete(id); } catch {} }
    _aiDeletedSave(del);
    const remote = ((await _aiCloud({ action: 'list' })).chats || []).filter(r => !del.has(r.id));
    const byId = new Map(aiLoadChats().map(c => [c.id, c]));
    const rmap = new Map(remote.map(r => [r.id, r]));
    remote.forEach(r => { const l = byId.get(r.id); if (!l || (+r.ts || 0) > (+l.ts || 0)) byId.set(r.id, { id: r.id, title: r.title, ts: +r.ts, messages: r.messages || [] }); });
    const merged = [...byId.values()].sort((a, b) => b.ts - a.ts);
    aiSaveChats(merged);
    for (const c of merged) { const r = rmap.get(c.id); if (!r || (+c.ts || 0) > (+r.ts || 0)) await _aiCloud({ action: 'save', chat: c }); }
    // the open chat may have grown on another device
    const open = aiChatId && merged.find(c => c.id === aiChatId);
    if (open && open.messages.length !== aiMessages.length) { aiMessages = open.messages.slice(); aiRenderHistory(); }
    aiRenderChatList();
    _aiSyncNote('☁ ' + T('Synced to the cloud'));
  } catch {
    _aiSyncNote(T('Saved on this device, cloud unavailable'));
  } finally { _aiSyncing = false; }
}


let aiInsightOff = false; // set true once we learn the provider isn't configured

/* Read the current provider/model/key (from Settings, falling back to saved). */
function aiProviderModel() {
  const provider = (document.getElementById('aiProvider') || {}).value || localStorage.getItem('ai_provider') || 'deepseek';
  const model = ((document.getElementById('aiModel') || {}).value || localStorage.getItem('ai_model') || '').trim() || undefined;
  const key = ((document.getElementById('aiKey') || {}).value || localStorage.getItem('ai_key') || '').trim() || undefined;
  return { provider, model, key };
}

/* ── AI activity caption/title rewrite (in the activity modal) ─────────────── */
function aiActivityData(a) {
  const ride = isRide(a);
  return {
    type: a.sport_type || a.type,
    current_name: a.name,
    date: (a.start_date_local || a.start_date || '').slice(0, 10),
    km: +(((a.distance || 0) / 1000).toFixed(1)),
    moving_min: Math.round((a.moving_time || 0) / 60),
    // time stopped (café, lights, photos): elapsed minus moving
    stopped_min: a.elapsed_time && a.moving_time ? Math.max(0, Math.round((a.elapsed_time - a.moving_time) / 60)) : null,
    elev_m: Math.round(a.total_elevation_gain || 0),
    avg_kmh: a.average_speed ? +((a.average_speed * 3.6).toFixed(1)) : null,
    max_kmh: cleanMax(a) ? +((cleanMax(a) * 3.6).toFixed(1)) : null,
    indoor: isVirtual(a) ? virtualApp(a) : undefined,   // Zwift / MyWhoosh: speed and distance are virtual
    avg_hr: a.average_heartrate ? Math.round(a.average_heartrate) : null,
    avg_watts: a.average_watts ? Math.round(a.average_watts) : null,
    watts_source: a.average_watts ? (a.device_watts === true ? 'power meter' : 'Strava estimate (no power meter)') : undefined,
    np_watts: a.device_watts === true && a.weighted_average_watts ? Math.round(a.weighted_average_watts) : undefined,
    max_watts: a.device_watts === true && a.max_watts ? Math.round(a.max_watts) : undefined,
    ...(p => p ? { w_per_kg: +p.wkg.toFixed(2), intensity_factor: p.if ? +p.if.toFixed(2) : undefined,
      variability_index: p.vi ? +p.vi.toFixed(2) : undefined, tss: p.tss ? Math.round(p.tss) : undefined } : {})(ridePower(a)),
    // Strava stores run/walk cadence per leg — double it for steps/min
    avg_cadence: a.average_cadence ? (ride ? Math.round(a.average_cadence) + ' rpm' : Math.round(a.average_cadence * 2) + ' spm') : null,
    kj: a.kilojoules ? Math.round(a.kilojoules) : null,
    prs: a.pr_count || 0, kudos: a.kudos_count || 0, is_ride: ride,
    bike: aiBikeInfo(a),
    occasion: festiveDays(a) || undefined,   // New Year's Eve, Galungan… (js/festive.js)
  };
}

/* The kind of bike used for this activity, e.g. "road bike" — never its name, so no
   brands reach captions (Gear page label: your choice, Strava's frame type, or a guess from the name). */
function aiBikeInfo(a) {
  if (!a.gear_id || !isRide(a)) return undefined;
  const bikes = (typeof _gearCache !== 'undefined' && _gearCache) || (typeof currentAthlete !== 'undefined' && currentAthlete && currentAthlete.bikes) || [];
  const b = bikes.find(x => String(x.id) === String(a.gear_id));
  if (!b) return undefined;
  const type = typeof bikeType === 'function' ? bikeType(b) : '';
  return type ? type.toLowerCase() + ' bike' : undefined;
}

/* WMO weather codes → plain words. */
const AI_WMO = { 0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 56: 'freezing drizzle', 57: 'freezing drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'light showers', 81: 'showers', 82: 'heavy showers', 85: 'snow showers', 86: 'snow showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with hail' };

/* Historical weather at the activity's place + hour (Open-Meteo, free, no key).
   Archive API for older dates, forecast API for the last few days. Cached. */
async function aiWeather(a) {
  const ll = a.start_latlng;
  const when = a.start_date_local || a.start_date || '';
  const date = when.slice(0, 10);
  if (!ll || ll.length !== 2 || !date) return a.average_temp != null ? { temp_c: Math.round(a.average_temp) } : null;
  const hour = parseInt(when.slice(11, 13) || '0', 10) || 0;
  const key = 'ai_wx_' + ll[0].toFixed(2) + '_' + ll[1].toFixed(2) + '_' + date + '_' + hour;
  const cached = localStorage.getItem(key);
  if (cached !== null) { try { return JSON.parse(cached); } catch { return null; } }

  const ageDays = (Date.now() - new Date(date).getTime()) / 86400000;
  const base = ageDays > 5 ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast';
  const url = base + '?latitude=' + ll[0] + '&longitude=' + ll[1] + '&start_date=' + date + '&end_date=' + date
    + '&hourly=temperature_2m,weather_code,wind_speed_10m,precipitation&timezone=auto';
  let wx = null;
  try {
    const r = await fetch(url);
    if (r.ok) {
      const h = ((await r.json()) || {}).hourly;
      if (h && h.time && h.time.length) {
        let idx = h.time.findIndex(t => t.slice(11, 13) === String(hour).padStart(2, '0'));
        if (idx < 0) idx = Math.min(hour, h.time.length - 1);
        wx = {
          temp_c: h.temperature_2m ? Math.round(h.temperature_2m[idx]) : null,
          condition: h.weather_code ? (AI_WMO[h.weather_code[idx]] || null) : null,
          wind_kmh: h.wind_speed_10m ? Math.round(h.wind_speed_10m[idx]) : null,
          precip_mm: h.precipitation ? h.precipitation[idx] : null,
        };
      }
    }
  } catch {}
  if (!wx && a.average_temp != null) wx = { temp_c: Math.round(a.average_temp) };
  localStorage.setItem(key, JSON.stringify(wx));
  return wx;
}

/* ── Route places: start village + destination village for every activity ────
   The destination is the route point furthest from the start (the turnaround —
   not the finish, which is usually back home). Stored on the activity as
   a.route_places = { start_place, furthest_place?, furthest_km_from_start? }
   and in a local id→places map so a full Strava refresh doesn't redo lookups. */
const PLACES_V = 2; // bump to recompute every activity's places
const PLACES_LS = 'route_places_v' + PLACES_V;
function _placesMap() { try { return JSON.parse(localStorage.getItem(PLACES_LS) || '{}') || {}; } catch { return {}; } }
function _placesSave(m) { try { localStorage.setItem(PLACES_LS, JSON.stringify(m)); } catch {} }

/* Nominatim allows ~1 request/second — every lookup goes through this queue. */
let _geoQueue = Promise.resolve();
function _geoThrottled(fn) {
  const run = _geoQueue.then(fn);
  _geoQueue = run.catch(() => {}).then(() => new Promise(res => setTimeout(res, 1100)));
  return run;
}

/* Villages whose OSM boundary has no parent admin area, so Nominatim returns
   only "<desa>, Bali" with no kecamatan / kabupaten. Serangan (the reclaimed
   island) sits outside Denpasar Selatan's polygon in OSM. desa → [kec, kab]. */
const PLACE_ADMIN_FIXES = {
  'Serangan': ['Denpasar Selatan', 'Denpasar'],
};
function fixPlaceAdmin(desa, kec, kab) {
  const f = PLACE_ADMIN_FIXES[desa];
  return f && !kec ? { kec: f[0], kab: f[1] } : { kec, kab };
}

/* Village-level place for a point: { name: "Desa, Kecamatan", desa, kec, kab, cc, country }.
   zoom=18 snaps to the nearest road/building, so the desa comes from the OSM
   admin boundary (admin_level 7) that actually contains the point — checked
   against exact polygon containment for Bali. Outside Indonesia the same three
   slots hold neighbourhood → district → region (Singapore: Tampines East →
   Tampines → East Region). Cached; null on failure. */
async function placeVillage(lat, lng) {
  const key = 'geo_v3_' + lat.toFixed(4) + '_' + lng.toFixed(4);
  const cached = localStorage.getItem(key);
  if (cached !== null) { try { return JSON.parse(cached); } catch {} }
  return _geoThrottled(async () => {
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&lat=' + lat + '&lon=' + lng, { headers: { Accept: 'application/json' } });
      if (!r.ok) return null;
      const a = ((await r.json()) || {}).address || {};
      const cc = a.country_code || '';
      let desa, kec, kab;
      if (!cc || cc === 'id') {
        desa = a.village || a.suburb || a.neighbourhood || a.hamlet || a.town || a.city || a.municipality || a.county || '';
        ({ kec, kab } = fixPlaceAdmin(desa, a.town || a.city_district || a.municipality || a.city || '',
          a.region || a.county || a.state_district || a.city || a.state || ''));
      } else {
        desa = a.neighbourhood || a.quarter || a.village || a.hamlet || a.suburb || a.town || a.city || a.municipality || a.county || '';
        kec = a.suburb || a.city_district || a.town || a.municipality || '';
        kab = a.county || a.state_district || a.borough || a.city || a.state || '';
        if (kec === desa) kec = '';
      }
      let area = kec && kec !== desa ? kec : (kab !== desa ? kab : '');
      const place = { name: [desa, area].filter(Boolean).join(', '), desa, kec, kab, cc, country: a.country || '' };
      if (!place.name) return null;
      try { localStorage.setItem(key, JSON.stringify(place)); } catch {}
      return place;
    } catch { return null; }
  });
}

/* Places saved before the country was recorded are all Bali — those stay;
   one that starts outside Bali is looked up again to get its own country. */
function _placesHasCountry(rp, a) {
  if (rp.cc) return true;
  const s = a.start_latlng && a.start_latlng.length === 2 ? a.start_latlng : null;
  return !s || typeof inBali !== 'function' || inBali(s[0], s[1]) !== false;
}

async function aiRoutePlaces(a) {
  if (a.route_places && a.route_places.v === PLACES_V && _placesHasCountry(a.route_places, a)) return a.route_places;
  const saved = _placesMap()[a.id];
  if (saved && _placesHasCountry(saved, a)) return (a.route_places = saved);
  const pl = a.map && (a.map.summary_polyline || a.map.polyline);
  if (!pl) return null;
  const pts = decodePolyline(pl);
  if (pts.length < 2) return null;
  // Strava's start_latlng is full precision; the summary polyline is simplified
  const ll = a.start_latlng && a.start_latlng.length === 2 ? a.start_latlng : pts[0];
  const [sLat, sLng] = ll;
  let far = pts[0], farKm = 0;
  pts.forEach(p => { const d = aiHaversine(sLat, sLng, p[0], p[1]); if (d > farKm) { farKm = d; far = p; } });
  const start = await placeVillage(sLat, sLng);
  if (!start) return null; // lookup failed — retry another time
  const out = { v: PLACES_V, start_place: start.name, start_kec: start.kec, start_kab: start.kab, cc: start.cc, country: start.country };
  if (farKm >= 2) { // a real out-and-back / A-to-B, not a loop around the block
    const furthest = await placeVillage(far[0], far[1]);
    if (!furthest) return null;
    if (furthest.name !== start.name) {
      Object.assign(out, { furthest_place: furthest.name, furthest_kec: furthest.kec, furthest_kab: furthest.kab, furthest_cc: furthest.cc, furthest_country: furthest.country, furthest_km_from_start: Math.round(farKm) });
      if (typeof loadBaliPlaces === 'function') await loadBaliPlaces();
      _placesLandmark(out, far);
    }
  }
  a.route_places = out;
  if (a.id) { const m = _placesMap(); m[a.id] = out; _placesSave(m); }
  return out;
}

/* Tag a destination with a Bali landmark (js/landmarks.js) — local, no lookup.
   furthest_landmark is '' when the turnaround isn't at one, so it's set once. */
function _placesLandmark(rp, far) {
  const lm = typeof nearestLandmark === 'function' && far ? nearestLandmark(far[0], far[1]) : null;
  rp.furthest_landmark = lm ? lm.n : '';
  rp.lmv = typeof landmarkVersion === 'function' ? landmarkVersion() : null;
}
function _placesFarPoint(a) {
  const pl = a.map && a.map.summary_polyline; if (!pl) return null;
  const pts = decodePolyline(pl); if (pts.length < 2) return null;
  const s = a.start_latlng && a.start_latlng.length === 2 ? a.start_latlng : pts[0];
  let far = pts[0], d0 = 0;
  pts.forEach(p => { const d = aiHaversine(s[0], s[1], p[0], p[1]); if (d > d0) { d0 = d; far = p; } });
  return far;
}

/* Fill route_places for every activity in the background (newest first).
   Re-attaches saved ones instantly; new lookups are rate-limited to ~1/s. */
let _placesBusy = false;
async function placesBackfill() {
  if (_placesBusy || typeof acts === 'undefined' || !acts.length) return;
  _placesBusy = true;
  const m = _placesMap();
  if (typeof regencyGeo === 'function') await regencyGeo(); // for inBali()
  const cur = a => a.route_places && a.route_places.v === PLACES_V;
  const fresh = a => cur(a) && _placesHasCountry(a.route_places, a);
  let reattached = 0;
  acts.forEach(a => { if (!cur(a) && m[a.id]) { a.route_places = m[a.id]; reattached++; } });
  // (re)tag destinations whose landmark list is out of date — local, no lookups
  if (typeof loadBaliPlaces === 'function') await loadBaliPlaces();
  const lmv = typeof landmarkVersion === 'function' ? landmarkVersion() : null;
  let tagged = 0;
  acts.forEach(a => { const rp = a.route_places;
    if (lmv && fresh(a) && rp.furthest_place && rp.lmv !== lmv) { _placesLandmark(rp, _placesFarPoint(a)); m[a.id] = rp; tagged++; } });
  if (tagged) { _placesSave(m); aiSyncCache(); }
  if (reattached || tagged) _placesRefreshUI(true);
  const todo = acts.filter(a => !fresh(a) && a.map && a.map.summary_polyline);
  let done = 0;
  for (const a of todo) {
    try { await aiRoutePlaces(a); } catch {}
    if (++done % 25 === 0) { aiSyncCache(); _placesRefreshUI(false); }
  }
  if (done) { aiSyncCache(); _placesRefreshUI(true); }
  _placesBusy = false;
}

/* Re-draw the views that show places. Cheap ones on every batch; the rest
   (which rebuild charts) only once the backfill is finished. */
function _placesRefreshUI(full) {
  const run = fn => { try { if (typeof fn === 'function') fn(); } catch (e) { console.error('places refresh', e); } };
  run(() => _renderActList((document.getElementById('actSearch') || {}).value || ''));
  run(typeof renderOverviewInsights === 'function' && renderOverviewInsights);
  run(typeof renderRegencyMap === 'function' && renderRegencyMap);
  if (!full) return;
  [typeof renderCycling === 'function' && renderCycling, typeof renderRunning === 'function' && renderRunning,
   typeof renderBestEfforts === 'function' && renderBestEfforts, typeof renderTraining === 'function' && renderTraining, typeof renderPower === 'function' && renderPower].forEach(run);
}

/* "Guwang, Sukawati → Kintamani, Bangli · 46 km out" (or just the start). */
function routePlacesText(rp) {
  if (!rp || !rp.start_place) return '';
  const dest = rp.furthest_landmark ? rp.furthest_landmark + ' (' + rp.furthest_place + ')' : rp.furthest_place;
  return rp.furthest_place ? rp.start_place + ' → ' + dest + ' · ' + kmOut(rp.furthest_km_from_start) : rp.start_place;
}

/* Append a "📍 destination · 46 km out" line to an AI description (so the place
   is always in it, whatever the model wrote). Never the start — that's home.
   No-op for loops / activities without a destination. */
function aiWithLocation(desc, a) {
  const rp = a && a.route_places;
  if (!rp || !rp.furthest_place) return desc;
  return (desc ? desc + '\n\n' : '') + '📍 ' + destName(rp) + ' · ' + fmtD(rp.furthest_km_from_start * 1000) + ' out';
}

/* Activity data + weather + route places, for the caption prompt. */
async function aiWithWeather(a) {
  const data = aiActivityData(a);
  try { const wx = await aiWeather(a); if (wx) data.weather = wx; } catch {}
  // destination only — the start is the athlete's home and must never reach the AI
  try { const rp = await aiRoutePlaces(a); if (rp && rp.furthest_place) Object.assign(data, { furthest_landmark: rp.furthest_landmark || undefined, furthest_place: rp.furthest_place, furthest_kab: rp.furthest_kab, furthest_km_from_start: rp.furthest_km_from_start }); } catch {}
  return data;
}

async function aiCaptionActivity(id) {
  const a = (typeof acts !== 'undefined' ? acts : []).find(x => String(x.id) === String(id));
  const panel = document.getElementById('actAiPanel');
  if (!a || !panel) return;
  const token = localStorage.getItem('strava_access_token');
  if (!token) { panel.innerHTML = '<div class="ai-cap-status err">Connect to Strava first.</div>'; return; }

  const roast = (document.getElementById('aiCapRoast') || {}).value || (() => { try { return localStorage.getItem('ai_roast_level'); } catch { return null; } })() || 'spicy';
  try { localStorage.setItem('ai_roast_level', roast); } catch {}
  panel.innerHTML = '<div class="ai-cap-loading"><span class="ai-dots"><span></span><span></span><span></span></span> ' + tr('Writing your caption…') + '</div>';
  const { provider, model, key } = aiProviderModel();
  const messages = [
    { role: 'system', content:
      'You write Strava activity titles and descriptions in the athlete\'s first person ("I"). '
      + 'Always write in English; translate any Indonesian terms (pagi=morning, siang=midday, sore=evening, malam=night, bersepeda=cycling, lari=run, jalan=walk, renang=swim). '
      + aiToneLine(roast)
      + 'Base everything ONLY on the real numbers provided. Never invent. Stopped time is NOT a café, coffee, food, nap or any other stop: I never said why I stopped, so never say or joke about where or why (just roast the minutes). Weave in 2–4 key stats naturally. '
      + 'Title: punchy, under 60 characters. Description: 2–4 short sentences. '
      + 'If "furthest_place" is present it is the furthest point I reached (my turnaround/destination). Name it naturally as where I rode to (e.g. "rode out to X"). If "furthest_landmark" is present (e.g. Tanah Lot), that is the landmark I rode to. Prefer naming it over the village. If a "bike" field is present, that is the kind of bike I rode (e.g. road bike, gravel bike). Mention it naturally when it fits (e.g. "took the gravel bike out"); never name a bike brand or model. If "avg_cadence" is present, always mention it. If an "indoor" field is present (e.g. Zwift, MyWhoosh), it was a virtual ride on a smart trainer. Say so naturally (e.g. "on Zwift"), build it around power, heart rate and time, treat speed and distance as virtual, and never invent a place, destination or weather. If watts_source is "power meter", the watts are measured, always use the power numbers (avg_watts, np_watts normalized power, max_watts, kj) as key stats. If watts_source is a Strava estimate, the watts are a guess: call them estimated and never build the story around them. NEVER mention, guess or hint at where I started or where I live. '
      + 'If a "weather" field is present it is a rough estimate that may be inaccurate. Reference conditions only lightly, never as a hard fact, and if it seems inconsistent with the effort just leave weather out. '
      + FESTIVE_RULE
      + 'Return EXACTLY the title on the first line, then a blank line, then the description. No labels, no markdown, no surrounding quotes.' },
    { role: 'user', content: 'Activity data (JSON):\n' + JSON.stringify(await aiWithWeather(a)) + '\n\nWrite my new title and description.' },
  ];
  try {
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, messages, provider, model, key }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.text) {
      // AI unavailable (no credit, provider down…) — offer the stats caption instead
      const why = aiErrorMessage(data, r.status);
      await aiStatsCaption(id);
      const st = document.getElementById('aiCapStatus');
      if (st) { st.className = 'ai-cap-status err'; st.innerHTML = tr('AI unavailable, showing the stats caption instead.') + ' ' + why; }
      return;
    }
    const lines = data.text.trim().split('\n');
    const title = (lines.shift() || '').replace(/^["'\s]+|["'\s]+$/g, '');
    const desc = lines.join('\n').replace(/^\s+/, '').trim();
    aiShowCaptionPreview(id, title, aiWithLocation(desc, a), 'ai', roast);
    aiStoreSave(id, { caption_title: title, caption_desc: aiWithLocation(desc, a) });
  } catch { panel.innerHTML = '<div class="ai-cap-status err">Network error, try again.</div>'; }
}

/* ── AI performance analysis (in the activity modal) ──────────────────────────
   One-tap coach read of a single activity. The result is cached in localStorage
   AND stored on the activity object so aiSyncCache() persists it to the remote
   (Supabase) cache — so it's always there when you reopen the activity. */
const _analysisKey = id => 'ai_analysis_' + id;

/* The owner's AI output is also kept server-side (api/ai-chats.js → Supabase
   activity_ai), incl. what the auto-caption webhook wrote, so it survives a
   Strava refresh and shows on every device. Loaded once per page. */
let _aiStore = {}, _aiStoreP = null;
function aiStoreLoad() {
  if (_aiStoreP) return _aiStoreP;
  const token = localStorage.getItem('strava_access_token');
  if (!token) return Promise.resolve(_aiStore);
  return (_aiStoreP = fetch('/api/ai-chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action: 'act-list' }) })
    .then(r => r.ok ? r.json() : { rows: [] })
    .then(d => { (d.rows || []).forEach(x => { _aiStore[x.activity_id] = x; }); return _aiStore; })
    .catch(() => { _aiStoreP = null; return _aiStore; }));
}
const _isAiOwner = () => typeof OWNER_ATHLETE_ID !== 'undefined' && String(localStorage.getItem('strava_athlete_id')) === String(OWNER_ATHLETE_ID);
function aiStoreSave(id, fields) {
  _aiStore[id] = Object.assign(_aiStore[id] || { activity_id: String(id) }, fields);
  const token = localStorage.getItem('strava_access_token');
  if (token) fetch('/api/ai-chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action: 'act-save', id, ...fields }) }).catch(() => {});
}

function _getSavedAnalysis(id) {
  try { const c = localStorage.getItem(_analysisKey(id)); if (c) return c; } catch {}
  const a = (typeof acts !== 'undefined' ? acts : []).find(x => String(x.id) === String(id));
  return (a && a.ai_analysis) || (_aiStore[id] && _aiStore[id].analysis) || null;
}

/* Called when the modal opens — shows the saved analysis, and a saved AI caption
   that was never applied to Strava, if there are any. */
async function renderActivityAnalysis(a) {
  const panel = document.getElementById('actAnalysisPanel');
  if (!panel) return;
  const saved = _getSavedAnalysis(a.id);
  if (saved) _showAnalysis(a.id, saved); else panel.innerHTML = '';
  await aiStoreLoad();
  if (document.getElementById('actAnalysisPanel') !== panel) return; // modal moved on
  const rec = _aiStore[a.id] || {};
  if (!saved && rec.analysis) _showAnalysis(a.id, rec.analysis);
  // nothing saved, but the private note on Strava holds one of our analyses
  // (e.g. written before the store existed) — show it and keep it
  if (!saved && !rec.analysis && _isAiOwner()) {
    try {
      const d = await api('/activities/' + a.id);
      const m = d && typeof d.private_note === 'string' && d.private_note.match(/^([\s\S]+?)\s*— AI analysis by Ascent\s*$/);
      if (m && document.getElementById('actAnalysisPanel') === panel) { aiStoreSave(a.id, { analysis: m[1].trim() }); _showAnalysis(a.id, m[1].trim()); }
    } catch {}
  }
  // a saved caption that differs from this (possibly stale, cached) title: if
  // Strava already has it (the webhook wrote it), just catch the cache up;
  // otherwise it was never applied — offer it again
  if (rec.caption_title && rec.caption_title !== a.name) {
    let cur = null;
    try { cur = await api('/activities/' + a.id); } catch {}
    if (document.getElementById('actAnalysisPanel') !== panel) return;
    if (cur && cur.name === rec.caption_title) {
      a.name = cur.name; a.description = cur.description; if (cur.gear_id) a.gear_id = cur.gear_id;
      // a bike change makes Strava re-estimate power — take its fresh figures too
      ['average_watts', 'weighted_average_watts', 'kilojoules', 'device_watts'].forEach(k => { if (cur[k] != null) a[k] = cur[k]; });
      const t = document.getElementById('actModalTitle'); if (t) t.textContent = cur.name;
      const bs = document.querySelector('.actd-bike-select'); if (bs && cur.gear_id) bs.value = cur.gear_id;
      aiSyncCache();
      if (typeof _renderActList === 'function') _renderActList((document.getElementById('actSearch') || {}).value || '');
    } else if (!cur || cur.name !== rec.caption_title) {
      const cap = document.getElementById('actAiPanel');
      if (cap && !cap.innerHTML) aiShowCaptionPreview(a.id, rec.caption_title, rec.caption_desc || '', 'ai');
    }
  }
}

function _showAnalysis(id, text) {
  const panel = document.getElementById('actAnalysisPanel');
  if (!panel) return;
  panel.innerHTML =
    '<div class="ai-analysis-head"><span class="ai-ins-icon">' + AI_ICON + '</span>' + tr('Performance analysis')
    + '<button class="btn ai-analysis-regen" type="button" onclick="aiAnalyzeActivity(\'' + id + '\',true)">' + tr('Re-analyze') + '</button></div>'
    + '<div class="ai-analysis-body">' + aiMd(text) + '</div>'
    + '<div class="ai-cap-actions"><button class="btn" type="button" onclick="aiAnalysisToNote(\'' + id + '\')">' + tr('Save as private note on Strava') + '</button></div>'
    + '<div id="aiNoteStatus" class="ai-cap-status"></div>';
}

/* Markdown analysis → plain text for Strava's private note (only the athlete sees it). */
function _analysisPlain(md) {
  return md.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/^\s*[-*]\s+/gm, '• ').replace(/\n{3,}/g, '\n\n').trim();
}

/* Write the analysis to the activity's private note, then read it back: the
   field isn't in Strava's documented update API, so only trust what sticks. */
async function aiAnalysisToNote(id) {
  const status = document.getElementById('aiNoteStatus');
  const text = _getSavedAnalysis(id);
  if (!text || !status) return;
  status.className = 'ai-cap-status'; status.textContent = tr('Saving to Strava…');
  const note = (_analysisPlain(text) + '\n\n— AI analysis by Ascent').slice(0, 2000);
  try {
    await apiPut('/activities/' + id, { private_note: note });
    const back = await api('/activities/' + id);
    if (back && typeof back.private_note === 'string' && back.private_note.slice(0, 40) === note.slice(0, 40)) {
      status.className = 'ai-cap-status ok'; status.textContent = '✓ ' + tr('Saved as a private note, only you can see it on Strava.');
    } else {
      status.className = 'ai-cap-status err'; status.textContent = tr("Strava didn't keep the private note, its API may not allow writing it. The analysis stays saved here in Ascent.");
    }
  } catch (e) {
    status.className = 'ai-cap-status err'; status.textContent = tr('Saving failed') + ' (' + ((e && e.message) || e) + '). ' + tr('Your login may need the activity:write permission. Reconnect Strava.');
  }
}

async function aiAnalyzeActivity(id, force) {
  const a = (typeof acts !== 'undefined' ? acts : []).find(x => String(x.id) === String(id));
  const panel = document.getElementById('actAnalysisPanel');
  if (!a || !panel) return;
  if (!force) { const saved = _getSavedAnalysis(id); if (saved) { _showAnalysis(id, saved); return; } }
  const token = localStorage.getItem('strava_access_token');
  if (!token) { panel.innerHTML = '<div class="ai-cap-status err">Connect to Strava first.</div>'; return; }

  panel.innerHTML = '<div class="ai-cap-loading"><span class="ai-dots"><span></span><span></span><span></span></span> ' + tr('Analyzing your performance…') + '</div>';
  const { provider, model, key } = aiProviderModel();
  const messages = [
    { role: 'system', content:
      'You are an expert cycling and running coach. Analyse ONE activity using ONLY the numbers provided. Never invent data. '
      // always Indonesian: this analysis becomes the Strava private note, which the owner wants in Bahasa Indonesia
      + 'Address the athlete directly as "kamu". Reply entirely in natural Bahasa Indonesia; keep numbers, units and proper nouns unchanged. '
      + 'Structure the reply as short markdown: a one-line **Kesimpulan**, then a "Kelebihan" list (2–3 bullets), '
      + 'a "Perlu diperbaiki" list (2–3 bullets), and one concrete "Lain kali" tip. Reference the real stats (speed, HR, power, elevation). If watts_source is "power meter", the watts are measured, always use the power numbers (avg_watts, np_watts normalized power, max_watts, kj) as key stats. If watts_source is a Strava estimate, the watts are a guess: call them estimated and never build the story around them. Weather, if present, is an approximate estimate. Treat it as uncertain, do not build the analysis around it, and skip it if it looks off. '
      + 'Keep it under ~160 words. No preamble, no headings other than those named.' },
    { role: 'user', content: 'Activity data (JSON):\n' + JSON.stringify(await aiWithWeather(a)) + '\n\nAnalyse my performance.' },
  ];
  try {
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, messages, provider, model, key }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.text) { panel.innerHTML = '<div class="ai-cap-status err">' + aiErrorMessage(data, r.status) + '</div>'; return; }
    const text = data.text.trim();
    try { localStorage.setItem(_analysisKey(id), text); } catch {}
    a.ai_analysis = text; aiSyncCache(); aiStoreSave(id, { analysis: text });
    _showAnalysis(id, text);
  } catch { panel.innerHTML = '<div class="ai-cap-status err">Network error, try again.</div>'; }
}

/* Shared editable preview used by both the AI and the stats (no-AI) buttons. */
function aiShowCaptionPreview(id, title, desc, source, roast) {
  const panel = document.getElementById('actAiPanel');
  if (!panel) return;
  panel.dataset.aiSource = source;
  const esc = s => (s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const regen = source === 'stats' ? "aiStatsCaption('" + id + "')" : "aiCaptionActivity('" + id + "')";
  panel.innerHTML =
    '<div class="ai-cap-field"><label>Title</label><input id="aiCapTitle" class="ai-cap-input" maxlength="100" value="' + esc(title) + '"></div>'
    + '<div class="ai-cap-field"><label>Description</label><textarea id="aiCapDesc" class="ai-cap-input" rows="6">' + esc(desc) + '</textarea></div>'
    + (source === 'ai' ? '<label class="ai-cap-roast">' + aiRoastSelect('aiCapRoast', roast) + '</label>' : '')
    + '<div class="ai-cap-actions">'
    + '<button class="btn btn-primary" type="button" onclick="aiCaptionApply(\'' + id + '\')">Apply to Strava</button>'
    + '<button class="btn" type="button" onclick="' + regen + '">Regenerate</button>'
    + '<button class="btn" type="button" onclick="document.getElementById(\'actAiPanel\').innerHTML=\'\'">Cancel</button></div>'
    + '<div id="aiCapStatus" class="ai-cap-status"></div>';
}

/* Build a title + stats description purely from the numbers — no AI, no cost. */
function aiStatsTemplate(a, wx, rp) {
  const ride = isRide(a);
  const when = a.start_date_local || a.start_date || '';
  const h = parseInt(when.slice(11, 13) || '0', 10) || 0;
  const tod = h < 11 ? 'Morning' : h < 15 ? 'Afternoon' : h < 19 ? 'Evening' : 'Night';
  const typeLabel = isVirtual(a) ? virtualApp(a) + ' Ride' : String(a.sport_type || a.type || 'Activity').replace(/([a-z])([A-Z])/g, '$1 $2');
  const title = (tod + ' ' + typeLabel + ' · ' + fmtD(a.distance) + (a.total_elevation_gain > 100 ? ' · ' + fmtElev(a.total_elevation_gain) : '')).slice(0, 100);

  const L = ['Distance: ' + fmtD(a.distance)];
  if (rp && rp.furthest_place) L.push('Destination: ' + destName(rp) + ' (' + fmtD(rp.furthest_km_from_start * 1000) + ' out)');
  if (a.moving_time) L.push('Time: ' + fmtT(a.moving_time));
  if (a.total_elevation_gain) L.push('Elevation: ' + fmtElev(a.total_elevation_gain));
  if (a.average_speed) L.push(ride ? 'Avg speed: ' + fmtSpeed(a.average_speed) : 'Avg pace: ' + fmtPace(a.average_speed));
  if (cleanMax(a) && ride) L.push('Max speed: ' + fmtSpeed(a.max_speed));
  if (a.average_heartrate) L.push('Avg HR: ' + Math.round(a.average_heartrate) + ' bpm');
  if (a.average_watts) L.push('Avg power: ' + Math.round(a.average_watts) + ' W');
  if (a.average_cadence) L.push('Cadence: ' + (ride ? Math.round(a.average_cadence) + ' rpm' : Math.round(a.average_cadence * 2) + ' spm'));
  if (a.kilojoules) L.push('Energy: ' + Math.round(a.kilojoules).toLocaleString() + ' kJ');
  if (wx && (wx.temp_c != null || wx.condition)) {
    L.push('Weather: ' + [wx.temp_c != null ? wx.temp_c + '°C' : '', wx.condition || ''].filter(Boolean).join(', ')
      + (wx.wind_kmh ? ', wind ' + wx.wind_kmh + ' km/h' : ''));
  }
  return { title, desc: L.join('\n') };
}

async function aiStatsCaption(id) {
  const a = (typeof acts !== 'undefined' ? acts : []).find(x => String(x.id) === String(id));
  const panel = document.getElementById('actAiPanel');
  if (!a || !panel) return;
  panel.innerHTML = '<div class="ai-cap-loading"><span class="ai-dots"><span></span><span></span><span></span></span> Building from stats…</div>';
  let wx = null; try { wx = await aiWeather(a); } catch {}
  let rp = null; try { rp = await aiRoutePlaces(a); } catch {}
  const { title, desc } = aiStatsTemplate(a, wx, rp);
  aiShowCaptionPreview(id, title, desc, 'stats');
}

async function aiCaptionApply(id) {
  const title = (document.getElementById('aiCapTitle') || {}).value || '';
  const desc = (document.getElementById('aiCapDesc') || {}).value || '';
  const status = document.getElementById('aiCapStatus');
  if (!title.trim()) { if (status) { status.className = 'ai-cap-status err'; status.textContent = 'Title cannot be empty.'; } return; }
  if (status) { status.className = 'ai-cap-status'; status.textContent = 'Updating Strava…'; }
  try {
    const src = (document.getElementById('actAiPanel') || {}).dataset ? document.getElementById('actAiPanel').dataset.aiSource : 'ai';
    const tagged = aiCredit(desc, src !== 'stats');
    await apiPut('/activities/' + id, { name: title.trim(), description: tagged });
    const a = (typeof acts !== 'undefined' ? acts : []).find(x => String(x.id) === String(id));
    if (a) { a.name = title.trim(); a.description = tagged; }
    aiSyncCache();
    aiStoreSave(id, { caption_title: title.trim(), caption_desc: desc }); // what's on Strava now — no stale preview on reopen
    const t = document.getElementById('actModalTitle'); if (t) t.textContent = title.trim();
    if (status) { status.className = 'ai-cap-status ok'; status.textContent = '✓ Updated on Strava.'; }
  } catch (e) {
    if (status) { status.className = 'ai-cap-status err'; status.textContent = 'Update failed (' + ((e && e.message) || e) + '). Your login may need the activity:write permission. Reconnect Strava.'; }
  }
}

/* ── Bulk caption tools (gear-style multi-select; AI and no-AI/stats) ─────────
   One generic implementation, instantiated twice via a prefix: 'aiBulk' (mode
   'ai') and 'stBulk' (mode 'stats'). Lives on the Activities page. */
const bulkStop = {};

/* A title nobody wrote: Strava's "Morning Ride" / "Bersepeda Sore" (EN or ID
   app language) or what the Huawei sync names things ("Berjalan di luar
   ruangan", "Berenang di kolam"). Used to pick out the ones worth captioning. */
const _DEFAULT_TITLE = [
  /^(morning|lunch|afternoon|evening|night)( (virtual|gravel|mountain bike|e-bike|e-mountain bike|trail|indoor|open water|weight|velomobile|handcycle))? (ride|run|walk|hike|swim|workout|activity|training|yoga|badminton|row|ski|skate)$/i,
  /^(bersepeda|berlari|lari|berjalan|jalan|jalan kaki|berenang|renang|mendaki|hiking|latihan|olahraga)( (pagi|siang|sore|malam)( hari)?| di (luar|dalam) ruangan| di kolam| di perairan terbuka)$/i,
];
const isDefaultTitle = name => _DEFAULT_TITLE.some(re => re.test((name || '').trim()));

function bulkBuildList(p) {
  const list = document.getElementById(p + 'List');
  if (!list || typeof acts === 'undefined') return;
  list.innerHTML = (acts || []).map(a => '<label class="gr-row" data-name="' + (a.name || '').toLowerCase().replace(/"/g, '') + '"' + (isDefaultTitle(a.name) ? ' data-def="1"' : '') + '>'
    + '<input type="checkbox" class="bulk-cb" value="' + a.id + '">'
    + '<span class="gr-date">' + fmtDt(a.start_date) + '</span>'
    + '<span class="gr-name">' + (a.name || 'Activity').replace(/</g, '&lt;') + (isDefaultTitle(a.name) ? ' <i class="gr-def">' + tr('default') + '</i>' : '') + '</span>'
    + '<span class="gr-dist">' + fmtD(a.distance) + '</span>'
    + '</label>').join('');
  const cbs = () => [...list.querySelectorAll('.bulk-cb')];
  const upd = () => { const c = document.getElementById(p + 'Count'); if (c) c.textContent = cbs().filter(x => x.checked).length; };
  list.onchange = upd;
  const all = document.getElementById(p + 'All');
  if (all) { all.checked = false; all.onchange = e => { cbs().forEach(cb => { if (cb.closest('.gr-row').style.display !== 'none') cb.checked = e.target.checked; }); upd(); }; }
  // text filter + "default titles only", combined
  const search = document.getElementById(p + 'Search'), def = document.getElementById(p + 'Def');
  const filter = () => { const q = ((search || {}).value || '').toLowerCase(), d = def && def.checked;
    list.querySelectorAll('.gr-row').forEach(r => { r.style.display = r.dataset.name.includes(q) && (!d || r.dataset.def) ? '' : 'none'; }); };
  if (search) search.oninput = filter;
  if (def) def.onchange = filter;
  const dn = document.getElementById(p + 'DefN'); if (dn) dn.textContent = list.querySelectorAll('.gr-row[data-def]').length;
  filter();
  upd();
}

async function bulkRun(p, mode) {
  const list = document.getElementById(p + 'List'), status = document.getElementById(p + 'Status'), btn = document.getElementById(p + 'Btn'), bar = document.getElementById(p + 'Bar');
  if (!list || !btn) return;
  if (btn.dataset.running === '1') { bulkStop[p] = true; btn.textContent = 'Stopping…'; return; }

  const token = localStorage.getItem('strava_access_token');
  if (!token) { status.className = 'gr-status err'; status.textContent = 'Connect to Strava first.'; return; }
  const ids = [...list.querySelectorAll('.bulk-cb')].filter(c => c.checked).map(c => c.value);
  if (!ids.length) { status.className = 'gr-status warn'; status.textContent = 'Select at least one activity first.'; return; }
  const what = (document.getElementById(p + 'What') || {}).value || 'both';
  const roast = (document.getElementById(p + 'Roast') || {}).checked ? 'spicy' : 'off';
  if (!confirm('Rewrite the ' + (what === 'title' ? 'title' : 'title and description') + ' of ' + ids.length + ' activit' + (ids.length > 1 ? 'ies' : 'y') + ' on Strava' + (mode === 'ai' ? ' with AI' : ' from stats') + '?\nThis overwrites them and cannot be undone.')) return;

  bulkStop[p] = false; btn.dataset.running = '1'; btn.textContent = 'Stop';
  const label = btn.dataset.label || 'Apply';
  const restore = () => { btn.dataset.running = ''; btn.innerHTML = label + ' (<span id="' + p + 'Count">' + [...list.querySelectorAll('.bulk-cb')].filter(c => c.checked).length + '</span>)'; };
  const { provider, model, key } = aiProviderModel();
  let ok = 0, fail = 0;
  for (let i = 0; i < ids.length; i++) {
    if (bulkStop[p]) break;
    status.className = 'gr-status'; status.textContent = 'Updating ' + (i + 1) + ' / ' + ids.length + '…';
    const a = (acts || []).find(x => String(x.id) === String(ids[i]));
    if (!a) { fail++; continue; }
    try {
      let name = '', desc = '';
      if (mode === 'stats') {
        let wx = null; try { wx = await aiWeather(a); } catch {}
        let rp = null; try { rp = await aiRoutePlaces(a); } catch {}
        const t = aiStatsTemplate(a, wx, rp); name = t.title; desc = t.desc;
      } else {
        const messages = [
          { role: 'system', content: 'You write Strava activity titles and descriptions in first person ("I"). Always write in English; translate any Indonesian terms (pagi=morning, siang=midday, sore=evening, malam=night, bersepeda=cycling, lari=run, jalan=walk, renang=swim). ' + aiToneLine(roast) + 'If "furthest_place" is present it is the furthest point I reached (my turnaround/destination). Name it naturally as where I rode to (e.g. "rode out to X"). If "furthest_landmark" is present (e.g. Tanah Lot), that is the landmark I rode to. Prefer naming it over the village. If a "bike" field is present, that is the kind of bike I rode (e.g. road bike, gravel bike). Mention it naturally when it fits (e.g. "took the gravel bike out"); never name a bike brand or model. If "avg_cadence" is present, always mention it. If an "indoor" field is present (e.g. Zwift, MyWhoosh), it was a virtual ride on a smart trainer. Say so naturally (e.g. "on Zwift"), build it around power, heart rate and time, treat speed and distance as virtual, and never invent a place, destination or weather. If watts_source is "power meter", the watts are measured, always use the power numbers (avg_watts, np_watts normalized power, max_watts, kj) as key stats. If watts_source is a Strava estimate, the watts are a guess: call them estimated and never build the story around them. NEVER mention, guess or hint at where I started or where I live. If a "weather" field is present it is a rough, possibly-inaccurate estimate. Mention it only lightly and never as a hard fact, and omit it if it seems off. Base everything ONLY on the real numbers provided. Never invent. Stopped time is NOT a café, coffee, food, nap or any other stop: I never said why I stopped, so never say or joke about where or why (just roast the minutes). Weave in 2–4 key stats. Title under 60 characters. Description 2–4 short sentences. ' + FESTIVE_RULE + 'Return EXACTLY the title on the first line, a blank line, then the description. No labels, no markdown, no quotes.' },
          { role: 'user', content: 'Activity data (JSON):\n' + JSON.stringify(await aiWithWeather(a)) + '\n\nWrite my new title and description.' },
        ];
        const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, messages, provider, model, key }) });
        const data = await r.json().catch(() => ({}));
        if (r.ok && data.text) { const lines = data.text.trim().split('\n'); name = (lines.shift() || '').replace(/^["'\s]+|["'\s]+$/g, '').slice(0, 100); desc = aiWithLocation(lines.join('\n').trim(), a); }
      }
      if (name) {
        const credited = aiCredit(desc, mode !== 'stats');
        await apiPut('/activities/' + a.id, what === 'title' ? { name } : { name, description: credited });
        a.name = name; if (what !== 'title') a.description = credited;
        const cb = list.querySelector('.bulk-cb[value="' + a.id + '"]');
        if (cb) { const row = cb.closest('.gr-row'); const nm = row.querySelector('.gr-name'); if (nm) nm.textContent = name; cb.checked = false; row.classList.add('gr-done');
          if (!isDefaultTitle(name)) { delete row.dataset.def; const dn = document.getElementById(p + 'DefN'); if (dn) dn.textContent = list.querySelectorAll('.gr-row[data-def]').length; } }
        ok++;
      } else fail++;
    } catch { fail++; }
    if (bar) bar.style.width = Math.round((i + 1) / ids.length * 100) + '%';
    await new Promise(res => setTimeout(res, mode === 'stats' ? 400 : 800)); // throttle for Strava rate limits
  }
  restore();
  if (ok) { aiSyncCache(); if (typeof renderAll === 'function') { try { renderAll(); } catch {} } }
  status.className = 'gr-status ' + (fail && !ok ? 'err' : 'ok');
  status.textContent = (bulkStop[p] ? 'Stopped. ' : 'Done. ') + 'Updated ' + ok + (fail ? ', ' + fail + ' failed' : '') + '.';
  setTimeout(() => { if (bar) bar.style.width = '0%'; }, 1500);
}

/* Bike picker in the activity pop-up. Only the bike changes — the title and
   caption are kept. The owner goes through the server; anyone else sets it
   directly. */
async function actSetBike(id, sel) {
  const a = (typeof acts !== 'undefined' ? acts : []).find(x => String(x.id) === String(id));
  const status = document.getElementById('actBikeStatus');
  const gear_id = sel.value, prev = a ? a.gear_id : null;
  if (!a || !gear_id || gear_id === prev) return;
  const say = (cls, t) => { if (status) { status.className = 'ai-cap-status ' + cls; status.textContent = t; } };
  sel.disabled = true;
  try {
    if (_isAiOwner()) {
      say('', tr('Changing the bike…'));
      const r = await fetch('/api/ai-chats', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: localStorage.getItem('strava_access_token'), action: 'set-bike', id, gear_id }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.detail || d.error || r.status);
      a.gear_id = gear_id;
      if (d.name) a.name = d.name;
      if (d.description != null) a.description = d.description;
      const t = document.getElementById('actModalTitle'); if (t && d.name) t.textContent = d.name;
      say('ok', '✓ ' + tr('Bike changed on Strava.'));
    } else {
      say('', tr('Changing the bike…'));
      await apiPut('/activities/' + id, { gear_id });
      a.gear_id = gear_id;
      say('ok', '✓ ' + tr('Bike changed on Strava.'));
    }
    aiSyncCache();
    if (typeof _renderActList === 'function') _renderActList((document.getElementById('actSearch') || {}).value || '');
  } catch (e) {
    sel.value = prev || '';
    say('err', tr('Couldn’t change the bike') + ' (' + ((e && e.message) || e) + '). ' + tr('Your login may need the activity:write permission. Reconnect Strava.'));
  }
  sel.disabled = false;
}

/* Settings → Auto-caption webhook (owner only): is it subscribed, does the server
   hold a token that can write, and what happened to the latest events. */
async function aiWebhookStatus() {
  const card = document.getElementById('webhookCard'), out = document.getElementById('webhookStatus');
  if (!card || !out || !_isAiOwner()) return;
  card.style.display = '';
  const token = localStorage.getItem('strava_access_token');
  if (!token) return;
  out.className = 'ai-test-result'; out.textContent = tr('Checking…');
  let d;
  try {
    const r = await fetch('/api/ai-chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action: 'webhook-status' }) });
    d = r.ok ? await r.json() : null;
  } catch {}
  if (!d) { out.className = 'ai-test-result err'; out.textContent = tr('Could not check the webhook. Try again.'); return; }
  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const line = (ok, text) => '<div>' + (ok ? '✅ ' : '❌ ') + text + '</div>';
  const when = t => t ? new Date(t).toLocaleString() : '';
  const working = d.subscription && d.token.write;
  out.className = 'ai-test-result ' + (working ? 'ok' : 'err');
  out.innerHTML = '<b>' + (working ? tr('Working') : tr('Not working')) + '</b>'
    + line(!!d.subscription, d.subscription ? tr('Strava sends new activities here') : tr('No Strava webhook subscription'))
    + line(d.token.write, d.token.write ? trf('Can write to your Strava (token saved {0})', when(d.token.saved_at))
      : d.token.saved_at ? tr('The saved token can’t write. Log out and back in, and keep “upload your activities” ticked')
      : tr('No token saved yet, log out and back in once'))
    + (d.events.length ? '<div style="margin-top:8px;color:var(--muted);font-weight:400">' + tr('Latest events') + ':</div>'
      + d.events.map(e => '<div style="font-weight:400;color:var(--muted)">' + esc(when(e.at)) + ' · ' + esc(e.aspect) + ' · <a href="https://www.strava.com/activities/' + esc(e.activity_id) + '" target="_blank" rel="noopener">' + esc(e.activity_id) + '</a>' + esc(e.result) + '</div>').join('')
      : '<div style="margin-top:8px;color:var(--muted);font-weight:400">' + tr('No events logged yet.') + '</div>');
}

/* Verify the selected provider works (no tokens spent). Reused by the Test
   button and auto-run when the provider/model changes, so the choice is clearly
   saved AND confirmed working. */
async function aiTestConnection(savedHint) {
  const out = document.getElementById('aiTestResult');
  const btn = document.getElementById('aiTestBtn');
  if (!out) return;
  const token = localStorage.getItem('strava_access_token');
  if (!token) { out.className = 'ai-test-result err'; out.textContent = 'Connect to Strava first.'; return; }
  const { provider, model, key } = aiProviderModel();
  out.className = 'ai-test-result'; out.textContent = (savedHint ? 'Saved ✓' : '') + 'checking ' + provider + '…';
  if (btn) btn.disabled = true;
  try {
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, provider, model, key, test: true }) });
    const data = await r.json().catch(() => ({}));
    if (r.ok && data.ok) { aiInsightOff = false; out.className = 'ai-test-result ok'; out.innerHTML = '✓ Saved, <b>' + provider + '</b> is configured and ready.'; }
    else { out.className = 'ai-test-result err'; out.innerHTML = aiErrorMessage(data, r.status); }
  } catch { out.className = 'ai-test-result err'; out.textContent = 'Network error, could not reach the server.'; }
  finally { if (btn) btn.disabled = false; }
}

/* Per-section AI insight — analyses exactly what is RENDERED ON THE PAGE (the
   actual stat cards / tables / numbers the user sees, in their chosen units),
   not the global summary. Cached per section by a hash of the on-screen text,
   so it only calls the AI when what's shown actually changes. */
const AI_SECTION_LABEL = {
  statRow:           'Overview',
  cyclingSection:    'Cycling',
  runningSection:    'Running',
  trendsSection:     'Trends, weekly distance, year-over-year and the year in review',
  bestSection:       'Best Efforts',
  milestonesSection: 'Achievements, trophies (all-time, year-to-date and last-4-week training totals, NOT KOM/segment awards), distance/elevation milestones and personal records',
  calSection:        'Calendar, activity frequency and consistency',
  heatSection:       'Heatmap, where you train (geographic spread of routes)',
  powerSection:      'Power: FTP, W/kg, normalized power, intensity, efficiency (watts per heartbeat) and power-meter rides',
  sleepSection:      'Sleep & Recovery, measured sleep stages joined to training days (a night is labelled by the morning of waking)',
};

/* Per-section computed context for pages whose data isn't readable from the DOM
   (a map, a calendar grid). Kept factual and aggregate — no place names. */
const AI_SECTION_EXTRA = {
  // The Sleep section renders asynchronously and draws most of its numbers into
  // canvases, so scraping the DOM is both slow and lossy. Hand the model the
  // same computed summary the chat uses instead.
  async sleepSection() {
    if (typeof sleepAiEnsure !== 'function') return '';
    await sleepAiEnsure();
    const s = (typeof sleepAiSummary === 'function') ? sleepAiSummary() : null;
    if (!s) return '';
    return 'Computed sleep summary (minutes unless stated; a night is labelled by the '
      + 'morning of waking):\n' + JSON.stringify({
        coverage: s.coverage,
        baseline: s.baseline,
        night_after_training_vs_rest: s.night_after_training_vs_rest,
        by_day_of_week: s.by_day_of_week,
        ride_start_time: s.ride_start_time,
        recovery_arc: s.recovery_arc_around_2h_plus_days,
        bedtime_regression: s.bedtime_regression,
        stage_mix_by_year: s.stage_mix_by_year,
        correlations: s.correlations,
      });
  },

  async heatSection() {
    const mapped = acts.filter(a => a.start_latlng && a.start_latlng.length === 2);
    if (!mapped.length) return 'No GPS-mapped activities.';

    // densest ~1km cell = the area ridden most often
    const cells = {};
    mapped.forEach(a => {
      const k = a.start_latlng[0].toFixed(2) + ',' + a.start_latlng[1].toFixed(2);
      (cells[k] || (cells[k] = { n: 0, lat: 0, lng: 0 }));
      cells[k].n++; cells[k].lat += a.start_latlng[0]; cells[k].lng += a.start_latlng[1];
    });
    const top = Object.values(cells).sort((x, y) => y.n - x.n)[0];
    const mainLat = top.lat / top.n, mainLng = top.lng / top.n;
    // the densest start cell is the athlete's home — never name it to the AI

    // rides furthest from that main area, with their location names
    const byDist = mapped.map(a => ({ a, d: aiHaversine(mainLat, mainLng, a.start_latlng[0], a.start_latlng[1]) }))
      .sort((x, y) => y.d - x.d);
    const far = [];
    for (let i = 0; i < byDist.length && far.length < 2; i++) {
      if (byDist[i].d < 5) break; // not meaningfully far from home
      const w = byDist[i];
      const loc = destName(w.a.route_places); // destination, never the start
      far.push('"' + ((w.a.name || 'a ride').slice(0, 40)) + '"' + (loc ? ' to ' + loc : '') + ' (~' + Math.round(w.d) + ' km away)');
    }

    let s = mapped.length + ' of ' + acts.length + ' activities have GPS routes. ' + top.n + ' of them start from the same home area (never name or guess where it is).';
    if (far.length) s += ' Rides that started furthest from home: ' + far.join('; ') + '.';
    // most-visited destinations (turnaround villages), from the stored route places
    const dest = {};
    acts.forEach(a => { const f = a.route_places && a.route_places.furthest_place && destName(a.route_places); if (f) dest[f] = (dest[f] || 0) + 1; });
    const topDest = Object.entries(dest).sort((x, y) => y[1] - x[1]).slice(0, 8);
    if (topDest.length) s += ' Most-visited ride destinations (furthest point from start): ' + topDest.map(([p, n]) => p + ' ×' + n).join('; ') + '.';
    return s;
  },
  calSection() {
    const now = Date.now(), DAY = 86400000, days = new Set();
    let d30 = 0, d90 = 0;
    acts.forEach(a => {
      if (a.start_date) days.add((a.start_date_local||a.start_date).slice(0, 10));
      const age = (now - new Date(a.start_date).getTime()) / DAY;
      if (age <= 30) d30++; if (age <= 90) d90++;
    });
    return acts.length + ' activities across ' + days.size + ' distinct days. Last 30 days: ' + d30 + ' activities; last 90 days: ' + d90 + '.';
  },
};

function aiHash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h.toString(36); }

/* Distance between two lat/lng points in km (haversine). */
function aiHaversine(aLat, aLng, bLat, bLng) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad, dLng = (bLng - aLng) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/* Visible text of a section, excluding the insight banner itself. */
function aiSectionText(sec) {
  const parts = [];
  sec.childNodes.forEach(n => {
    if (n.nodeType === 1 && n.classList && (n.classList.contains('ai-insight') || n.classList.contains('no-ai'))) return;
    // .no-ai = where the athlete starts (home) — read from a copy with it removed so it never reaches the AI
    if (n.nodeType === 1 && n.querySelector('.no-ai')) {
      const c = n.cloneNode(true);
      c.querySelectorAll('.no-ai').forEach(e => e.remove());
      n = c;
    }
    const t = (n.innerText || n.textContent || '').trim();
    if (t) parts.push(t);
  });
  return parts.join('\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{2,}/g, '\n').trim().slice(0, 1800);
}

/* Data behind the charts on a page (Chart.js draws numbers into <canvas>, so
   they're invisible to text scraping). Reads each chart's labels + series. */
function aiChartData(sec) {
  if (typeof charts === 'undefined' || !charts) return '';
  const out = [];
  sec.querySelectorAll('canvas').forEach(cv => {
    const ch = charts[cv.id];
    if (!ch || !ch.data || !ch.data.datasets) return;
    let title = '', p = cv.parentElement, hops = 0;
    while (p && p !== sec && hops < 4 && !title) {
      const head = p.querySelector('[class*="title" i], h2, h3, h4');
      if (head && head.innerText) title = head.innerText.trim().split('\n')[0];
      p = p.parentElement; hops++;
    }
    const labels = ch.data.labels || [];
    ch.data.datasets.forEach(ds => {
      const vals = (ds.data || []).map((v, i) => {
        const num = (v && typeof v === 'object') ? (v.y != null ? v.y : (v.r != null ? v.r : '')) : v;
        return (labels[i] != null ? labels[i] : i) + '=' + num;
      });
      if (vals.length) out.push((title || ds.label || 'series') + (title && ds.label ? ' / ' + ds.label : '') + ': ' + vals.join(', '));
    });
  });
  return out.join('\n').slice(0, 2600);
}

/* Insights are cheap on purpose: a saved one is shown straight from localStorage
   (no call); it's only rewritten when the page's numbers changed AND it's over
   AI_INS_MAX_AGE old — or when ↻ is tapped. One per page × sport × language. */
const AI_INS_MAX_AGE = 7 * 86400000;
async function aiSectionInsight(sectionId, tries = 0, force = false) {
  const label = AI_SECTION_LABEL[sectionId];
  if (!label || aiInsightOff || (typeof isViewOff === 'function' && isViewOff('ai'))) return; // off in Settings → no call
  if (typeof acts === 'undefined' || !acts.length) return;
  const sec = document.getElementById(sectionId);
  if (!sec) return;

  // The Overview insight lives in its own container pinned above everything
  // (Readiness, stat cards); every other section carries it just under its title.
  let el;
  if (sectionId === 'statRow') {
    el = document.getElementById('ovAiInsight');
    if (el) el.classList.add('ai-insight');
  } else {
    el = sec.querySelector(':scope > .ai-insight');
    if (!el) {
      el = document.createElement('div');
      el.className = 'ai-insight';
      const title = sec.querySelector(':scope > .section-title');
      if (title) title.insertAdjacentElement('afterend', el); else sec.insertBefore(el, sec.firstChild);
    }
  }
  if (!el) return;
  const drop = () => { if (el.id === 'ovAiInsight') el.style.display = 'none'; else el.remove(); };
  // Same guard as the Readiness card: this runs async (retries + model call), so
  // the Overview's own container must stay hidden if the user has moved on.
  const render = (txt, done) => {
    el.style.display = (el.id === 'ovAiInsight' && typeof isOverviewVisible === 'function' && !isOverviewVisible()) ? 'none' : '';
    el.innerHTML = '<span class="ai-ins-icon">' + AI_ICON + '</span><div class="ai-ins-text">' + txt + '</div>'
      + (done ? '<button type="button" class="ai-ins-refresh" title="' + tr('New insight') + '" aria-label="' + tr('New insight') + '">↻</button>' : '');
    const b = el.querySelector('.ai-ins-refresh');
    if (b) b.onclick = () => aiSectionInsight(sectionId, 0, true);
  };

  // Build context from what's on the page: visible text + chart data + any
  // per-section computed extras (for map/calendar pages with no on-screen text).
  const screen = aiSectionText(sec);
  const chartTxt = aiChartData(sec);
  let extra = '';
  try { const fn = AI_SECTION_EXTRA[sectionId]; extra = fn ? await fn() : ''; } catch {}
  const combined = [screen, chartTxt && ('Chart data (label=value):\n' + chartTxt), extra].filter(Boolean).join('\n\n').trim();

  // Some pages (Trophies, Gear, Segments) load asynchronously — retry until ready.
  // A section that is still fetching has plenty of text ("Loading sleep data…"),
  // so a length check alone is not enough — it would ship the placeholder to the
  // model and get back "no data is available to analyse".
  // NB: scope the spinner check away from our own element - .ai-insight
  // holds ai-dots while it waits, so an unscoped query would match itself
  // and retry until it hit the cap.
  const stillLoading = /^\s*(Loading|Memuat)/i.test(screen)
    || [...sec.querySelectorAll('.ai-dots, .spin')].some(n => !n.closest('.ai-insight'));
  if (combined.length < 30 || stillLoading) {
    if (tries < 8) { render('<span class="ai-dots"><span></span><span></span><span></span></span>'); setTimeout(() => aiSectionInsight(sectionId, tries + 1, force), 500); }
    else drop();
    return;
  }
  // Cache per language: the displayed numbers are identical in EN and ID, so
  // without the language in the key a cached English insight would keep showing
  // after switching to Indonesian (and vice-versa).
  const sport = typeof milestoneMode !== 'undefined' && milestoneMode ? milestoneMode : 'all';
  const key = 'ai_ins_' + sectionId + '_' + sport + '_' + (window.LANG || 'en'), sig = aiHash(combined);
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
  if (!force && cached && cached.text && (cached.sig === sig || Date.now() - (cached.at || 0) < AI_INS_MAX_AGE)) { render(aiMd(cached.text), true); return; }

  const token = localStorage.getItem('strava_access_token');
  if (!token) { drop(); return; }
  const { provider, model, key: apiKey } = aiProviderModel();
  const messages = [
    { role: 'system', content:
      'You are a sharp, neutral sports-data analyst. From what is shown on one dashboard page, surface ONE specific, non-obvious insight that CONNECTS multiple numbers. E.g. how speed relates to distance or elevation, a trend across weeks/months, the balance between sports, consistency, or an outlier and what it implies. '
      + 'Do NOT just praise a single headline stat (like top speed) and do NOT use motivational filler or exclamations. Use ONLY the numbers given; never invent data or mention metrics that are not present. ' + aiLangLine() + '1–2 plain sentences, max 40 words. No headings, no preamble.' },
    { role: 'user', content: 'This is the "' + label + '" page. On-screen content (headings, stats and chart data):\n"""\n' + combined + '\n"""\nGive one analytical insight connecting these numbers.' },
  ];
  render('<span class="ai-dots"><span></span><span></span><span></span></span>');
  try {
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, messages, provider, model, key: apiKey }) });
    const data = await r.json().catch(() => ({}));
    if (r.ok && data.text) { try { localStorage.setItem(key, JSON.stringify({ sig, text: data.text, at: Date.now() })); } catch {} render(aiMd(data.text), true); }
    else if (cached && cached.text) render(aiMd(cached.text), true);   // keep the old one rather than nothing
    else { if (data.error === 'provider_not_configured' || data.error === 'not_authorized') aiInsightOff = true; drop(); }
  } catch { if (cached && cached.text) render(aiMd(cached.text), true); else drop(); }
}

/* A signature of the current activity data — changes when a new activity
   appears (or a refresh adds data), so we can cache the highlight until then. */
function aiDataSig() {
  if (typeof acts === 'undefined' || !acts.length) return 'none';
  const a = acts[0] || {};
  // include the language so the cached highlight regenerates when you switch EN/ID
  return (window.LANG || 'en') + ':' + acts.length + ':' + (a.id || '') + ':' + (a.start_date || '');
}

/* Auto "highlight" shown at the top of the popup. Cached in localStorage and
   only regenerated when the data signature changes (new activity / refresh). */
async function aiLoadHighlight() {
  const el = document.getElementById('aiHighlight');
  if (!el) return;
  if (typeof acts === 'undefined' || !acts.length) { el.style.display = 'none'; return; }
  const sig = aiDataSig();
  const show = inner => { el.style.display = ''; el.innerHTML = '<div class="ai-hl-label">' + AI_ICON + ' ' + tr('Highlight') + '</div><div class="ai-hl-body">' + inner + '</div>'; };

  // serve cached highlight unless new data has arrived
  if (localStorage.getItem('ai_highlight_sig') === sig) {
    const cached = localStorage.getItem('ai_highlight');
    if (cached) { show(aiMd(cached)); return; }
  }
  const token = localStorage.getItem('strava_access_token');
  if (!token) { el.style.display = 'none'; return; }
  const provider = (document.getElementById('aiProvider') || {}).value || localStorage.getItem('ai_provider') || 'deepseek';
  const model = ((document.getElementById('aiModel') || {}).value || localStorage.getItem('ai_model') || '').trim() || undefined;
  const key = ((document.getElementById('aiKey') || {}).value || localStorage.getItem('ai_key') || '').trim() || undefined;
  const summary = aiSummaryCache || (aiSummaryCache = aiBuildSummary());
  const messages = [
    { role: 'system', content: AI_SYS + ' ' + aiLangLine() + '\n\nAthlete data (JSON):\n' + JSON.stringify(summary) },
    { role: 'user', content: 'In ONE short sentence (max 25 words), give the single most noteworthy highlight about my recent training. No preamble, no headings, no markdown.' },
  ];
  show('<span class="ai-dots"><span></span><span></span><span></span></span>');
  try {
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, messages, provider, model, key }) });
    const data = await r.json().catch(() => ({}));
    if (r.ok && data.text) {
      localStorage.setItem('ai_highlight', data.text);
      localStorage.setItem('ai_highlight_sig', sig);
      show(aiMd(data.text));
    } else { el.style.display = 'none'; }
  } catch { el.style.display = 'none'; }
}

/* Whether an AI provider is configured server-side. null = not yet checked. */
let aiConfigured = null;
async function aiCheckConfigured() {
  const token = localStorage.getItem('strava_access_token');
  if (!token) return true; // not connected → let the chat show its own message
  try {
    const { provider, model, key } = aiProviderModel();
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, provider, model, key, test: true }) });
    const data = await r.json().catch(() => ({}));
    if (r.ok && data.ok) { aiConfigured = true; return true; }
    if (data.error === 'provider_not_configured' || data.error === 'not_authorized') { aiConfigured = false; return false; }
    return true; // ambiguous (rate limit / network) → don't block
  } catch { return true; }
}

/* Send the user to Settings to set up a provider (when AI isn't configured). */
function aiGoSetup() {
  if (typeof navScrollTo === 'function') navScrollTo('settingsSection');
  const prov = document.getElementById('aiProvider'), card = prov && prov.closest('.help-card');
  if (card) { card.scrollIntoView({ behavior: smoothB(), block: 'center' }); card.classList.add('ai-flash'); setTimeout(() => card.classList.remove('ai-flash'), 1600); }
  const out = document.getElementById('aiTestResult');
  if (out) { out.className = 'ai-test-result err'; out.innerHTML = 'Pick an AI provider and tap <b>Test connection</b> to set up the AI Coach.'; }
}

/* The AI Coach is a page now (#coachSection). openAIModal keeps its name for
   the FAB / top-nav buttons and just goes there. */
function openAIModal() {
  if (typeof navScrollTo === 'function') navScrollTo('coachSection', document.querySelector('#sidebar .nav-link[onclick*="coachSection"]'));
}
function closeAIModal() {} // nothing to close any more

/* Size the page to exactly the space left below its title, so the page itself
   never scrolls — only the conversation list and the chat log do. Re-run on
   resize and whenever something above it (the status bar) changes height. */
function aiCoachFit() {
  const el = document.querySelector('#coachSection .coach');
  if (!el || !el.offsetParent) return;
  if (window.innerWidth <= 760) { el.style.height = ''; return; } // stacked on phones: let the page scroll
  const top = el.getBoundingClientRect().top + window.scrollY;
  const h = Math.max(420, window.innerHeight - top - 16);
  el.style.height = h + 'px';
  // the content area's bottom padding: take back a little overflow that's left
  // (capped, so something transient on the page can't shrink it a lot)
  const over = document.scrollingElement.scrollHeight - window.innerHeight;
  if (over > 0 && over <= 40) el.style.height = (h - over) + 'px';
}
window.addEventListener('resize', aiCoachFit);
if (window.ResizeObserver) new ResizeObserver(() => aiCoachFit()).observe(document.body);

// called by navScrollTo when the page opens
async function aiCoachShow() {
  aiCoachFit();
  requestAnimationFrame(aiCoachFit); setTimeout(aiCoachFit, 350); // after layout settles (scroll-to-top, status bar)
  if (aiConfigured !== true) {
    const okConf = await aiCheckConfigured();
    if (!okConf) { aiGoSetup(); return; }
  }
  aiRenderChatList();
  aiLoadHighlight();
  aiCloudSync();
  const log = document.getElementById('aiLog'); if (log) log.scrollTop = log.scrollHeight;
  setTimeout(() => { const i = document.getElementById('aiInput'); if (i) i.focus(); }, 60);
}

/* Developer mode: visit with ?dev=1 to reveal owner/dev-only setup notes
   (Vercel env-var steps, key-safety disclaimer). Persists; ?dev=0 turns it off. */
(function () {
  try {
    const p = new URLSearchParams(location.search);
    if (p.get('dev') === '1') localStorage.setItem('dev_mode', '1');
    if (p.get('dev') === '0') localStorage.removeItem('dev_mode');
    if (localStorage.getItem('dev_mode') === '1' && document.body) document.body.classList.add('dev');
  } catch {}
})();

/* Aggregate `acts` into a small JSON blob. Metric throughout, independent of the
   km/mi UI toggle, so the model always gets stable units. */
function aiBuildSummary() {
  const sorted = [...acts].sort((a, b) => new Date(b.start_date) - new Date(a.start_date));
  const now = Date.now(), DAY = 86400000;
  const ageDays = d => (now - new Date(d).getTime()) / DAY;

  const km = m => +((m || 0) / 1000).toFixed(1);
  const sum = (arr, f) => arr.reduce((s, a) => s + (f(a) || 0), 0);
  const agg = arr => ({
    activities: arr.length,
    km: km(sum(arr, a => a.distance)),
    elev_m: Math.round(sum(arr, a => a.total_elevation_gain)),
    hours: +(sum(arr, a => a.moving_time) / 3600).toFixed(1),
  });

  // per-sport totals
  const bySport = {};
  sorted.forEach(a => {
    const t = a.type || 'Other';
    (bySport[t] || (bySport[t] = { activities: 0, km: 0, elev_m: 0 }));
    bySport[t].activities++;
    bySport[t].km += km(a.distance);
    bySport[t].elev_m += Math.round(a.total_elevation_gain || 0);
  });
  Object.values(bySport).forEach(s => s.km = +s.km.toFixed(1));

  // last 6 calendar months of distance
  const monthly = {};
  sorted.forEach(a => {
    if (ageDays(a.start_date) > 190) return;
    const k = a.start_date.slice(0, 7);
    monthly[k] = +((monthly[k] || 0) + km(a.distance)).toFixed(1);
  });

  const kmh = ms => +(((ms || 0) * 3.6)).toFixed(1);
  const rideRow = a => ({
    date: a.start_date.slice(0, 10), type: a.type, km: km(a.distance),
    elev_m: Math.round(a.total_elevation_gain || 0),
    avg_kmh: kmh(a.average_speed), max_kmh: cleanMax(a) ? kmh(cleanMax(a)) : null,
    ...(isVirtual(a) ? { indoor: virtualApp(a) } : {}),
  });

  // fastest rides across the ENTIRE history (by average speed) — so the AI is
  // never blind to a fast ride just because it's older than the recent few.
  const fastest = sorted.filter(a => (a.average_speed || 0) > 0 && realSpeed(a))
    .sort((x, y) => (y.average_speed || 0) - (x.average_speed || 0))
    .slice(0, 5).map(rideRow);

  // Sleep is owner-only and loads asynchronously; include it when it's ready.
  let sleep = null;
  try { if (typeof sleepAiSummary === 'function') sleep = sleepAiSummary(); } catch {}

  return {
    ...(sleep ? { sleep } : {}),
    totals: { ...agg(sorted), date_range: [sorted.at(-1)?.start_date.slice(0, 10), sorted[0]?.start_date.slice(0, 10)] },
    by_sport: bySport,
    last_4_weeks: agg(sorted.filter(a => ageDays(a.start_date) <= 28)),
    prev_4_weeks: agg(sorted.filter(a => ageDays(a.start_date) > 28 && ageDays(a.start_date) <= 56)),
    monthly_km_last_6mo: monthly,
    fastest_rides_all_time: fastest,
    recent: sorted.slice(0, 8).map(a => ({ name: a.name, min: Math.round((a.moving_time || 0) / 60), ...rideRow(a) })),
    ...((p => p ? { training_plan: p } : {})(typeof plAiSummary === 'function' ? plAiSummary() : null)),
  };
}

/* Tiny markdown → HTML (headings, bold, bullets, numbered, tables, paragraphs). */
function aiMd(s) {
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  const isDelim = l => /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(l) || /^\s*\|(\s*:?-+:?\s*\|)+\s*$/.test(l);

  const lines = s.split('\n');
  let html = '', inUl = false, inOl = false;
  const closeLists = () => { if (inUl) { html += '</ul>'; inUl = false; } if (inOl) { html += '</ol>'; inOl = false; } };

  for (let i = 0; i < lines.length; i++) {
    let ln = lines[i];

    // GitHub-style table: header row + delimiter row + body rows
    if (ln.includes('|') && i + 1 < lines.length && isDelim(lines[i + 1])) {
      closeLists();
      const head = cells(ln);
      const body = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes('|') && lines[j].trim()) { body.push(cells(lines[j])); j++; }
      html += '<div class="ai-tablewrap"><table class="ai-table"><thead><tr>'
        + head.map(h => '<th>' + inline(h) + '</th>').join('')
        + '</tr></thead><tbody>'
        + body.map(r => '<tr>' + head.map((_, c) => '<td>' + inline(r[c] || '') + '</td>').join('') + '</tr>').join('')
        + '</tbody></table></div>';
      i = j - 1;
      continue;
    }

    let m;
    if ((m = ln.match(/^#{1,6}\s+(.*)/))) { closeLists(); html += `<h4>${inline(m[1])}</h4>`; }
    else if ((m = ln.match(/^\s*[-*]\s+(.*)/))) { if (inOl) { html += '</ol>'; inOl = false; } if (!inUl) { html += '<ul>'; inUl = true; } html += `<li>${inline(m[1])}</li>`; }
    else if ((m = ln.match(/^\s*\d+\.\s+(.*)/))) { if (inUl) { html += '</ul>'; inUl = false; } if (!inOl) { html += '<ol>'; inOl = true; } html += `<li>${inline(m[1])}</li>`; }
    else if (ln.trim()) { closeLists(); html += `<p>${inline(ln)}</p>`; }
    else closeLists();
  }
  closeLists();
  return html;
}

function aiAppend(role, html, cls) {
  const log = document.getElementById('aiLog');
  const row = document.createElement('div');
  row.className = 'ai-row ai-row-' + role;
  if (role === 'bot') {
    const av = document.createElement('div');
    av.className = 'ai-avatar';
    av.innerHTML = AI_ICON;
    row.appendChild(av);
  }
  const div = document.createElement('div');
  div.className = 'ai-msg ai-' + role + (cls ? ' ' + cls : '');
  div.innerHTML = html;
  row.appendChild(div);
  // copy button on real bot replies (not errors or the thinking dots)
  if (role === 'bot' && cls !== 'err' && html.indexOf('ai-dots') === -1) {
    const cp = document.createElement('button');
    cp.className = 'ai-copy'; cp.type = 'button'; cp.title = 'Copy reply'; cp.setAttribute('aria-label', 'Copy reply');
    cp.textContent = '⧉';
    cp.onclick = () => { try { navigator.clipboard.writeText(div.innerText); cp.textContent = '✓'; setTimeout(() => { cp.textContent = '⧉'; }, 1200); } catch {} };
    row.appendChild(cp);
  }
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
  return row; // return the row so the "thinking" placeholder removes cleanly
}

/* Turn an /api/ai error response into a clear, specific message. */
function aiErrorMessage(data, status) {
  const code = data && data.error;
  const fixed = {
    provider_not_configured: 'No API key is set on the server for this provider yet. Add <code>' + ((data && data.envVar) || 'the API key') + '</code> in Vercel → Settings → Environment Variables, then redeploy.',
    not_authorized: 'The AI Coach is limited to the dashboard owner\'s Strava account.',
    invalid_strava_token: 'Your Strava session expired. Hit Refresh and try again.',
    unknown_provider: 'That AI provider isn\'t supported.',
    bad_request: 'The request was malformed. Try reloading the page.',
  };
  if (fixed[code]) return fixed[code];

  if (code === 'provider_error') {
    const detail = String((data && data.detail) || ('HTTP ' + (data && data.status))).trim();
    const d = detail.toLowerCase();
    const st = data && data.status;
    let hint;
    if (st === 402 || /balance|credit|quota|insufficient|billing|payment/.test(d))
      hint = '💳 This usually means the account is <b>out of credit</b>. Top up your provider account (DeepSeek is prepaid, add a few dollars in the DeepSeek console).';
    else if (st === 401 || st === 403 || /invalid.*key|unauthor|authentication|api key/.test(d))
      hint = '🔑 Your <b>API key looks invalid</b>. Double-check the value you set in Vercel for this provider.';
    else if (st === 429 || /rate.?limit|too many/.test(d))
      hint = '⏳ You\'ve hit the provider\'s <b>rate limit</b>. Wait a moment and try again.';
    else if (st === 404 || /model/.test(d))
      hint = 'ℹ️ The model name may be wrong. Clear the model box in Settings to use the default, or check the provider\'s model list.';
    return 'The AI provider rejected the request:<br><b>“' + detail + '”</b>' + (hint ? '<br>' + hint : '');
  }

  if (code === 'upstream_error') return 'Could not reach the AI provider (network/upstream error). Try again shortly.';
  return 'Something went wrong' + (status ? ' (HTTP ' + status + ')' : '') + '. Try again.';
}

let _aiBusy = false;
async function aiSend(userText) {
  if (_aiBusy) return; // one question at a time
  if (typeof acts === 'undefined' || !acts.length) { aiAppend('bot', 'Load your activities first.', 'err'); return; }
  const token = localStorage.getItem('strava_access_token');
  if (!token) { aiAppend('bot', 'You need to be connected to Strava.', 'err'); return; }
  _aiBusy = true;
  const sendBtn = document.querySelector('#aiForm .ai-send');
  if (sendBtn) sendBtn.disabled = true;

  aiAppend('user', aiMd(userText));
  aiMessages.push({ role: 'user', content: userText });
  aiPersist();
  const thinking = aiAppend('bot', '<span class="ai-dots"><span></span><span></span><span></span></span>');

  // Pull the sleep export in first so even the first question already has it.
  if (typeof sleepAiEnsure === 'function') { try { await sleepAiEnsure(); } catch {} }

  const summary = aiSummaryCache || (aiSummaryCache = aiBuildSummary());
  const sys = { role: 'system', content: AI_SYS + ' ' + aiLangLine() + '\n\nAthlete data (JSON):\n' + JSON.stringify(summary) };
  const messages = [sys, ...aiMessages.slice(-16)]; // keep ~8 exchanges of memory

  const provider = (document.getElementById('aiProvider') || {}).value || 'deepseek';
  const model = ((document.getElementById('aiModel') || {}).value || '').trim() || undefined;
  const key = ((document.getElementById('aiKey') || {}).value || localStorage.getItem('ai_key') || '').trim() || undefined;

  try {
    const r = await fetch('/api/ai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, messages, provider, model, key }),
    });
    const data = await r.json().catch(() => ({}));
    thinking.remove();
    if (!r.ok || !data.text) {
      aiAppend('bot', aiErrorMessage(data, r.status), 'err');
      return;
    }
    aiAppend('bot', aiMd(data.text));
    aiMessages.push({ role: 'assistant', content: data.text });
    aiPersist();
  } catch (e) {
    thinking.remove();
    aiAppend('bot', 'Network error, could not reach the AI.', 'err');
  } finally {
    _aiBusy = false;
    if (sendBtn) sendBtn.disabled = false;
  }
}

/* ── wire UI (elements live in index.html, so this runs at load) ── */
(function () {
  const form = document.getElementById('aiForm');
  if (!form) return;
  const input = document.getElementById('aiInput');

  // remember the chosen provider/model across visits — and on change, save +
  // auto-check so it's obvious the choice stuck and whether that provider works
  const prov = document.getElementById('aiProvider'), mdl = document.getElementById('aiModel'), keyEl = document.getElementById('aiKey');
  if (prov) {
    const saved = localStorage.getItem('ai_provider'); if (saved) prov.value = saved;
    prov.onchange = () => { localStorage.setItem('ai_provider', prov.value); aiTestConnection(true); };
  }
  if (mdl) {
    mdl.value = localStorage.getItem('ai_model') || '';
    mdl.onchange = () => { localStorage.setItem('ai_model', mdl.value.trim()); aiTestConnection(true); };
  }
  if (keyEl) {
    keyEl.value = localStorage.getItem('ai_key') || '';
    keyEl.onchange = () => { localStorage.setItem('ai_key', keyEl.value.trim()); };
  }

  // the textarea grows with its content (CSS max-height caps it)
  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; };
  input.addEventListener('input', grow);

  form.addEventListener('submit', e => {
    e.preventDefault();
    const t = input.value.trim();
    if (!t) return;
    input.value = '';
    grow();
    aiSend(t);
  });
  // Enter sends, Shift+Enter newline
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });

  // once a conversation is running, hide the intro + goal field so the chat
  // gets the vertical space (matters most on phones)
  const logEl = document.getElementById('aiLog');
  const bodyEl = document.querySelector('#coachSection .coach-main');
  if (logEl && bodyEl) {
    const upd = () => bodyEl.classList.toggle('ai-compact', !!logEl.children.length);
    new MutationObserver(upd).observe(logEl, { childList: true });
    upd();
  }

  // Settings → Save (persist choice) and Test connection (token-free check)
  const saveBtn = document.getElementById('aiSaveBtn');
  if (saveBtn) saveBtn.addEventListener('click', () => {
    if (prov) localStorage.setItem('ai_provider', prov.value);
    if (mdl) localStorage.setItem('ai_model', mdl.value.trim());
    if (keyEl) localStorage.setItem('ai_key', keyEl.value.trim());
    const out = document.getElementById('aiTestResult');
    if (out) { out.className = 'ai-test-result ok'; out.innerHTML = 'Saved ✓, <b>' + (prov ? prov.value : 'provider') + '</b> selected. Tap “Test connection” to verify it works.'; }
  });
  const testBtn = document.getElementById('aiTestBtn');
  if (testBtn) testBtn.addEventListener('click', () => aiTestConnection(false));

  // restore the open conversation and the list beside it
  aiRenderHistory();
  aiRenderChatList();

  document.querySelectorAll('#coachSection [data-ai-prompt]').forEach(btn => {
    btn.addEventListener('click', () => {
      let p = btn.getAttribute('data-ai-prompt');
      if (p === '__goal__') {
        const gi = document.getElementById('aiGoal');
        const g = (gi.value || '').trim();
        if (!g) { gi.style.display = 'block'; gi.focus(); return; } // compact mode hides it — bring it back
        gi.style.display = '';
        p = `My goal is: "${g}". Based on my data, how am I tracking toward it, and what should I adjust over the next few weeks?`;
      }
      aiSend(p);
    });
  });
})();
