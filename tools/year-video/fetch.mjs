// Read-only: the year's activities from the Personal API → a compact JSON for render.py
import { readFileSync, writeFileSync } from 'node:fs';
const [,, repo, year, out] = process.argv;
const m = readFileSync(repo + '/android/personal.properties', 'utf8').match(/^\s*API_TOKEN\s*=\s*(.+)$/m);
const tok = process.env.ASCENT_API_TOKEN || (m && m[1].trim().replace(/^["']|["']$/g, ''));
const all = [];
for (let offset = 0; ; offset += 500) {
  const r = await fetch(`https://ascent-analytics.doniwirawan.xyz/api/v1/activities?limit=500&offset=${offset}&after=${year}-01-01&before=${+year + 1}-01-01`, { headers: { Authorization: 'Bearer ' + tok } });
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
  const b = await r.json(), l = Array.isArray(b) ? b : b.activities || b.data || b.items;
  if (!l) throw new Error('unexpected shape: ' + Object.keys(b));
  all.push(...l); if (l.length < 500) break;
}
const rows = all.map(a => ({ date: a.start_date_local, type: a.sport_type || a.type, virtual: /^Virtual/.test(a.sport_type || a.type) || (a.trainer === true && /Ride/.test(a.type)),
  distance: a.distance, moving_time: a.moving_time, elev: a.total_elevation_gain, line: a.map?.summary_polyline || null }));
writeFileSync(out, JSON.stringify(rows));
const by = {}; rows.forEach(r => { const k = r.type + (r.virtual ? ' virtual' : ''); by[k] ??= { n: 0, km: 0, routes: 0 }; by[k].n++; by[k].km += r.distance / 1000; by[k].routes += !!r.line; });
const mo = {}; rows.forEach(r => mo[r.date.slice(0, 7)] = (mo[r.date.slice(0, 7)] || 0) + 1);
console.log(rows.length, by, mo);
