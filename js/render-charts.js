/* ── CYCLING ── */
function renderCycling() {
  const rides = acts.filter(isRide);
  if (!rides.length) { document.getElementById('cyclingSection').style.display='none'; return; }

  const fastMaxRide = rides.reduce((a,r)=>cleanMax(r)>cleanMax(a)?r:a, rides[0]);
  const fastAvgRide = rides.reduce((a,r)=>(r.average_speed||0)>(a.average_speed||0)?r:a, rides[0]);
  const fastMax  = cleanMax(fastMaxRide);
  const fastAvg  = fastAvgRide.average_speed||0;
  const longRide = rides.reduce((a,r)=>(r.distance||0)>(a.distance||0)?r:a, rides[0]);

  document.getElementById('cyclingHero').innerHTML = `
    <div class="hero-box hi">
      <div class="hero-label">Fastest Speed (Max)</div>
      <div class="hero-value">${kmh(fastMax)} <span class="hero-unit">${speedUnit()}</span></div>
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(252,76,2,.2);font-size:11px;color:var(--orange);opacity:.8">
        <a href="https://www.strava.com/activities/${fastMaxRide.id}" onclick="openActivityModal('${fastMaxRide.id}');return false;"
           style="color:inherit;text-decoration:none;border-bottom:1px solid rgba(252,76,2,.3);cursor:pointer;">
          ${fastMaxRide.name}</a> &nbsp;·&nbsp; ${fmtDt(fastMaxRide.start_date)} &nbsp;·&nbsp; ${fmtD(fastMaxRide.distance)}${placeTag(fastMaxRide,' &nbsp;·&nbsp; ')}
      </div>
    </div>
    <div class="hero-box hi">
      <div class="hero-label">Best Avg Speed</div>
      <div class="hero-value">${kmh(fastAvg)} <span class="hero-unit">${speedUnit()}</span></div>
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(252,76,2,.2);font-size:11px;color:var(--orange);opacity:.8">
        <a href="https://www.strava.com/activities/${fastAvgRide.id}" onclick="openActivityModal('${fastAvgRide.id}');return false;"
           style="color:inherit;text-decoration:none;border-bottom:1px solid rgba(252,76,2,.3);cursor:pointer;">
          ${fastAvgRide.name}</a> &nbsp;·&nbsp; ${fmtDt(fastAvgRide.start_date)} &nbsp;·&nbsp; ${fmtD(fastAvgRide.distance)}${placeTag(fastAvgRide,' &nbsp;·&nbsp; ')}
      </div>
    </div>
    <div class="hero-box hi">
      <div class="hero-label">Longest Ride</div>
      <div class="hero-value">${fmtD(longRide.distance)}</div>
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(252,76,2,.2);font-size:11px;color:var(--orange);opacity:.8">
        <a href="https://www.strava.com/activities/${longRide.id}" onclick="openActivityModal('${longRide.id}');return false;"
           style="color:inherit;text-decoration:none;border-bottom:1px solid rgba(252,76,2,.3);cursor:pointer;">
          ${longRide.name}</a> &nbsp;·&nbsp; ${fmtDt(longRide.start_date)} &nbsp;·&nbsp; ${fmtT(longRide.moving_time||0)}${placeTag(longRide,' &nbsp;·&nbsp; ')}
      </div>
    </div>
  `;

  // Totals live on the Overview, climbing and records on Training, per-bike km
  // on Gear — this page answers "how's my riding going lately?" instead.
  const sum = list => {
    const d = list.reduce((s,r)=>s+(r.distance||0),0), m = list.reduce((s,r)=>s+(r.moving_time||0),0);
    return { n:list.length, d, e:list.reduce((s,r)=>s+(r.total_elevation_gain||0),0), v:m?d/m:0 };
  };
  const box = (label, value, sub) => `<div class="hero-box"><div class="hero-label">${label}</div><div class="hero-value">${value}</div>${sub||''}</div>`;

  // last 4 weeks vs the 4 before
  const DAY = 86400000, now = Date.now();
  const within = (from, to) => rides.filter(r => { const t = Date.parse(r.start_date); return t >= now-from*DAY && t < now-to*DAY; });
  const cur = sum(within(28,0)), prev = sum(within(56,28));
  const delta = (a, b, fmt) => {
    if (!b) return '';
    const p = Math.round((a-b)/b*100);
    return `<div class="hero-sub"><span style="color:${p>0?'#22c55e':p<0?'#ef4444':'var(--muted)'}">${p ? (p>0?'▲ ':'▼ ')+Math.abs(p)+'%' : tr('no change')}</span> · ${trf('was {0}', fmt(b))}</div>`;
  };
  const elev = m => `${Math.round(elevVal(m)).toLocaleString()} <span class="hero-unit">${elevUnit()}</span>`;
  const spd  = v => `${kmh(v)} <span class="hero-unit">${speedUnit()}</span>`;
  let html = `<div class="ctop-title">${tr('Last 4 weeks vs the 4 before')}</div>
    <div class="cycling-hero cyc-grid">
      ${box(tr('Rides'), cur.n, delta(cur.n, prev.n, x=>x))}
      ${box(tr('Distance'), fmtD(cur.d), delta(cur.d, prev.d, fmtD))}
      ${box(tr('Climbing'), elev(cur.e), delta(cur.e, prev.e, x=>fmtElev(x)))}
      ${box(tr('Avg speed'), cur.v ? spd(cur.v) : '–', cur.v ? delta(cur.v, prev.v, fmtSpeed) : '')}
    </div>`;

  // per bike — average speed depends a lot on which bike it was
  const bikes = (typeof _gearCache!=='undefined' && _gearCache) || (typeof currentAthlete!=='undefined' && currentAthlete && currentAthlete.bikes) || [];
  const byBike = {};
  rides.forEach(r => { if (r.gear_id) (byBike[r.gear_id] = byBike[r.gear_id] || []).push(r); });
  const bikeBoxes = Object.entries(byBike).filter(([,l]) => l.length >= 3).sort((a,b) => b[1].length - a[1].length)
    .map(([id, l]) => {
      const b = bikes.find(x => String(x.id) === String(id));
      if (!b) return '';
      const st = sum(l);
      return box(b.nickname||b.name||'Bike', spd(st.v),
        `<div class="hero-sub">${trf('{0} avg ride', fmtD(st.d/st.n))} · ${Math.round(elevVal(st.e)/kmVal(st.d))} ${elevUnit()}/${distUnit()} · ${trf('{0} rides', st.n)}</div>`);
    }).filter(Boolean);
  if (bikeBoxes.length > 1) html += `<div class="ctop-title">${tr('By bike')}</div><div class="cycling-hero cyc-grid">${bikeBoxes.join('')}</div>`;
  document.getElementById('cyclingForm').innerHTML = html;

  // Speed trend
  const last20 = [...rides].slice(0,20).reverse();
  destroyChart('cSpeedChart');
  charts['cSpeedChart'] = new Chart(document.getElementById('cSpeedChart').getContext('2d'),{
    type:'line',
    data:{ labels:last20.map(r=>fmtDtShort(r.start_date)),
      datasets:[
        { label:t('chAvg'),  data:last20.map(r=>kmh(r.average_speed||0)),
          borderColor:'#FC4C02', backgroundColor:'rgba(252,76,2,.07)', tension:.35, fill:true, pointRadius:3, pointBackgroundColor:'#FC4C02' }
      ]
    },
    options: chartOpts(speedUnit())
  });

  // Distance distribution histogram
  const buckets = [0,20,40,60,80,100,150,200,999];
  const labels2 = ['<20','20-40','40-60','60-80','80-100','100-150','150-200','200+'];
  const counts  = new Array(labels2.length).fill(0);
  rides.forEach(r=>{
    const km = kmVal(r.distance||0);
    for (let i=0;i<buckets.length-1;i++) {
      if (km>=buckets[i] && km<buckets[i+1]) { counts[i]++; break; }
    }
  });
  destroyChart('cDistChart');
  charts['cDistChart'] = new Chart(document.getElementById('cDistChart').getContext('2d'),{
    type:'bar',
    data:{ labels:labels2,
      datasets:[{ data:counts, backgroundColor:'rgba(252,76,2,.7)', borderRadius:4,
                  hoverBackgroundColor:'#FC4C02' }]
    },
    options: chartOpts('rides',false)
  });
}

/* ── RUNNING ── */
function renderRunning() {
  const runs = acts.filter(a => ['Run','VirtualRun','TrailRun'].includes(a.type));
  const sec = document.getElementById('runningSection');
  if (!runs.length) { if (sec) sec.style.display = 'none'; return; }

  const withPace = runs.filter(r => r.average_speed > 0);
  const fastest = withPace.length ? withPace.reduce((a, r) => r.average_speed > a.average_speed ? r : a) : null;
  const longest = runs.reduce((a, r) => (r.distance||0) > (a.distance||0) ? r : a, runs[0]);
  const totDist = runs.reduce((s, r) => s + (r.distance||0), 0);
  const totTime = runs.reduce((s, r) => s + (r.moving_time||0), 0);
  const hrRuns = runs.filter(r => r.average_heartrate > 0);
  const avgHR = hrRuns.length ? Math.round(hrRuns.reduce((s, r) => s + r.average_heartrate, 0) / hrRuns.length) : 0;

  const subline = (r, extra) => r ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(252,76,2,.2);font-size:11px;color:var(--orange);opacity:.8">
      <a href="https://www.strava.com/activities/${r.id}" onclick="openActivityModal('${r.id}');return false;" style="color:inherit;text-decoration:none;border-bottom:1px solid rgba(252,76,2,.3);cursor:pointer;">${r.name}</a> &nbsp;·&nbsp; ${fmtDt(r.start_date)} &nbsp;·&nbsp; ${extra}${placeTag(r,' &nbsp;·&nbsp; ')}</div>` : '';

  document.getElementById('runningHero').innerHTML = `
    <div class="hero-box hi">
      <div class="hero-label">Best Pace</div>
      <div class="hero-value">${fastest ? _pace(fastest.average_speed) : '–'} <span class="hero-unit">/${distUnit()}</span></div>
      ${subline(fastest, fastest ? fmtD(fastest.distance) : '')}
    </div>
    <div class="hero-box hi">
      <div class="hero-label">Longest Run</div>
      <div class="hero-value">${fmtD(longest.distance)}</div>
      ${subline(longest, fmtT(longest.moving_time||0))}
    </div>
    <div class="hero-box"><div class="hero-label">Total Runs</div><div class="hero-value">${runs.length}</div></div>
    <div class="hero-box"><div class="hero-label">Total Distance</div><div class="hero-value">${fmtD(totDist)}</div></div>
    <div class="hero-box"><div class="hero-label">Total Time</div><div class="hero-value">${Math.round(totTime/3600)} <span class="hero-unit">h</span></div></div>
    <div class="hero-box"><div class="hero-label">Avg Heart Rate</div><div class="hero-value">${avgHR||'–'} <span class="hero-unit">bpm</span></div>${avgHR?hrZonePill(avgHR):''}</div>
  `;

  // Top 5 fastest pace
  const top5 = [...withPace].sort((a, b) => b.average_speed - a.average_speed).slice(0, 5);
  const top5max = top5.length ? top5[0].average_speed : 1;
  document.getElementById('runningTop5').innerHTML = top5.length ? `
    <div class="ctop-title">Top 5 Fastest Pace</div>
    <div class="ctop-list">
      ${top5.map((r, i) => `
        <a class="ctop-row" href="https://www.strava.com/activities/${r.id}" onclick="openActivityModal('${r.id}');return false;" rel="noopener">
          <span class="ctop-rank">${i+1}</span>
          <span class="ctop-info"><span class="ctop-name">${r.name}</span><span class="ctop-meta">${fmtDt(r.start_date)} · ${fmtD(r.distance)}</span>${placeTag(r)?`<span class="ctop-meta">${placeTag(r)}</span>`:''}</span>
          <span class="ctop-bar"><span class="ctop-bar-fill" style="width:${(r.average_speed/top5max*100).toFixed(0)}%"></span></span>
          <span class="ctop-val">${_pace(r.average_speed)}<i>/${distUnit()}</i></span>
        </a>`).join('')}
    </div>` : '';

  // Pace trend (last 20 runs) — y is min/unit, faster at top
  const fmtP = v => { if (v == null) return ''; const m = Math.floor(v); const s = Math.round((v - m) * 60); return m + ':' + String(s).padStart(2, '0'); };
  const paceMin = r => r.average_speed ? +(((useImperial?1609.34:1000) / r.average_speed) / 60).toFixed(2) : null;
  const last20 = [...runs].slice(0, 20).reverse();
  destroyChart('rPaceChart');
  charts['rPaceChart'] = new Chart(document.getElementById('rPaceChart').getContext('2d'), {
    type: 'line',
    data: { labels: last20.map(r => fmtDtShort(r.start_date)),
      datasets: [{ data: last20.map(paceMin), borderColor: '#FC4C02', backgroundColor: 'rgba(252,76,2,.07)', tension: .35, fill: true, pointRadius: 3, pointBackgroundColor: '#FC4C02', spanGaps: true }] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#1a1a1a', borderColor: '#2a2a2a', borderWidth: 1, titleColor: '#fff', bodyColor: '#aaa', callbacks: { label: ctx => ' ' + fmtP(ctx.parsed.y) + ' /' + distUnit() } } },
      scales: { x: { grid: { color: '#1c1c1c' }, ticks: { color: '#555', font: { size: 10 }, maxRotation: 45 } },
        y: { reverse: true, grid: { color: '#1c1c1c' }, ticks: { color: '#555', font: { size: 10 }, callback: fmtP } } } }
  });

  // Distance distribution
  const buckets = [0, 5, 10, 15, 21, 30, 42, 999];
  const labels2 = ['<5', '5–10', '10–15', '15–21', '21–30', '30–42', '42+'];
  const counts = new Array(labels2.length).fill(0);
  runs.forEach(r => { const km = (r.distance||0) / 1000; for (let i = 0; i < buckets.length - 1; i++) { if (km >= buckets[i] && km < buckets[i+1]) { counts[i]++; break; } } });
  destroyChart('rDistChart');
  charts['rDistChart'] = new Chart(document.getElementById('rDistChart').getContext('2d'), {
    type: 'bar',
    data: { labels: labels2, datasets: [{ data: counts, backgroundColor: 'rgba(252,76,2,.7)', borderRadius: 4, hoverBackgroundColor: '#FC4C02' }] },
    options: chartOpts('runs', false)
  });
}

/* ── WALKING / SWIMMING / OTHER SPORTS ──
   The Running page for the rest of the sports: hero stats, a top 5, a last-20
   trend and time per month. Pace reads per km for walks and per 100 m for
   swims; "Other" (badminton, workouts…) has no distance, so it ranks and
   charts by time. Each sidebar button hides when there's nothing to show. */
function _renderSportPage(key, list) {
  const sec = document.getElementById(key + 'Section'), nav = document.getElementById('nav-' + key);
  if (nav) nav.style.display = list.length ? '' : 'none';
  if (!list.length) { if (sec) sec.style.display = 'none'; return; }
  const byDist = key !== 'other';
  const W = { walk: ['Walk', 'Walks'], swim: ['Swim', 'Swims'], other: ['Session', 'Sessions'] }[key];
  const pace = key === 'swim' ? _swimPace : _pace, paceU = key === 'swim' ? '/100m' : '/' + distUnit();
  const totDist = list.reduce((s, a) => s + (a.distance || 0), 0);
  const totTime = list.reduce((s, a) => s + (a.moving_time || 0), 0);
  const hr = list.filter(a => a.average_heartrate > 0);
  const avgHR = hr.length ? Math.round(hr.reduce((s, a) => s + a.average_heartrate, 0) / hr.length) : 0;
  const size = a => byDist ? (a.distance || 0) : (a.moving_time || 0);
  const longest = list.reduce((m, a) => size(a) > size(m) ? a : m, list[0]);
  const withPace = list.filter(a => a.average_speed > 0 && a.distance > 0);
  const fastest = withPace.length ? withPace.reduce((m, a) => a.average_speed > m.average_speed ? a : m) : null;
  const typeOf = a => (a.sport_type || a.type || 'Workout').replace(/([a-z])([A-Z])/g, '$1 $2');
  const types = {}; list.forEach(a => { types[typeOf(a)] = (types[typeOf(a)] || 0) + 1; });
  const topType = Object.entries(types).sort((x, y) => y[1] - x[1])[0];
  const maxHR = list.reduce((m, a) => Math.max(m, a.max_heartrate || 0), 0);
  const T = typeof tr === 'function' ? tr : (x => x);
  const subline = (r, extra) => r ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(252,76,2,.2);font-size:11px;color:var(--orange);opacity:.8">
      <a href="https://www.strava.com/activities/${r.id}" onclick="openActivityModal('${r.id}');return false;" style="color:inherit;text-decoration:none;border-bottom:1px solid rgba(252,76,2,.3);cursor:pointer;">${r.name}</a> &nbsp;·&nbsp; ${fmtDt(r.start_date)} &nbsp;·&nbsp; ${extra}${placeTag(r,' &nbsp;·&nbsp; ')}</div>` : '';
  const box = (lbl, val, extra = '') => `<div class="hero-box"><div class="hero-label">${lbl}</div><div class="hero-value">${val}</div>${extra}</div>`;
  const nKinds = Object.keys(types).length;

  document.getElementById(key + 'Hero').innerHTML = (byDist ? `
    <div class="hero-box hi"><div class="hero-label">Best Pace</div>
      <div class="hero-value">${fastest ? pace(fastest.average_speed) : '–'} <span class="hero-unit">${paceU}</span></div>
      ${subline(fastest, fastest ? fmtD(fastest.distance) : '')}</div>
    <div class="hero-box hi"><div class="hero-label">Longest ${W[0]}</div>
      <div class="hero-value">${fmtD(longest.distance || 0)}</div>
      ${subline(longest, fmtT(longest.moving_time || 0))}</div>`
    : `
    <div class="hero-box hi"><div class="hero-label">Longest ${W[0]}</div>
      <div class="hero-value">${fmtT(longest.moving_time || 0)}</div>
      ${subline(longest, T(typeOf(longest)))}</div>
    <div class="hero-box hi"><div class="hero-label">Most Played</div>
      <div class="hero-value">${T(topType[0])}</div>
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(252,76,2,.2);font-size:11px;color:var(--orange);opacity:.8">${topType[1]}× ${nKinds > 1 ? '· ' + Object.entries(types).sort((x, y) => y[1] - x[1]).slice(1).map(([t, n]) => T(t) + ' ' + n + '×').join(' · ') : ''}</div></div>`)
    + box('Total ' + W[1], list.length)
    + (byDist ? box('Total Distance', fmtD(totDist)) : box('Max Heart Rate', (maxHR || '–') + ' <span class="hero-unit">bpm</span>'))
    + box('Total Time', (Math.round(totTime / 360) / 10) + ' <span class="hero-unit">h</span>')
    + box('Avg Heart Rate', (avgHR || '–') + ' <span class="hero-unit">bpm</span>', avgHR ? hrZonePill(avgHR) : '');

  const top5 = [...list].sort((a, b) => size(b) - size(a)).slice(0, 5);
  const top = top5.length ? size(top5[0]) || 1 : 1;
  document.getElementById(key + 'Top5').innerHTML = top5.length ? `
    <div class="ctop-title">Top 5 Longest ${W[1]}</div>
    <div class="ctop-list">
      ${top5.map((a, i) => `
        <a class="ctop-row" href="https://www.strava.com/activities/${a.id}" onclick="openActivityModal('${a.id}');return false;" rel="noopener">
          <span class="ctop-rank">${i + 1}</span>
          <span class="ctop-info"><span class="ctop-name">${a.name}</span><span class="ctop-meta">${fmtDt(a.start_date)} · ${byDist
            ? fmtT(a.moving_time || 0) + (a.average_speed ? ' · ' + pace(a.average_speed) + paceU : '')
            : T(typeOf(a)) + (a.average_heartrate ? ' · ♥ ' + Math.round(a.average_heartrate) : '')}</span>${placeTag(a) ? `<span class="ctop-meta">${placeTag(a)}</span>` : ''}</span>
          <span class="ctop-bar"><span class="ctop-bar-fill" style="width:${(size(a) / top * 100).toFixed(0)}%"></span></span>
          <span class="ctop-val">${byDist ? fmtD(a.distance || 0) : fmtT(a.moving_time || 0)}</span>
        </a>`).join('')}
    </div>` : '';

  // last 20: distance (minutes for Other)
  const last20 = [...list].slice(0, 20).reverse();
  destroyChart(key + 'TrendChart');
  charts[key + 'TrendChart'] = new Chart(document.getElementById(key + 'TrendChart').getContext('2d'), {
    type: 'line',
    data: { labels: last20.map(a => fmtDtShort(a.start_date)),
      datasets: [{ data: last20.map(a => byDist ? +kmVal(a.distance || 0).toFixed(2) : Math.round((a.moving_time || 0) / 60)),
        borderColor: '#FC4C02', backgroundColor: 'rgba(252,76,2,.07)', tension: .35, fill: true, pointRadius: 3, pointBackgroundColor: '#FC4C02' }] },
    options: chartOpts(byDist ? distUnit() : 'min', false)
  });

  // hours per month: the last 12 months, reaching back to the first activity
  // (up to 3 years) so a sport you did a while ago doesn't chart as empty
  const months = [], now = new Date();
  const first = list.reduce((m, a) => { const d = a.start_date_local || a.start_date || ''; return d && d < m ? d : m; }, now.toISOString());
  const back = Math.min(35, Math.max(11, (now.getFullYear() - +first.slice(0, 4)) * 12 + now.getMonth() + 1 - +first.slice(5, 7)));
  for (let i = back; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); }
  const hrs = months.map(m => +(list.filter(a => (a.start_date_local || a.start_date || '').slice(0, 7) === m).reduce((s, a) => s + (a.moving_time || 0), 0) / 3600).toFixed(1));
  destroyChart(key + 'MonthChart');
  charts[key + 'MonthChart'] = new Chart(document.getElementById(key + 'MonthChart').getContext('2d'), {
    type: 'bar',
    data: { labels: months.map(m => new Date(m + '-01T00:00:00').toLocaleDateString(window.LANG === 'id' ? 'id-ID' : 'en-GB', back > 11 ? { month: 'short', year: '2-digit' } : { month: 'short' })),
      datasets: [{ data: hrs, backgroundColor: 'rgba(252,76,2,.7)', borderRadius: 4, hoverBackgroundColor: '#FC4C02' }] },
    options: chartOpts('h', false)
  });
}
function renderWalking()     { _renderSportPage('walk', acts.filter(isWalk)); }
function renderSwimming()    { _renderSportPage('swim', acts.filter(isSwim)); }
function renderOtherSports() { _renderSportPage('other', acts.filter(a => !isRide(a) && !isRun(a) && !isWalk(a) && !isSwim(a))); }

/* ── TRENDS ── */
function renderTrends() {
  const ma = modeActs(); // distance/speed charts follow the sport mode
  // Weekly
  const weeks = {};
  ma.forEach(a=>{
    const d=actLocalDate(a); d.setUTCDate(d.getUTCDate()-d.getUTCDay());   // back to the local week's Sunday
    const k=d.toISOString().slice(0,10);
    weeks[k]=(weeks[k]||0)+kmVal(a.distance||0);
  });
  const wkeys=Object.keys(weeks).sort().slice(-20);
  // small stat strip helper: [{k:label, v:value}] → HTML
  const statStrip=(items)=>items.filter(Boolean).map(s=>`<div class="cs-item"><div class="cs-v"${s.c?` style="color:${s.c}"`:''}>${s.v}</div><div class="cs-k">${s.k}</div></div>`).join('');
  const setStats=(id,items)=>{const e=document.getElementById(id); if(e) e.innerHTML=statStrip(items);};
  {
    const vals=wkeys.map(k=>weeks[k]);
    const total=vals.reduce((a,b)=>a+b,0);
    const avg=vals.length?total/vals.length:0;
    const bestI=vals.indexOf(Math.max(...vals,0));
    const cur=vals[vals.length-1]||0, prev=vals[vals.length-2]||0;
    const wow=prev>0?((cur-prev)/prev*100):null;
    const U=distUnit();
    setStats('weeklyStats',[
      {k:'weekly avg',v:avg.toFixed(0)+' '+U},
      {k:'best week',v:(vals[bestI]||0).toFixed(0)+' '+U},
      {k:'this week',v:cur.toFixed(0)+' '+U},
      wow!=null?{k:'vs last week',v:(wow>=0?'▲ ':'▼ ')+Math.abs(wow).toFixed(0)+'%',c:wow>=0?'#22c55e':'#ef4444'}:null,
    ]);
  }
  destroyChart('weeklyChart');
  charts['weeklyChart']=new Chart(document.getElementById('weeklyChart').getContext('2d'),{
    type:'bar',
    data:{ labels:wkeys.map(k=>fmtDtShort(k)),
      datasets:[{ data:wkeys.map(k=>+weeks[k].toFixed(1)),
        backgroundColor:'rgba(252,76,2,.65)', borderRadius:4, hoverBackgroundColor:'#FC4C02' }]
    },
    options: chartOpts(distUnit(),false)
  });

  // YoY
  const monthly = {};
  ma.forEach(a=>{
    const d=new Date(a.start_date);
    const y=d.getFullYear(), m=d.getMonth();
    if (!monthly[y]) monthly[y]=new Array(12).fill(0);
    monthly[y][m]+=kmVal(a.distance||0);
  });
  const years=Object.keys(monthly).sort();
  const monthLabels=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const palette=['#FC4C02','#ff8c5a','#ffb899','#555','#777','#999'];
  {
    const U=distUnit();
    const cy=years[years.length-1], py=years[years.length-2];
    const curArr=monthly[cy]||[];
    const maxM=curArr.reduce((mi,v,i)=>v>0?i:mi,0); // last month with data this year
    const curSum=curArr.reduce((a,b)=>a+b,0);
    const bestMi=curArr.indexOf(Math.max(...curArr,0));
    let yoy=null, prevSame=null;
    if(py&&monthly[py]){
      const cThru=curArr.slice(0,maxM+1).reduce((a,b)=>a+b,0);
      prevSame=monthly[py].slice(0,maxM+1).reduce((a,b)=>a+b,0);
      if(prevSame>0) yoy=(cThru-prevSame)/prevSame*100;
    }
    setStats('yoyStats',[
      {k:cy+' total',v:Math.round(curSum).toLocaleString()+' '+U},
      {k:'best month',v:monthLabels[bestMi]+' · '+Math.round(curArr[bestMi]||0)+' '+U},
      py?{k:py+' (same months)',v:Math.round(prevSame||0).toLocaleString()+' '+U}:null,
      yoy!=null?{k:'YoY',v:(yoy>=0?'▲ ':'▼ ')+Math.abs(yoy).toFixed(0)+'%',c:yoy>=0?'#22c55e':'#ef4444'}:null,
    ]);
  }
  destroyChart('yoyChart');
  charts['yoyChart']=new Chart(document.getElementById('yoyChart').getContext('2d'),{
    type:'line',
    data:{ labels:monthLabels,
      datasets:years.slice(-4).map((y,i)=>({
        label:y, data:monthly[y].map(v=>+v.toFixed(1)),
        borderColor:palette[i], backgroundColor:'transparent',
        tension:.35, pointRadius:3, borderWidth:2
      }))
    },
    options: chartOpts(distUnit(),true)
  });
}

/* ── ACTIVITIES + BUBBLES ── */
let _actRows = [];     // full mode list — bubbles index into this (for the detail modal)
let _actListSrc = [];  // source for the searchable Recent Activities list
function renderActivities() {
  const src = modeActs();
  _actRows = src;
  _actListSrc = src;
  _renderActList(document.getElementById('actSearch') ? document.getElementById('actSearch').value : '');
  if (typeof renderRegencyMap === 'function') renderRegencyMap();

  // Bubbles — up to 150 activities, sized by _fitBubbles to fill the card (60 when stacked)
  const sample = src.slice(0,150);
  const maxDist = Math.max(...sample.map(a=>a.distance||0));
  const wrap = document.getElementById('bubbleWrap');
  wrap.innerHTML = sample.map((a,i)=>{
    const km  = kmVal(a.distance||0);
    const pct = (a.distance||0)/(maxDist||1);
    const sz  = Math.max(28, Math.min(90, 28 + pct*62));
    // a real button: reachable by keyboard and named for screen readers
    const lbl = `${a.name||''}, ${km.toFixed(1)} ${distUnit()}`.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
    return `<button type="button" class="bubble" data-sz="${sz}" style="width:${sz}px;height:${sz}px" title="${lbl}" aria-label="${lbl}" onclick="openActivityModal(${i})">
      <span${sz>40?'':' hidden'} aria-hidden="true">${km.toFixed(0)}</span>
    </button>`;
  }).join('');
  _fitBubbles();
  if (!wrap._fitObs && window.ResizeObserver) {   // refit on resize, and once the hidden section is shown
    let t; wrap._fitObs = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(_fitBubbles, 120); });
    wrap._fitObs.observe(document.getElementById('actList'));
  }
}

/* Scale the bubbles so they fill the card beside the (taller) activity list
   instead of leaving its bottom half empty. Stacked (phone) layout: normal size. */
function _fitBubbles() {
  const wrap = document.getElementById('bubbleWrap'), list = document.getElementById('actList');
  const bs = wrap ? [...wrap.querySelectorAll('.bubble')] : [];
  if (!bs.length || !wrap.offsetWidth) return;
  const card = wrap.closest('.card'), left = list && list.closest('.card');
  const apply = s => bs.forEach(b => {
    const z = Math.round(+b.dataset.sz * s);
    b.style.width = b.style.height = z + 'px';
    const sp = b.firstElementChild; sp.hidden = z <= 40; sp.style.fontSize = Math.max(9, Math.round(9 * Math.min(s, 1.8))) + 'px';
  });
  const contentH = () => { const f = bs[0].offsetTop, l = bs.reduce((m, b) => Math.max(m, b.offsetTop + b.offsetHeight), 0); return l - f; };
  const stacked = !left || left.offsetTop !== card.offsetTop;
  bs.forEach((b, i) => { b.style.display = stacked && i >= 60 ? 'none' : ''; });
  apply(1);
  if (stacked) { wrap.style.height = wrap.style.overflow = ''; return; } // phone: the first 60 at normal size
  // collapse the bubbles first so the row's height is the activity list's own,
  // then pin the bubble area to what's left of it
  wrap.style.overflow = 'hidden'; wrap.style.height = '0px';
  const room = Math.max(160, left.getBoundingClientRect().bottom - wrap.getBoundingClientRect().top - 24);
  wrap.style.height = room + 'px';
  let lo = 0.45, hi = 2.6;                                          // largest scale that still fits
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; apply(m); if (contentH() <= room) lo = m; else hi = m; }
  apply(lo);
  // still too many at the smallest size: drop the oldest until it fits
  for (let i = bs.length - 1; i > 0 && contentH() > room; i--) bs[i].style.display = 'none';
}

// Bike picker in the activity pop-up (rides with an id) — see actSetBike in ai-coach.js.
function actBikeSelect(a){
  if(!a.id || !isRide(a) || typeof actSetBike!=='function') return '';
  const bikes=((typeof _gearCache!=='undefined'&&_gearCache)||(currentAthlete&&currentAthlete.bikes)||[]).filter(b=>!b.retired||String(b.id)===String(a.gear_id));
  if(!bikes.length) return '';
  const esc=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
  return `<select class="btn actd-bike-select" title="${tr('Change bike')}" aria-label="${tr('Change bike')}" onchange="actSetBike('${a.id}',this)">`
    + (a.gear_id?'':`<option value="" selected>🚲 ${tr('Set bike')}</option>`)
    + bikes.map(b=>`<option value="${esc(b.id)}"${String(b.id)===String(a.gear_id)?' selected':''}>🚲 ${tr('Bike')}: ${esc(b.nickname||b.name)}</option>`).join('')
    + `</select>`;
}

// Pill naming the bike an activity was ridden on (its Strava nickname or name).
function actBikePill(a){
  if(!a.gear_id || !isRide(a)) return '';
  const bikes=(typeof _gearCache!=='undefined'&&_gearCache)||(currentAthlete&&currentAthlete.bikes)||[];
  const b=bikes.find(x=>String(x.id)===String(a.gear_id));
  return b ? `<span class="type-pill bike-pill">🚲 ${b.nickname||b.name}</span>` : '';
}

// Live client-side filter for the Recent Activities list (name or type).
// Rows open by activity id so filtering never desyncs from the modal.
let _actRegency = ''; // regency tag filter for the list ('' = all), see renderRegencyTags
let _actType = '';    // activity-type filter, only offered in the All sports mode
const _actTypeOf = a => a.sport_type || a.type || 'Workout';
// Type chips (Ride 120 · Run 31 · Walk 11 …) above the regency chips — All mode only.
function _renderActTypeTags(){
  const el=document.getElementById('actTypeTags'); if(!el) return;
  const all=typeof sportMode==='function' && sportMode()==='all';
  const counts={}; if(all) _actListSrc.forEach(a=>{ const t=_actTypeOf(a); counts[t]=(counts[t]||0)+1; });
  const types=Object.entries(counts).sort((x,y)=>y[1]-x[1]);
  if(!all || types.length<2){ el.style.display='none'; el.innerHTML=''; _actType=''; return; }
  if(_actType && !counts[_actType]) _actType='';
  el.style.display='';
  el.innerHTML=types.map(([t,n])=>'<button type="button" class="act-reg-tag'+(t===_actType?' on':'')+'" data-type="'+t+'">'+(typeof tr==='function'?tr:(x=>x))(t.replace(/([a-z])([A-Z])/g,'$1 $2'))+' <b>'+n+'</b></button>').join('');
  el.querySelectorAll('.act-reg-tag').forEach(b=>b.onclick=()=>{
    _actType=_actType===b.dataset.type?'':b.dataset.type;
    _renderActList((document.getElementById('actSearch')||{}).value||'');
  });
}
function _renderActList(q){
  const el=document.getElementById('actList');
  if(!el) return;
  _renderActTypeTags();
  q=(q||'').trim().toLowerCase();
  const where = a => { const r=a.route_places; return r ? [r.furthest_landmark,r.furthest_place,r.furthest_kec,r.furthest_kab].filter(Boolean).join(' ').toLowerCase() : ''; };
  const inReg = a => !_actRegency || (typeof _regOf!=='undefined' && _regOf[a.id]===_actRegency);
  const inType = a => !_actType || _actTypeOf(a)===_actType;
  const list = _actListSrc.filter(a=>inReg(a) && inType(a) && (!q || (a.name||'').toLowerCase().includes(q)||(a.type||'').toLowerCase().includes(q)||where(a).includes(q)));
  if(!list.length){ el.innerHTML=`<div class="act-empty">No activities match “${q}”.</div>`; return; }
  el.innerHTML = list.map(a=>`
    <div class="act-row" role="button" tabindex="0" onclick="openActivityModal('${a.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openActivityModal('${a.id}');}">
      <div style="flex:1;min-width:0">
        <div class="act-name">${a.name}</div>
        <div class="act-meta">
          <span class="type-pill ${isRide(a)?'ride':''}">${a.type}</span>${actBikePill(a)}${fmtDt(a.start_date_local||a.start_date)}
        </div>
        ${placeTag(a)?`<div class="act-where">${placeTag(a)}</div>`:''}
        <div class="act-stats">${[
          a.average_speed ? (isRide(a) ? fmtSpeed(a.average_speed) : fmtPace(a.average_speed)) : '',
          a.total_elevation_gain ? '↑ '+fmtElev(a.total_elevation_gain) : '',
          a.average_heartrate ? '♥ '+Math.round(a.average_heartrate)+' bpm' : '',
          a.average_watts ? Math.round(a.average_watts)+' W' : ''
        ].filter(Boolean).map(s=>`<span>${s}</span>`).join('')}</div>
      </div>
      <div class="act-right">
        <div class="act-dist">${fmtD(a.distance)}</div>
        <div class="act-time">${fmtT(a.moving_time)}</div>
      </div>
    </div>
  `).join('');
}

/* ── ACTIVITY DETAIL MODAL ── */
const ACT_STAT_IC={
  route:'<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h8"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  timer:'<circle cx="12" cy="14" r="8"/><path d="M12 10v4M9 2h6"/>',
  gauge:'<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-5"/>',
  rocket:'<polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/>',
  mountain:'<path d="m3 20 6-12 4 7 3-5 5 10z"/>',
  flag:'<path d="M4 21V4a6 6 0 0 1 8 0 6 6 0 0 0 8 0v9a6 6 0 0 1-8 0 6 6 0 0 0-8 0"/>',
  cadence:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  heart:'<path d="M20.8 5.1a5 5 0 0 0-7.1 0L12 6.8l-1.7-1.7a5 5 0 1 0-7.1 7.1L12 21l8.8-8.8a5 5 0 0 0 0-7.1z"/>',
  pulse:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  bolt:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  battery:'<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2M6 11v2M10 11v2"/>',
  flame:'<path d="M12 3c1 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 2 2 2 0 0-2 0-3 0-4z"/>',
  effort:'<path d="M4 20V14M10 20V9M16 20V12M22 20V4"/>',
  temp:'<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>',
  medal:'<path d="M9 3l3 5 3-5"/><circle cx="12" cy="14" r="5"/>',
  trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  kudos:'<path d="M7 11v9H4v-9h3z"/><path d="M7 11l4-7a2 2 0 0 1 2 2v3h5a2 2 0 0 1 2 2.4l-1.2 5A2 2 0 0 1 16.8 20H7"/>',
  chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/>',
};
const ACT_STAT_ICON={
  'Distance':'route','Moving Time':'clock','Elapsed':'timer','Avg Speed':'gauge','Avg Pace':'gauge',
  'Max Speed':'rocket','Max Pace':'rocket','Elevation':'mountain','Highest Pt':'flag','Avg Cadence':'cadence',
  'Avg HR':'heart','Max HR':'pulse','Avg Power':'bolt','Norm Power':'bolt','Max Power':'bolt',
  'Energy':'battery','Calories':'flame','Relative Effort':'effort','Avg Temp':'temp',
  'PRs':'medal','Achievements':'trophy','Kudos':'kudos','Comments':'chat',
};
function _actStat(label, val){
  if(val===null || val===undefined || val==='' || val==='–') return '';
  const p=ACT_STAT_IC[ACT_STAT_ICON[label]];
  const icon=p?`<svg class="actd-stat-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`:'';
  return `<div class="actd-stat"><div class="actd-stat-val">${val}</div><div class="actd-stat-lbl">${icon}${label}</div></div>`;
}

let _actBigMap = null;
// Build a real Leaflet map (tiles + route) in the activity popup
// Turnaround pin (same as the stats image): the route point furthest from the
// start, labelled with the destination village once route_places is known.
function _actTurnaroundPin(m,a,coords){
  if(typeof aiHaversine!=='function') return;
  const home=a.start_latlng&&a.start_latlng.length===2?a.start_latlng:coords[0];
  let far=coords[0],farKm=0;
  coords.forEach(p=>{const d=aiHaversine(home[0],home[1],p[0],p[1]); if(d>farKm){farKm=d;far=p;}});
  if(farKm<2) return; // a loop around the block has no real turnaround
  const pin=L.marker(far,{keyboard:false,icon:L.divIcon({className:'act-turn-pin',iconSize:[28,38],iconAnchor:[14,36],
    html:'<svg viewBox="0 0 28 38"><path d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.5 14 37 14 37s12.5-14.5 12.5-23.7C26.5 6.4 21 1 14 1z" fill="#fff" stroke="#fc4c02" stroke-width="2"/><circle cx="14" cy="13.5" r="4.6" fill="#fc4c02"/></svg>'})}).addTo(m);
  const label=rp=>{ if(rp&&rp.furthest_place) pin.bindTooltip(destName(rp)+' · '+kmOut(rp.furthest_km_from_start),{direction:'top',offset:[0,-34]}); };
  if(a.route_places&&a.route_places.furthest_place) label(a.route_places);
  else if(typeof aiRoutePlaces==='function') aiRoutePlaces(a).then(label).catch(()=>{});
}
function _actBuildMap(a){
  if(_actBigMap){try{_actBigMap.remove();}catch{} _actBigMap=null;}
  const el=document.getElementById('actMapBig');
  if(!el) return;
  let coords=[];
  const enc=a.map&&a.map.summary_polyline;
  if(enc) try{coords=decodePolyline(enc);}catch{}
  if(!window.L||coords.length<2){ el.style.display='none'; return; }
  el.style.display='';
  try{
    const m=L.map(el,{zoomControl:true,scrollWheelZoom:true,attributionControl:false});
    addBasemap(m,{switcher:true});
    if(typeof mapPointMenu==='function') mapPointMenu(m); // right-click → coordinates, Google Maps, Street View
    const line=L.polyline(coords,{color:'#FC4C02',weight:4,opacity:.95}).addTo(m);
    if(typeof routeArrows==='function') setTimeout(()=>{ try{ routeArrows(m,coords); }catch{} },350); // which way it was ridden
    L.circleMarker(coords[0],{radius:6,color:'#22c55e',fillColor:'#22c55e',fillOpacity:1,weight:0}).addTo(m);
    L.circleMarker(coords[coords.length-1],{radius:6,color:'#ef4444',fillColor:'#ef4444',fillOpacity:1,weight:0}).addTo(m);
    _actTurnaroundPin(m,a,coords);
    _actBigMap=m;
    _actFullscreenControl(m);
    if(typeof map3dControl==='function') map3dControl(m,[coords],()=>m._m3dColored&&m._m3dColored());
    if(a.id) _actMapModeControl(m,a,line);
    setTimeout(()=>{try{m.invalidateSize();m.fitBounds(line.getBounds(),{padding:[24,24]});}catch{}},250);
  }catch{}
}

/* Route / Speed / Power switch on the activity map. Speed mode recolours the
   track green (slow) → red (fast) from the full latlng + speed streams; Power
   mode does the same with 10-second power and draws the ride's strongest minute
   in purple. The ends of each scale are the 5th/95th percentile, so stops and a
   single peak don't flatten everything else into one colour. */
let _actMapMode = ['speed','power'].includes(localStorage.getItem('actMapMode')) ? localStorage.getItem('actMapMode') : 'route';
const _actSpeedTracks = {}; // id → {pts:[[lat,lng,v,hr,raw,watts,watts10s]], lo, hi, plo, phi, best} — in memory only, streams are large

async function _actSpeedTrack(id){
  if(_actSpeedTracks[id]) return _actSpeedTracks[id];
  let raw;
  try { raw = await api(`/activities/${id}/streams?keys=latlng,velocity_smooth,heartrate,distance,time,watts&key_by_type=true`); }
  catch { return null; }
  const ll = raw.latlng && raw.latlng.data;
  let v = raw.velocity_smooth && raw.velocity_smooth.data;
  if(!ll || !v || ll.length<2) return null;
  if(typeof fixSpeedSpikes==='function'){
    const isOwner = localStorage.getItem('strava_athlete_id')===OWNER_ATHLETE_ID;
    v = fixSpeedSpikes(v, isOwner?{ceiling:MAX_SPEED_CEILING}:{k:6}).data;
  }
  const hr = raw.heartrate && raw.heartrate.data;
  // unsmoothed speed per sample (Δdistance/Δtime): what Strava's max_speed is
  // measured from — velocity_smooth shaves a few km/h off short peaks
  const d = raw.distance && raw.distance.data, t = raw.time && raw.time.data;
  const rs = i => { if(!d||!t||i<1) return null; const dt=t[i]-t[i-1]; return dt>0&&dt<=5 ? (d[i]-d[i-1])/dt : null; };
  const pts=[];
  const w = raw.watts && raw.watts.data;
  for(let i=0;i<ll.length;i++) if(ll[i] && v[i]!=null) pts.push([ll[i][0],ll[i][1],v[i],hr?hr[i]:null,rs(i),w?w[i]:null,null,t?t[i]:i]);
  if(pts.length<2) return null;
  const mv = pts.map(p=>p[2]).filter(x=>x>1).sort((x,y)=>x-y);
  const q = f => mv.length ? mv[Math.min(mv.length-1, Math.floor(f*mv.length))] : 0;
  let lo=q(.05), hi=q(.95); if(hi-lo<0.5) hi=lo+0.5;
  const trk={pts, lo, hi};
  if(w){
    // 10-second power (trailing average) for the colours, and the strongest minute
    let sum=0;
    pts.forEach((p,i)=>{ sum+=p[5]||0; if(i>=10) sum-=pts[i-10][5]||0; p[6]=sum/Math.min(i+1,10); });
    const pw=pts.map(p=>p[6]).filter(x=>x>0).sort((x,y)=>x-y);
    const pq=f=>pw.length?pw[Math.min(pw.length-1,Math.floor(f*pw.length))]:0;
    trk.plo=pq(.05); trk.phi=pq(.95); if(trk.phi-trk.plo<20) trk.phi=trk.plo+20;
    // strongest minute by time, not sample count (smart recording logs a sample
    // every few seconds) — same reading as the power curve, see pcBestWindow
    const bm=typeof pcBestWindow==='function' && pcBestWindow(pts.map(p=>p[5]), pts.map(p=>p[7]), 60);
    if(bm) trk.best={from:bm.from, to:Math.max(bm.to,bm.from+1), w:Math.round(bm.w)};
  }
  return (_actSpeedTracks[id] = trk);
}

// 0 → green, 1 → red, through yellow
const _speedColor = t => `hsl(${Math.round(120*(1-Math.max(0,Math.min(1,t))))},90%,50%)`;

function _actSpeedLayer(trk, k=2, lo=trk.lo, hi=trk.hi){
  // bucket into 12 colour steps and merge runs, so thousands of points become a
  // handful of polylines instead of one per sample
  const N=12, g=L.layerGroup(), rend=L.canvas();
  const bin = v => Math.round(Math.max(0,Math.min(1,((v||0)-lo)/(hi-lo)))*(N-1));
  let run=[[trk.pts[0][0],trk.pts[0][1]]], cur=bin(trk.pts[0][k]);
  const flush = () => { if(run.length>1) L.polyline(run,{color:_speedColor(cur/(N-1)),weight:5,opacity:1,renderer:rend}).addTo(g); };
  for(let i=1;i<trk.pts.length;i++){
    const p=trk.pts[i], b=bin(p[k]);
    run.push([p[0],p[1]]);
    if(b!==cur){ flush(); run=[[p[0],p[1]]]; cur=b; }
  }
  flush();
  return g;
}

// Expand the activity map to the whole screen (Esc or the button again to leave).
function _actFullscreenControl(m){
  const el=m.getContainer();
  if(!el.requestFullscreen) return;
  const c=L.control({position:'topright'});
  c.onAdd=()=>{
    const b=L.DomUtil.create('button','map-fs leaflet-bar');
    b.type='button'; b.title=(typeof tr==='function'?tr:(x=>x))('Full screen');
    b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
    L.DomEvent.disableClickPropagation(b);
    b.onclick=()=>{ document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen().catch(()=>{}); };
    return b;
  };
  c.addTo(m);
  const onFs=()=>{
    if(!document.body.contains(el)){ document.removeEventListener('fullscreenchange',onFs); return; }
    setTimeout(()=>{ try{ m.invalidateSize(); }catch{} },100);
  };
  document.addEventListener('fullscreenchange',onFs);
}

// The same colouring as GeoJSON for the 3D view (map3d.js); best = purple segment.
function _actColoredGeo(trk, k, lo, hi, best){
  const N=12, feats=[], bin=v=>Math.round(Math.max(0,Math.min(1,((v||0)-lo)/(hi-lo)))*(N-1));
  const ll=p=>[p[1],p[0]];
  let run=[ll(trk.pts[0])], cur=bin(trk.pts[0][k]);
  const flush=()=>{ if(run.length>1) feats.push({type:'Feature',properties:{c:_speedColor(cur/(N-1))},geometry:{type:'LineString',coordinates:run}}); };
  for(let i=1;i<trk.pts.length;i++){
    const p=trk.pts[i], b=bin(p[k]);
    run.push(ll(p));
    if(b!==cur){ flush(); run=[ll(p)]; cur=b; }
  }
  flush();
  if(best){
    const seg=trk.pts.slice(best.from,best.to+1).map(ll);
    feats.push({type:'Feature',properties:{c:'#ffffff',w:8},geometry:{type:'LineString',coordinates:seg}});
    feats.push({type:'Feature',properties:{c:'#a855f7',w:5},geometry:{type:'LineString',coordinates:seg}});
  }
  return {type:'FeatureCollection',features:feats};
}

// Hovering the coloured track shows the speed (or power) at the nearest point.
function _actSpeedHover(m,trk,k=2,lo=trk.lo,hi=trk.hi,fmt=v=>`${kmh(v)}</b> ${speedUnit()}`){
  const tip=L.DomUtil.create('div','speed-hover',m.getContainer());
  const dot=L.circleMarker([0,0],{radius:6,color:'#fff',weight:2,fillOpacity:1,interactive:false});
  let raf=0, ev=null;
  const hide=()=>{ tip.style.display='none'; dot.remove(); };
  const find=()=>{
    raf=0; if(!ev) return;
    const p=ev.containerPoint, b=m.getBounds().pad(.05);
    let best=-1, bd=14*14; // px² — must be this close to the line
    for(let i=0;i<trk.pts.length;i++){
      const q=trk.pts[i];
      if(!b.contains([q[0],q[1]])) continue;
      const c=m.latLngToContainerPoint([q[0],q[1]]), d=(c.x-p.x)**2+(c.y-p.y)**2;
      if(d<bd){ bd=d; best=i; }
    }
    if(best<0){ hide(); return; }
    const q=trk.pts[best], c=m.latLngToContainerPoint([q[0],q[1]]);
    const col=_speedColor(((q[k]||0)-lo)/(hi-lo));
    tip.innerHTML=`<b style="color:${col}">${fmt(q[k]||0)}`;
    tip.style.display='block'; tip.style.left=c.x+'px'; tip.style.top=c.y+'px';
    dot.setLatLng([q[0],q[1]]).setStyle({fillColor:col}).addTo(m);
  };
  const move=e=>{ ev=e; if(!raf) raf=requestAnimationFrame(find); };
  return {
    on(){ m.on('mousemove',move); m.on('mouseout',hide); },
    off(){ m.off('mousemove',move); m.off('mouseout',hide); ev=null; hide(); }
  };
}

function _actMapModeControl(m,a,line){
  const T=(typeof tr==='function')?tr:(x=>x);
  let speedLayer=null, legend=null, hover=null, powerLayer=null, powerHover=null;
  if(_actMapMode==='power' && a.device_watts!==true) _actMapMode='speed';
  // 3D (map3d.js) asks for this when it opens: the track coloured like the 2D mode
  m._m3dColored=()=>{
    const trk=_actSpeedTracks[a.id];
    if(!trk || _actMapMode==='route') return null;
    return _actMapMode==='power' && trk.plo ? _actColoredGeo(trk,6,trk.plo,trk.phi,trk.best) : _actColoredGeo(trk,2,trk.lo,trk.hi);
  };
  const legendCtl=L.control({position:'bottomleft'});
  legendCtl.onAdd=()=>{ legend=L.DomUtil.create('div','speed-legend'); return legend; };

  // Top speed / max HR: jump to that point of the ride and pin it. Row sits
  // bottom-right and works in both modes.
  const pins={};
  const peak=async(key,idx,icon,label)=>{
    const trk=await _actSpeedTrack(a.id); const pts=trk&&trk.pts; if(!pts) return;
    let k=-1; pts.forEach((p,i)=>{ if(p[idx]!=null && (k<0 || p[idx]>pts[k][idx])) k=i; });
    let val=k<0?null:pts[k][idx];
    if(key==='speed'){
      // pin the raw-speed peak (ignoring GPS spikes above Strava's own max) and show
      // the same top speed as the stats card, not the smoothed stream's lower peak
      const top=cleanMax(a), cap=top?top*1.05:MAX_SPEED_CEILING;
      let r=-1; pts.forEach((p,i)=>{ if(p[4]!=null && p[4]<=cap && (r<0 || p[4]>pts[r][4])) r=i; });
      if(r>=0){ k=r; val=top && Math.abs(pts[r][4]-top)<=top*0.15 ? top : pts[r][4]; }
    }
    if(k<0) return;
    let into=0; for(let i=1;i<=k;i++) into+=aiHaversine(pts[i-1][0],pts[i-1][1],pts[i][0],pts[i][1])*1000;
    const at=[pts[k][0],pts[k][1]];
    // power at the top speed: 3-second average round the peak (power meter rides only)
    let extra='';
    if(key==='speed'&&a.device_watts===true){
      const w=pts.slice(Math.max(0,k-1),k+2).map(p=>p[5]).filter(x=>x!=null);
      if(w.length) extra=` · ${Math.round(w.reduce((s,x)=>s+x,0)/w.length)} W`;
    }
    // speed and power at the max-HR point
    if(key==='hr'){
      const v=pts[k][4]!=null?pts[k][4]:pts[k][2];
      if(v!=null) extra+=` · ${kmh(v)} ${speedUnit()}`;
      if(a.device_watts===true){ const w=pts.slice(Math.max(0,k-1),k+2).map(p=>p[5]).filter(x=>x!=null); if(w.length) extra+=` · ${Math.round(w.reduce((s,x)=>s+x,0)/w.length)} W`; }
    }
    // and the speed at the max-power point
    if(key==='power'){ const v=pts[k][4]!=null?pts[k][4]:pts[k][2]; if(v!=null) extra=` · ${kmh(v)} ${speedUnit()}`; }
    if(pins[key]) m.removeLayer(pins[key]);
    pins[key]=L.marker(at,{keyboard:false,zIndexOffset:1000,icon:L.divIcon({className:'speed-peak-pin pin-'+key,iconSize:[30,30],iconAnchor:[15,15],html:icon})})
      .bindTooltip(`<b>${label(val)}</b>${extra} · ${fmtD(into)} ${T('into the ride')}`,{permanent:true,direction:'top',offset:[0,-16],className:'speed-peak-tip tip-'+key})
      .addTo(m);
    m.flyTo(at,Math.max(m.getZoom(),16),{duration:.8});
  };
  const peakCtl=L.control({position:'bottomright'});
  peakCtl.onAdd=()=>{
    const row=L.DomUtil.create('div','map-peaks');
    row.innerHTML=`<button type="button" class="speed-peak-btn" data-k="speed">⚡ ${T('Top speed')}</button>`
      +(a.has_heartrate?`<button type="button" class="speed-peak-btn" data-k="hr">❤ ${T('Max HR')}</button>`:'')
      +(a.device_watts===true?`<button type="button" class="speed-peak-btn" data-k="power">💪 ${T('Max power')}</button>`:'');
    L.DomEvent.disableClickPropagation(row);
    row.querySelectorAll('button').forEach(b=>b.onclick=()=>b.dataset.k==='hr'
      ? peak('hr',3,'❤',v=>Math.round(v)+' bpm')
      : b.dataset.k==='power' ? peak('power',5,'💪',v=>Math.round(v)+' W')
      : peak('speed',2,'⚡',v=>kmh(v)+' '+speedUnit()));
    return row;
  };

  const apply = async () => {
    if(powerLayer){ m.removeLayer(powerLayer); powerHover.off(); }
    if(_actMapMode==='power'){
      if(speedLayer){ m.removeLayer(speedLayer); hover.off(); }
      const trk = await _actSpeedTrack(a.id);
      if(_actBigMap!==m || _actMapMode!=='power') return;
      if(!trk || !trk.plo){ _actMapMode='route'; sync(); return; }
      if(!powerLayer){
        powerLayer=_actSpeedLayer(trk,6,trk.plo,trk.phi);
        if(trk.best){
          const seg=trk.pts.slice(trk.best.from,trk.best.to+1).map(p=>[p[0],p[1]]);
          L.polyline(seg,{color:'#fff',weight:10,opacity:.9}).addTo(powerLayer);
          L.polyline(seg,{color:'#a855f7',weight:6,opacity:1}).addTo(powerLayer)
            .bindTooltip(`<b>${trk.best.w} W</b> · ${T('strongest minute')}`,{sticky:true});
        }
        powerHover=_actSpeedHover(m,trk,6,trk.plo,trk.phi,v=>`${Math.round(v)}</b> W`);
      }
      powerHover.on();
      line.setStyle({opacity:0});
      powerLayer.addTo(m);
      legendCtl.addTo(m);
      legend.innerHTML=`<span>${Math.round(trk.plo)}</span><i></i><span>${Math.round(trk.phi)} W</span>`
        +(trk.best?`<span class="speed-legend-best"><em></em>${T('Strongest minute')} ${trk.best.w} W</span>`:'');
      return;
    }
    if(_actMapMode==='speed'){
      const trk = await _actSpeedTrack(a.id);
      if(_actBigMap!==m || _actMapMode!=='speed') return; // modal or mode changed while loading
      if(!trk){ _actMapMode='route'; sync(); return; }
      if(!speedLayer){ speedLayer=_actSpeedLayer(trk); hover=_actSpeedHover(m,trk); }
      hover.on();
      line.setStyle({opacity:0});
      speedLayer.addTo(m);
      legendCtl.addTo(m);
      legend.innerHTML=`<span>${kmh(trk.lo)}</span><i></i><span>${kmh(trk.hi)} ${speedUnit()}</span>`;
    } else {
      if(speedLayer){ m.removeLayer(speedLayer); hover.off(); }
      legendCtl.remove();
      line.setStyle({opacity:.95});
    }
  };
  let box;
  const sync = () => {
    box.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.m===_actMapMode));
    apply();
  };
  const c=L.control({position:'topleft'});
  c.onAdd=()=>{
    box=L.DomUtil.create('div','heat-mode leaflet-bar');
    box.innerHTML=`<button type="button" data-m="route">${T('Route')}</button><button type="button" data-m="speed">${T('Speed')}</button>`
      +(a.device_watts===true?`<button type="button" data-m="power">${T('Power')}</button>`:'');
    L.DomEvent.disableClickPropagation(box);
    box.querySelectorAll('button').forEach(b=>b.onclick=()=>{
      if(b.dataset.m===_actMapMode) return;
      _actMapMode=b.dataset.m;
      try{ localStorage.setItem('actMapMode',_actMapMode); }catch{}
      sync();
    });
    return box;
  };
  c.addTo(m);
  peakCtl.addTo(m);
  sync();
}

function openActivityModal(ref){
  const a = (typeof ref==='number') ? _actRows[ref] : (acts||[]).find(x=>String(x.id)===String(ref));
  if(!a) return;
  const ride=isRide(a);
  // start_date_local is the activity's local wall-clock time but carries a 'Z',
  // so format it in UTC to show it as-is (otherwise it re-shifts to the viewer's TZ)
  const when=a.start_date_local||a.start_date;
  const dateStr=new Date(when).toLocaleDateString(window.LANG==='id'?'id-ID':'en-GB',{weekday:'short',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  const timeStr=new Date(when).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'UTC'});

  // moving-time avg speed where elapsed includes stops
  const stats=[
    _actStat('Distance', fmtD(a.distance)),
    _actStat('Moving Time', fmtT(a.moving_time)),
    _actStat('Elevation', a.total_elevation_gain?fmtElev(a.total_elevation_gain):''),
    ride ? _actStat('Avg Speed', a.average_speed?fmtSpeed(a.average_speed):'–')
         : (typeof isSwim==='function' && isSwim(a))
           ? _actStat('Avg Pace', a.average_speed?_swimPace(a.average_speed)+' /100m':'–')
           : _actStat('Avg Pace', a.average_speed?_pace(a.average_speed)+' /'+distUnit():'–'),
    ride ? _actStat('Max Speed', cleanMax(a)?fmtSpeed(a.max_speed):'–')
         : (typeof isSwim==='function' && isSwim(a))
           ? _actStat('Max Pace', a.max_speed?_swimPace(a.max_speed)+' /100m':'–')
           : _actStat('Max Pace', a.max_speed?_pace(a.max_speed)+' /'+distUnit():'–'),
    a.elapsed_time && a.elapsed_time!==a.moving_time ? _actStat('Elapsed', fmtT(a.elapsed_time)) : '',
    _actStat('Avg HR', a.average_heartrate?Math.round(a.average_heartrate)+' bpm'+hrZonePill(a.average_heartrate):''),
    _actStat('Max HR', a.max_heartrate?Math.round(a.max_heartrate)+' bpm'+hrZonePill(a.max_heartrate):''),
    _actStat('Relative Effort', a.suffer_score||''),
    _actStat('Avg Power', a.average_watts?Math.round(a.average_watts)+' W':''),
    _actStat('Norm Power', a.weighted_average_watts?Math.round(a.weighted_average_watts)+' W':''),
    _actStat('Max Power', a.max_watts?Math.round(a.max_watts)+' W':''),
    _actStat('Energy', a.kilojoules?Math.round(a.kilojoules).toLocaleString()+' kJ':''),
    _actStat('Calories', a.calories?Math.round(a.calories).toLocaleString():''),
    _actStat('Avg Cadence', a.average_cadence?(ride?Math.round(a.average_cadence)+' rpm':Math.round(a.average_cadence*2)+' spm'):''),
    _actStat('Highest Pt', a.elev_high!=null?fmtElev(a.elev_high):''),
    _actStat('Avg Temp', a.average_temp!=null?Math.round(a.average_temp)+'°C':''),
    _actStat('PRs', a.pr_count||''),
    _actStat('Achievements', a.achievement_count||''),
    _actStat('Kudos', a.kudos_count||''),
    _actStat('Comments', a.comment_count||'')
  ].filter(Boolean).join('');

  // contextual badges
  const wt=a.workout_type;
  const badges=[
    a.commute && 'Commute',
    isVirtual(a) && virtualApp(a),
    a.manual && 'Manual',
    a.private && 'Private',
    (wt===1||wt===11) && 'Race',
    a.total_photo_count>0 && (a.total_photo_count+' photo'+(a.total_photo_count>1?'s':''))
  ].filter(Boolean).map(b=>`<span class="actd-badge">${b}</span>`).join('');

  const loc=[a.location_city,a.location_state,a.location_country].filter(Boolean).join(', ');

  const hasRoute=a.map&&a.map.summary_polyline;
  document.getElementById('actModalTitle').textContent=a.name||'Activity';
  document.getElementById('actModalBody').innerHTML=`
    ${hasRoute?'<div class="actd-map" id="actMapBig"></div>':''}
    <div class="actd-head">
      <span class="type-pill ${ride?'ride':''}">${a.sport_type||a.type}</span>${actBikePill(a)}
      <span class="actd-date">${dateStr} · ${timeStr}</span>
      ${badges}
    </div>
    ${loc?`<div class="actd-loc">📍 ${loc}</div>`:''}
    ${hasRoute?'<div class="actd-loc" id="actRoutePlaces"></div>':''}
    ${!hasRoute && a.id && !isVirtual(a) && typeof renderManualPlace==='function' ? '<div class="actd-loc" id="actManualPlace"></div>' : ''}
    ${typeof plActivityNote==='function' ? plActivityNote(a) : ''}
    <div class="actd-grid">${stats}</div>
    <div class="actd-sleep" id="actSleep"></div>
    ${a.id ? '<div class="actd-streams" id="actStreams"></div>' : ''}
    ${a.average_heartrate ? '<div class="actd-hrz" id="actHrz"></div>' : ''}
    ${a.device_watts === true && a.id ? '<div class="actd-hrz" id="actPwz"></div>' : ''}
    ${a.device_watts === true && a.id ? '<div id="actWbal"></div>' : ''}
    ${a.average_heartrate ? '<div id="actHrd"></div>' : ''}
    ${ride && a.id ? '<div id="actSauce"></div>' : ''}
    ${ride && hasRoute && !a.trainer ? '<div id="actWind"></div>' : ''}
    ${a.id ? `<div class="actd-actions">
      ${actBikeSelect(a)}
      ${(() => {
        // the owner's rides are analysed + captioned by the upload webhook, so the
        // generators are only for a redo — tucked behind one button
        const owner = typeof _isAiOwner==='function' && _isAiOwner();
        const gen = `<button class="btn actd-ai-btn" type="button" onclick="aiAnalyzeActivity('${a.id}')">${typeof AI_ICON!=='undefined'?AI_ICON:''} Analyze performance</button>
      <button class="btn actd-ai-btn" type="button" onclick="aiCaptionActivity('${a.id}')">${typeof AI_ICON!=='undefined'?AI_ICON:''} AI title &amp; description</button>
      <button class="btn actd-stats-btn" type="button" onclick="aiStatsCaption('${a.id}')">Stats title &amp; description</button>
      <button class="btn actd-stats-btn" type="button" onclick="openStatsImage('${a.id}')">Stats image</button>`;
        const rest = `${typeof openSocialPost==='function' ? `<button class="btn actd-ai-btn" type="button" onclick="openSocialPost('${a.id}')">📣 ${tr('Social post')}</button>` : ''}
      ${hasRoute && typeof openVideo3d==='function' ? `<button class="btn actd-stats-btn" type="button" onclick="openVideo3d('${a.id}')">🎬 ${tr('3D video')}</button>` : ''}
      ${hasRoute && !isVirtual(a) && typeof streetGuideActivity==='function' ? `<button class="btn actd-stats-btn" type="button" onclick="streetGuideActivity('${a.id}')">🧍 ${tr('Street View')}</button>` : ''}`;
        return owner
          ? `${rest}
      <button class="btn actd-stats-btn" type="button" onclick="this.nextElementSibling.hidden=false;this.remove()">⋯ ${tr('More options')}</button>
      <span class="actd-more" hidden>${gen}</span>`
          : `${gen}
      ${rest}`;
      })()}
      <a class="btn btn-primary actd-strava" href="https://www.strava.com/activities/${a.id}" target="_blank" rel="noopener">View on Strava ↗</a>
    </div>
    <div id="actBikeStatus" class="ai-cap-status"></div>
    <div id="actAnalysisPanel" class="ai-analysis-panel"></div>
    <div id="actAiPanel" class="ai-cap-panel"></div>` : ''}
  `;
  if (window.applyI18n) window.applyI18n();
  document.getElementById('actModal').classList.add('open');
  if(hasRoute) _actBuildMap(a);
  if(hasRoute && a.id && typeof v3dPreload==='function') v3dPreload(); // so 🎬 3D video starts quicker
  if(hasRoute && typeof aiRoutePlaces==='function') aiRoutePlaces(a).then(rp=>{
    const el=document.getElementById('actRoutePlaces'); if(el&&rp) el.textContent='🧭 '+routePlacesText(rp);
  }).catch(()=>{});
  if(!hasRoute && typeof renderManualPlace==='function') renderManualPlace(a);
  if(a.average_heartrate) renderActivityHrZones(a);
  if(a.device_watts === true && a.id && typeof renderActivityPowerZones==='function') renderActivityPowerZones(a);
  if(a.device_watts === true && a.id && typeof renderActivityWbal==='function') renderActivityWbal(a);
  if(a.id) renderActivityStreams(a);
  if(a.id && typeof renderActivityAnalysis==='function') renderActivityAnalysis(a);
  if(typeof renderActivitySleep==='function') renderActivitySleep(a);
  if(typeof renderActivityDecoupling==='function') renderActivityDecoupling(a);
  if(typeof renderActivitySauce==='function') renderActivitySauce(a);
  if(typeof renderActivityWind==='function') renderActivityWind(a);
}

function closeActivityModal(){
  document.getElementById('actModal').classList.remove('open');
  if(typeof _echDispose==='function') _echDispose();
  if(_actBigMap){try{_actBigMap.remove();}catch{} _actBigMap=null;}
}
document.getElementById('actModal').addEventListener('click', e=>{ if(e.target.id==='actModal') closeActivityModal(); });

/* ── ACTIVITY STREAM CHARTS — min / avg / max over the ride ── */
const STREAM_KEYS = 'distance,velocity_smooth,heartrate,cadence,watts,altitude,temp';
const _streamLsKey = id => 'strava_stream_' + id;

// drop ALL cached streams — called on an explicit data refresh
function clearStreamCache(){
  try { Object.keys(localStorage).filter(k=>k.startsWith('strava_stream_')).forEach(k=>localStorage.removeItem(k)); } catch {}
}

function _streamStats(arr){
  let mn=Infinity,mx=-Infinity,sum=0,n=0;
  for(const v of arr){ if(v==null||isNaN(v)) continue; if(v<mn)mn=v; if(v>mx)mx=v; sum+=v; n++; }
  return n ? {min:mn,max:mx,avg:sum/n} : null;
}
// evenly sample down to ~target points so the cache stays small
function _downsample(arr,target){
  if(!arr) return null;
  if(arr.length<=target) return arr.slice();
  const out=[], step=arr.length/target;
  for(let i=0;i<target;i++) out.push(arr[Math.floor(i*step)]);
  return out;
}
// raw Strava streams → compact {x, series:{key:{data,min,avg,max}}} stored in m/s, bpm, etc.
function _compactStreams(raw){
  const N=200;
  const dist = raw.distance && raw.distance.data;
  const out = { v:3, x: dist ? _downsample(dist,N) : null, series:{} }; // v3: descents no longer clipped
  const map = { speed:'velocity_smooth', hr:'heartrate', cadence:'cadence', watts:'watts', altitude:'altitude', temp:'temp' };
  const isOwner = localStorage.getItem('strava_athlete_id')===OWNER_ATHLETE_ID;
  for(const k in map){
    let s = raw[map[k]] && raw[map[k]].data;
    if(!s) continue;
    // normalize abnormal speed spikes (GPS glitches) before computing stats;
    // the 65 km/h ceiling is owner-only, like cleanMax — others get MAD-only
    if(k==='speed' && typeof fixSpeedSpikes==='function')
      s = fixSpeedSpikes(s, isOwner?{ceiling:MAX_SPEED_CEILING}:{k:6}).data;
    const st = _streamStats(s);
    if(!st) continue;
    out.series[k] = {
      data: _downsample(s,N).map(v=> v==null?null:+(+v).toFixed(1)),
      min:+st.min.toFixed(2), avg:+st.avg.toFixed(2), max:+st.max.toFixed(2)
    };
  }
  return out;
}
// localStorage-first; only hits Strava the first time an activity is opened
async function _getActivityStreams(id){
  const key=_streamLsKey(id);
  try { const c=localStorage.getItem(key); if(c){ const o=JSON.parse(c); if(o&&o.v===3) return o; } } catch {}
  let raw;
  try { raw = await api(`/activities/${id}/streams?keys=${STREAM_KEYS}&key_by_type=true`); }
  catch { return null; }
  const compact=_compactStreams(raw);
  try { localStorage.setItem(key, JSON.stringify(compact)); } catch {} // ignore quota
  return compact;
}

// metric display config keys reused by both views
const _STREAM_CFG = ride => [
  { key:'speed',    label:'Speed',      color:'#fc4c02', conv:v=>kmh(v),      unit:speedUnit(), dp:1 },
  { key:'hr',       label:'Heart Rate', color:'#ef4444', conv:v=>v,           unit:'bpm',       dp:0 },
  { key:'cadence',  label:'Cadence',    color:'#22c55e', conv:v=>ride?v:v*2,  unit:ride?'rpm':'spm', dp:0 },
  { key:'watts',    label:'Power',      color:'#a855f7', conv:v=>v,           unit:'W',         dp:0 },
  { key:'altitude', label:'Elevation',  color:'#3b82f6', conv:v=>elevVal(v),  unit:elevUnit(),  dp:0 },
  { key:'temp',     label:'Temp',       color:'#eab308', conv:v=>v,           unit:'°C',        dp:0 }
];
let _streamMode = localStorage.getItem('streamMode')==='overlay' ? 'overlay' : 'sep';
let _curStreams = null, _curRide = false; // remember last activity so the toggle can redraw

function _destroyStreamCharts(){
  destroyChart('str_overlay');
  _STREAM_CFG(false).forEach(c=>destroyChart('str_'+c.key));
}
function setStreamMode(m){
  _streamMode = m; try{ localStorage.setItem('streamMode',m); }catch{}
  _drawStreams();
}

async function renderActivityStreams(a){
  // Settings → Charts: ECharts track analysis (js/act-echarts.js) unless the classic view is chosen
  if(typeof renderActivityEcharts==='function' && chartEngine()==='echarts') return renderActivityEcharts(a);
  return _renderActivityStreamsChartjs(a);
}
async function _renderActivityStreamsChartjs(a){
  const wrap=document.getElementById('actStreams');
  if(!wrap) return;
  _curRide=isRide(a); _curStreams=null;
  wrap.innerHTML='<div class="actd-stream-note">Loading stream data…</div>';
  const s=await _getActivityStreams(a.id);
  if(document.getElementById('actStreams')!==wrap) return; // modal changed while loading
  if(!s || !Object.keys(s.series).length){ wrap.innerHTML=''; return; }
  _curStreams=s;
  _drawStreams();
}

function _drawStreams(){
  const wrap=document.getElementById('actStreams');
  if(!wrap || !_curStreams) return;
  _destroyStreamCharts();
  const s=_curStreams, ride=_curRide;
  const cfg=_STREAM_CFG(ride).filter(c=>s.series[c.key]);

  // x-axis: distance in km/mi when available, else sample index
  const xs = s.x ? s.x.map(m=>kmVal(m)) : s.series[cfg[0].key].data.map((_,i)=>i);
  const xMax = xs.length?xs[xs.length-1]:0;

  const toggle = `<div class="actd-stream-modes">
      <button type="button" class="${_streamMode==='sep'?'on':''}" onclick="setStreamMode('sep')">Separate</button>
      <button type="button" class="${_streamMode==='overlay'?'on':''}" onclick="setStreamMode('overlay')">Overlay</button></div>`;
  const head = `<div class="actd-stream-title">Metrics over the ${ride?'ride':'activity'}
      <span class="actd-stream-x">${s.x?('distance · '+distUnit()):'time'}</span>${toggle}</div>`;

  if(_streamMode==='overlay') _drawStreamOverlay(wrap,head,s,cfg,xs,xMax);
  else _drawStreamSeparate(wrap,head,s,cfg,xs,xMax);
  if(typeof addChartZoomControls==='function') addChartZoomControls(wrap);
}

// Drag to pan, Ctrl+wheel / pinch / the +− buttons to zoom — same gestures as
// every other chart — but clamped to the ride and allowed to zoom far closer
// than the app default, since the x axis here is km, not days.
function _streamZoom(){
  const z=chartZoomOpts();
  if(z) z.limits={ x:{ min:'original', max:'original', minRange:0.3 } };
  return z;
}

function _drawStreamSeparate(wrap,head,s,cfg,xs,xMax){
  wrap.innerHTML = head + cfg.map(c=>{
      const st=s.series[c.key];
      const fmt=v=>c.conv(v).toFixed(c.dp);
      return `<div class="actd-stream">
        <div class="actd-stream-head"><span class="actd-stream-name" style="color:${c.color}">${c.label}</span>
          <span class="actd-stream-stats">avg <b>${fmt(st.avg)}</b> · min ${fmt(st.min)} · max <b>${fmt(st.max)}</b> ${c.unit}</span></div>
        <div class="actd-stream-canvas"><canvas id="str_${c.key}"></canvas></div>
      </div>`;
    }).join('');

  cfg.forEach(c=>{
    const st=s.series[c.key], id='str_'+c.key;
    charts[id]=new Chart(document.getElementById(id).getContext('2d'),{
      type:'line',
      data:{ datasets:[{
        data: st.data.map((v,i)=> ({x:xs[i], y: v==null?null:c.conv(v)})),
        borderColor:c.color, borderWidth:1.5, pointRadius:0, tension:.25,
        fill:true, backgroundColor:c.color+'22', spanGaps:true
      }]},
      options:{ responsive:true, maintainAspectRatio:false, animation:false,
        plugins:{ legend:{display:false}, zoom:_streamZoom(),
          tooltip:{ backgroundColor:'#1a1a1a', borderColor:'#2a2a2a', borderWidth:1,
            titleColor:'#fff', bodyColor:'#aaa',
            callbacks:{ title:items=> s.x?(items[0].parsed.x.toFixed(1)+' '+distUnit()):'',
                        label:ctx=>' '+(+ctx.parsed.y).toFixed(c.dp)+' '+c.unit } } },
        scales:{
          x:{ type:'linear', min:0, max:xMax||undefined, display:!!s.x,
              grid:{color:'#1a1a1a'}, ticks:{color:'#555',font:{size:9},maxTicksLimit:6,
                callback:v=>v.toFixed(0)} },
          y:{ grid:{color:'#1a1a1a'}, ticks:{color:'#555',font:{size:9},maxTicksLimit:4} }
        }
      }
    });
  });
}

// All metrics on one chart. Each line gets its own hidden, auto-scaled y-axis so
// curves with wildly different ranges (bpm vs °C) all fill the height.
function _drawStreamOverlay(wrap,head,s,cfg,xs,xMax){
  wrap.innerHTML = head + '<div class="actd-stream actd-stream-overlay"><div class="actd-stream-canvas tall"><canvas id="str_overlay"></canvas></div></div>';

  const scales={
    x:{ type:'linear', min:0, max:xMax||undefined, display:!!s.x,
        grid:{color:'#1a1a1a'}, ticks:{color:'#555',font:{size:9},maxTicksLimit:6, callback:v=>v.toFixed(0)} }
  };
  const datasets = cfg.map(c=>{
    const d=s.series[c.key];
    const yId='y_'+c.key;
    const lo=c.conv(d.min), hi=c.conv(d.max), pad=(hi-lo)*0.08||1;
    scales[yId]={ type:'linear', display:false, min:lo-pad, max:hi+pad };
    return {
      label:c.label, yAxisID:yId,
      data:d.data.map((v,i)=> ({x:xs[i], y: v==null?null:c.conv(v)})),
      borderColor:c.color, borderWidth:1.5, pointRadius:0, tension:.25,
      fill:false, spanGaps:true, _unit:c.unit, _dp:c.dp
    };
  });

  charts['str_overlay']=new Chart(document.getElementById('str_overlay').getContext('2d'),{
    type:'line', data:{datasets},
    options:{ responsive:true, maintainAspectRatio:false, animation:false,
      interaction:{ mode:'index', intersect:false },
      plugins:{
        legend:{ display:true, position:'top', labels:{ color:'#aaa', font:{size:11}, boxWidth:12, usePointStyle:true } },
        zoom:_streamZoom(),
        tooltip:{ backgroundColor:'#1a1a1a', borderColor:'#2a2a2a', borderWidth:1,
          titleColor:'#fff', bodyColor:'#aaa',
          callbacks:{ title:items=> s.x&&items.length?(items[0].parsed.x.toFixed(1)+' '+distUnit()):'',
                      label:ctx=>' '+ctx.dataset.label+': '+(+ctx.parsed.y).toFixed(ctx.dataset._dp)+' '+ctx.dataset._unit } } },
      scales
    }
  });
}

/* Calendar day tapped: one activity opens straight away; several get a small
   pop-up listing them (tap one to open it). */
function calDayOpen(k, cell) {
  const list = modeActs().filter(a => (a.start_date_local || a.start_date || '').slice(0, 10) === k);
  document.querySelectorAll('.cal-pop').forEach(p => p.remove());
  if (!list.length) return;
  if (list.length === 1) { openActivityModal(String(list[0].id)); return; }
  const pop = document.createElement('div');
  pop.className = 'cal-pop';
  const date = new Date(k + 'T00:00:00Z').toLocaleDateString(window.LANG === 'id' ? 'id-ID' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  pop.innerHTML = `<div class="cal-pop-head">${date}<button type="button" class="cal-pop-x" aria-label="${tr('Close')}">✕</button></div>`
    + list.map(a => `<button type="button" class="cal-pop-row" data-id="${a.id}">
        <span class="cal-pop-name">${esc(a.name || 'Activity')}</span>
        <span class="cal-pop-meta">${esc(String(a.sport_type || a.type).replace(/([a-z])([A-Z])/g, '$1 $2'))} · ${fmtD(a.distance || 0)} · ${fmtT(a.moving_time || 0)}</span>
      </button>`).join('');
  document.body.appendChild(pop);
  const r = cell.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + window.scrollX + 'px';
  pop.style.top = (r.bottom + 8 + h > window.innerHeight ? r.top - h - 8 : r.bottom + 8) + window.scrollY + 'px';
  const close = () => { pop.remove(); document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', esc2); };
  const out = e => { if (!pop.contains(e.target) && e.target !== cell) close(); };
  const esc2 = e => { if (e.key === 'Escape') close(); };
  setTimeout(() => { document.addEventListener('mousedown', out, true); document.addEventListener('keydown', esc2); }, 0);
  pop.querySelector('.cal-pop-x').onclick = close;
  pop.querySelectorAll('.cal-pop-row').forEach(b => b.onclick = () => { close(); openActivityModal(b.dataset.id); });
}

/* ── CALENDAR — contribution graph (last 12 months) ── */
function renderCalendar() {
  const day={}; // 'YYYY-MM-DD' -> {n, dist}
  modeActs().forEach(a=>{ if(!a.start_date) return; const k=(a.start_date_local||a.start_date).slice(0,10); (day[k]||(day[k]={n:0,dist:0})); day[k].n++; day[k].dist+=a.distance||0; });

  const fmtKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const lvl=n=>n===0?'':n===1?'l1':n===2?'l2':n<=4?'l3':'l4';
  const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const today=new Date(); today.setHours(0,0,0,0);
  const start=new Date(today); start.setDate(start.getDate()-364); start.setDate(start.getDate()-start.getDay()); // back to Sunday

  // build weeks (columns of 7 days)
  const weeks=[]; const cur=new Date(start);
  let activeDays=0, totalActs=0, busiest=0;
  while(cur<=today){
    const week=[];
    for(let i=0;i<7;i++){
      if(cur>today){ week.push(null); }
      else{
        const k=fmtKey(cur), rec=day[k], n=rec?rec.n:0;
        if(n>0){ activeDays++; totalActs+=n; busiest=Math.max(busiest,n); }
        week.push({k,n,dist:rec?rec.dist:0,m:cur.getMonth()});
      }
      cur.setDate(cur.getDate()+1);
    }
    weeks.push(week);
  }

  // longest streak in range
  let streak=0,run=0; const dd=new Date(start);
  while(dd<=today){ const r=day[fmtKey(dd)]; if(r&&r.n>0){run++;streak=Math.max(streak,run);}else run=0; dd.setDate(dd.getDate()+1); }

  let prevM=-1;
  const months=weeks.map(w=>{ const f=w.find(c=>c); if(!f) return '<span class="cal2-m"></span>'; if(f.m!==prevM){prevM=f.m;return `<span class="cal2-m">${MONTHS[f.m]}</span>`;} return '<span class="cal2-m"></span>'; }).join('');
  const grid=weeks.map(w=>`<div class="cal2-week">${w.map(c=>{
    if(!c) return '<span class="cal2-cell empty"></span>';
    const t=`${c.k} · ${c.n} ${c.n===1?'activity':'activities'}${c.dist?' · '+fmtD(c.dist):''}`;
    return `<span class="cal-cell cal2-cell ${lvl(c.n)}" title="${t}"${c.n?` role="button" tabindex="0" onclick="calDayOpen('${c.k}',this)" onkeydown="if(event.key==='Enter'){event.preventDefault();calDayOpen('${c.k}',this);}"`:''}></span>`;
  }).join('')}</div>`).join('');

  document.getElementById('calGrid').innerHTML=`
    <div class="cal2-stats">
      <div><b>${totalActs.toLocaleString()}</b> activities</div>
      <div><b>${activeDays}</b> active days</div>
      <div><b>${streak}</b> day streak</div>
      <div><b>${busiest}</b> busiest day</div>
    </div>
    <div class="cal2-scroll">
      <div class="cal2-months">${months}</div>
      <div class="cal2-grid">${grid}</div>
    </div>
    <div class="cal2-legend">Less
      <span class="cal-cell cal2-cell"></span><span class="cal-cell cal2-cell l1"></span><span class="cal-cell cal2-cell l2"></span><span class="cal-cell cal2-cell l3"></span><span class="cal-cell cal2-cell l4"></span>
      More</div>`;
}
