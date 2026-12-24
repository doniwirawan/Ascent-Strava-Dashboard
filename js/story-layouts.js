function drawLayout(canvas, act, selected, sc, layout) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width; let H = canvas.height;   // H is shortened below for the shifted templates
  ctx.clearRect(0, 0, W, H);
  ctx.letterSpacing = '0px';
  const S = W / 1080; // scale factor — works for both 1080px canvas and 216px thumbnails
  let P = Math.round(W * 0.065);
  // every template follows RestOrTrain's story overlay, measured as fractions of the 9:16 frame:
  // 6.5% side margin, header from 9.6%, chart 73.6–83.7%, stats row value
  // baseline 90.7%, foot line 95.6%; the middle is left open for a photo
  const SAFE_T = Math.round(H * 0.096), CH_T = Math.round(H * 0.736), CH_B = Math.round(H * 0.837), ST_Y = Math.round(H * 0.907), FT_Y = Math.round(H * 0.956);
  const _enc = (act.map && act.map.summary_polyline) || (act.virtual_map && act.virtual_map.summary_polyline);   // Zwift / MyWhoosh: the game route's shape
  const polyline = _enc ? decodePolyline(_enc) : null;
  const skipBg = !!(storyBgImage && canvas.id === 'storyCanvas');

  // Solid page background derived from the active scheme (used when there is no
  // photo). Guarantees the chosen theme is always visible across every layout.
  // baseBg follows the scheme (incl. light schemes); baseBgDark stays dark for
  // photo-style layouts that render light text and need a legible backdrop.
  const isTransp = sc.card === 'transparent';
  const isLightCard = !isTransp && (sc.light || /255,\s*255,\s*255/.test(sc.card));
  const baseBg = (isTransp || sc.card.startsWith('linear-gradient')) ? '#0e0e10' : sc.card;
  const baseBgDark = isLightCard ? '#101012' : baseBg;

  // background
  if (storyBgImage && canvas.id === 'storyCanvas') {
    // draw image with cover behaviour (maintain proportion, crop to fill)
    const iw = storyBgImage.naturalWidth, ih = storyBgImage.naturalHeight;
    const scale = Math.max(W / iw, H / ih);
    const sw = W / scale, sh = H / scale;
    const sx = (iw - sw) / 2, sy = (ih - sh) / 2;
    ctx.drawImage(storyBgImage, sx, sy, sw, sh, 0, 0, W, H);
    // sky/outline are photo-forward — they keep the picture bright and rely on
    // thin type instead of a heavy scrim
    const dim = (layout === 'sky' || layout === 'outline' || layout === 'photo') ? 0.12 : 0.45;
    ctx.fillStyle = `rgba(0,0,0,${dim})`; ctx.fillRect(0, 0, W, H);
  } else if (sc.bg && sc.bg !== 'transparent') {
    if (sc.bg.startsWith('linear-gradient')) {
      const m = sc.bg.match(/linear-gradient\([^,]+,\s*([^,]+),\s*([^)]+)\)/);
      if (m) { const g = ctx.createLinearGradient(0, 0, W * 0.6, H); g.addColorStop(0, m[1].trim()); g.addColorStop(1, m[2].trim()); ctx.fillStyle = g; }
      else { ctx.fillStyle = '#111'; } ctx.fillRect(0, 0, W, H);
    } else { ctx.fillStyle = sc.bg; ctx.fillRect(0, 0, W, H); }
  }

  // helpers
  const F = (sz, wt) => `${wt || 400} ${Math.round(sz * S)}px -apple-system,sans-serif`;
  const fitText = (text, maxW, baseSz, wt) => {
    let sz = Math.round(baseSz * S);
    ctx.font = `${wt || 400} ${sz}px -apple-system,sans-serif`;
    while (sz > Math.round(14 * S) && ctx.measureText(text).width > maxW) { sz--; ctx.font = `${wt || 700} ${sz}px -apple-system,sans-serif`; }
    return sz;
  };
  // returns color with given alpha (0-255), accepts hex (#rgb / #rrggbb / #rrggbbaa) or rgb()/rgba()
  const withAlpha = (c, a) => {
    if (!c || c === 'transparent') return `rgba(255,255,255,${(a / 255).toFixed(3)})`;
    const aFrac = (a / 255).toFixed(3);
    if (c.startsWith('rgba')) return c.replace(/,\s*[\d.]+\)\s*$/, `,${aFrac})`);
    if (c.startsWith('rgb(')) return c.replace('rgb(', 'rgba(').replace(/\)\s*$/, `,${aFrac})`);
    if (c.startsWith('#')) {
      let h = c;
      if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
      if (h.length === 9) h = h.slice(0, 7);
      return h + a.toString(16).padStart(2, '0');
    }
    return c;
  };

  // true when a colour is too pale to read on paper or under white text
  const isPale = c => { const m = String(c).match(/^#([0-9a-f]{6})/i), r = String(c).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    const v = m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : r ? [r[1], r[2], r[3]].map(Number) : null;
    return !!v && (0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]) > 186; };

  // logo, title and date stacked from y in the given colours; returns the y below them
  const headBlock = (y, tc, mc, logoRight) => {
    if (!hideLogo) { ctx.textAlign = logoRight ? 'right' : 'left'; ctx.fillStyle = mc; ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', logoRight ? W - P : P, y + Math.round(22 * S)); ctx.letterSpacing = '0px'; y += Math.round((logoRight ? 50 : 60) * S); }
    if (!hideTitle) { const nm = act.name || 'Activity', fs = fitText(nm, W - P * 2, 60, 800); ctx.fillStyle = tc; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.02em'; ctx.fillText(nm, P, y + fs); ctx.letterSpacing = '0px'; y += fs + Math.round(14 * S); }
    if (!hideDate) { ctx.fillStyle = mc; ctx.font = F(24, 500); ctx.textAlign = 'left'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, y + Math.round(26 * S)); y += Math.round(44 * S); }
    return y;
  };
  // stats as ruled rows from `top` down, label left and value right
  const statList = (stats, top, rowH) => stats.forEach((s, i) => { const { num, unit } = statVal(s, act), ry = top + i * rowH;
    ctx.fillStyle = withAlpha(sc.muted, 0x55); ctx.fillRect(P, ry, W - P * 2, Math.max(1, Math.round(2 * S)));
    ctx.fillStyle = sc.muted; ctx.font = F(22, 600); ctx.textAlign = 'left'; ctx.fillText(s.label, P, ry + rowH * 0.62);
    ctx.fillStyle = sc.text; ctx.font = F(40, 800); ctx.textAlign = 'right'; ctx.fillText(num + (unit ? ' ' + unit : ''), W - P, ry + rowH * 0.66); });
  // the selected ride's power, one value per second (smart recording holds each sample), or null
  const powerSecs = () => { const w = currentStreams && currentStreams.watts && currentStreams.watts.data;
    if (!w || w.length < 10 || typeof pcSeconds !== 'function') return null; return pcSeconds(w, currentStreams.time && currentStreams.time.data); };
  // ticked Intervals / Surges the ride really has, for the power charts
  const reps = [['intervals', 'Intervals', sc.accent], ['surges', 'Surges', sc.text]]
    .filter(([k]) => checkedStats.has(k) && (_repsFor(act) || {})[k])
    .map(([k, label, col]) => ({ k, label, col, txt: _fmtReps(act, k), list: _repsFor(act)[k].list }));
  // shade each of those efforts on a chart between top and bot (xOf maps ride
  // seconds to x) and write "Intervals 200W × 3" on baseline ly
  const marked = new Set();
  const markReps = (xOf, top, bot, ly, right) => { if (!reps.length) return;
    reps.forEach(r => { marked.add(r.k); r.list.forEach(b => { const x = xOf(b.at), w = Math.max(Math.round(4 * S), xOf(b.at + b.s) - x);
      ctx.fillStyle = withAlpha(r.col, 0x38); ctx.fillRect(x, top, w, bot - top);
      ctx.fillStyle = r.col; ctx.fillRect(x, bot, w, Math.max(1, Math.round(6 * S))); }); });
    const parts = reps.flatMap((r, i) => [[(i ? '     ' : '') + r.label + '  ', F(20, 600), sc.muted], [r.txt, F(30, 800), r.col]]);
    const tw = parts.reduce((a, [t, f]) => { ctx.font = f; return a + ctx.measureText(t).width; }, 0);
    let x = right ? W - P - tw : P; ctx.textAlign = 'left';
    parts.forEach(([t, f, c]) => { ctx.font = f; ctx.fillStyle = c; ctx.fillText(t, x, ly); x += ctx.measureText(t).width; }); };
  // the ticked stats that aren't already written on the chart
  const unmarked = () => selected.filter(s => !marked.has(s.key));
  // power charts with no time axis show three stats at most: keep places for the efforts
  if (reps.length && ['zones', 'peaks', 'spread', 'gauge'].includes(layout)) {
    const own = STAT_DEFS.filter(s => reps.some(r => r.k === s.key));
    selected = [...selected.filter(s => !own.includes(s)).slice(0, 3 - own.length), ...own];
  }
  // power templates without power: the route and a note between y0 and y1
  const noPower = (y0, y1, note) => { if (polyline && polyline.length > 1 && !hideRoute && y1 - y0 > 220 * S) drawRoute(ctx, polyline, P, y0 + Math.round(40 * S), W - P * 2, y1 - y0 - Math.round(140 * S), sc.accent, Math.round(6 * S));
    ctx.fillStyle = sc.muted; ctx.font = F(22, 600); ctx.textAlign = 'center'; ctx.fillText(note, W / 2, y1 - Math.round(50 * S)); };

  // REWIND frame (after RestOrTrain's year-review cards): plain card, a small
  // label, one huge two-tone line, a sub line, and an accent band at the foot
  // carrying the logo, name and date. Returns { y, foot } for the chart between.
  const rewindFrame = (label, parts, sub) => {
    if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
    const foot = [hideLogo ? '' : 'Ascent', hideTitle ? '' : (act.name || ''), hideDate || !act.start_date ? '' : fmtDt(act.start_date)].filter(Boolean).join(' · ');
    const bandH = foot ? Math.round(84 * S) : 0, bandT = FT_Y - Math.round(56 * S);
    if (foot) { ctx.fillStyle = sc.accent; ctx.fillRect(0, bandT, W, bandH);
      let ff = Math.round(26 * S); ctx.font = `700 ${ff}px -apple-system,sans-serif`; while (ff > 8 && ctx.measureText(foot).width > W - P * 2) { ff--; ctx.font = `700 ${ff}px -apple-system,sans-serif`; }
      ctx.fillStyle = isPale(sc.accent) ? '#111111' : '#ffffff'; ctx.textAlign = 'center'; ctx.fillText(foot, W / 2, bandT + bandH / 2 + ff * 0.36); }
    let y = SAFE_T;
    ctx.textAlign = 'left'; ctx.fillStyle = sc.text; ctx.font = F(40, 500); ctx.fillText(label, P, y + Math.round(40 * S)); y += Math.round(64 * S);
    let hs = Math.round(150 * S); const lineW = () => parts.reduce((a, [t]) => a + ctx.measureText(t).width, 0);
    ctx.font = `800 ${hs}px -apple-system,sans-serif`; ctx.letterSpacing = '-0.03em';
    while (hs > Math.round(20 * S) && lineW() > W - P * 2) { hs--; ctx.font = `800 ${hs}px -apple-system,sans-serif`; }
    let x = P - Math.round(4 * S); parts.forEach(([t, c]) => { ctx.fillStyle = c; ctx.fillText(t, x, y + hs * 0.9); x += ctx.measureText(t).width; });
    ctx.letterSpacing = '0px'; y += hs + Math.round(10 * S);
    if (sub) { ctx.fillStyle = sc.text; ctx.font = F(36, 500); ctx.fillText(sub, P, y + Math.round(36 * S)); y += Math.round(60 * S); }
    return { y };
  };
  // up to three ticked stats in a row whose values sit on baseline yb
  const rewindStats = (yb, list = selected.slice(0, 3)) => { list = list.slice(0, 3); if (!list.length) return;
    const cw = (W - P * 2) / list.length, yy = yb - Math.round(58 * S);
    list.forEach((s, i) => { const { num, unit } = statVal(s, act), x = P + i * cw;
      ctx.textAlign = 'left'; ctx.fillStyle = sc.text; ctx.font = F(24, 500); ctx.fillText(s.label, x, yy);
      let vf = Math.round(52 * S); ctx.font = `800 ${vf}px -apple-system,sans-serif`; while (vf > Math.round(14 * S) && ctx.measureText(num + (unit ? ' ' + unit : '')).width > cw * 0.92) { vf--; ctx.font = `800 ${vf}px -apple-system,sans-serif`; }
      ctx.fillStyle = sc.text; ctx.fillText(num, x, yy + Math.round(58 * S));
      if (unit) { const nw = ctx.measureText(num).width; ctx.fillStyle = sc.muted; ctx.font = F(24, 600); ctx.fillText(' ' + unit, x + nw, yy + Math.round(58 * S)); } }); };
  // a series as a muted area with the [a, b) index range lifted out in the accent
  const rewindArea = (vals, a, b, x0, top, w, bot, lo, hi) => {
    const n = vals.length, X = i => x0 + i / (n - 1) * w, Y = v => bot - (v - lo) / ((hi - lo) || 1) * (bot - top);
    const path = (i0, i1) => { ctx.beginPath(); ctx.moveTo(X(i0), bot); for (let i = i0; i <= i1; i++) ctx.lineTo(X(i), Y(vals[i])); ctx.lineTo(X(i1), bot); ctx.closePath(); };
    const line = (i0, i1) => { ctx.beginPath(); for (let i = i0; i <= i1; i++) i === i0 ? ctx.moveTo(X(i), Y(vals[i])) : ctx.lineTo(X(i), Y(vals[i])); ctx.stroke(); };
    ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1, Math.round(3 * S));
    path(0, n - 1); ctx.fillStyle = withAlpha(sc.muted, 0x2e); ctx.fill(); ctx.strokeStyle = withAlpha(sc.muted, 0xcc); line(0, n - 1);
    const i0 = Math.max(0, Math.min(n - 1, a)), i1 = Math.max(i0, Math.min(n - 1, b));
    path(i0, i1); ctx.fillStyle = withAlpha(sc.accent, 0x55); ctx.fill(); ctx.strokeStyle = sc.accent; line(i0, i1);
    return { X, Y };
  };
  // the Peaks look for the newer chart templates: header, a small label in
  // the template's own colour, one hero number with its unit, a sub line;
  // returns the y under it
  const heroHead = (label, val, unit, sub, col) => {
    let y = headBlock(SAFE_T, sc.text, sc.muted, true) + Math.round(40 * S);
    ctx.fillStyle = col; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText(label.toUpperCase(), P, y); ctx.letterSpacing = '0px';
    const hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`; ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em';
    ctx.fillText(val, P - Math.round(6 * S), y + hs * 0.95); ctx.letterSpacing = '0px';
    if (unit) { const nw = ctx.measureText(val).width; ctx.fillStyle = sc.muted; ctx.font = F(44, 600); ctx.fillText(unit, P + nw + Math.round(12 * S), y + hs * 0.95); }
    y += hs + Math.round(40 * S);
    if (sub) { ctx.fillStyle = sc.muted; ctx.font = F(24, 500); ctx.fillText(sub, P, y); }
    return y; };
  // a stream as `cols` column averages, then smoothed over ±r columns
  const thinS = (d, cols, r) => { const per = d.length / cols, v = [];
    for (let c = 0; c < cols; c++) { let sm = 0, k = 0; for (let i = Math.floor(c * per); i < Math.floor((c + 1) * per); i++) { sm += d[i] || 0; k++; } v.push(k ? sm / k : 0); }
    return r ? v.map((_, c) => { let sm = 0, k = 0; for (let d2 = -r; d2 <= r; d2++) if (v[c + d2] != null) { sm += v[c + d2]; k++; } return sm / k; }) : v; };
  const streamOf = k => { const d = currentStreams && currentStreams[k] && currentStreams[k].data; return d && d.length > 10 ? d : null; };
  // the chart band's bottom labels, and a note when there is nothing to draw
  const bandEnds = (a, b) => { ctx.fillStyle = sc.muted; ctx.font = F(18, 600); ctx.textAlign = 'left'; ctx.fillText(a, P, CH_B + Math.round(28 * S)); ctx.textAlign = 'right'; ctx.fillText(b, W - P, CH_B + Math.round(28 * S)); ctx.textAlign = 'left'; };
  const bandNote = t => { ctx.fillStyle = sc.muted; ctx.font = F(24, 600); ctx.textAlign = 'center'; ctx.fillText(t, W / 2, CH_B - Math.round(40 * S)); ctx.textAlign = 'left'; };
  const hClock = t => Math.floor(t / 3600) + ':' + String(Math.floor(t % 3600 / 60)).padStart(2, '0');

  // clock-style duration: 32:31 or 1:05:12
  const clockT = t => { t = Math.round(t); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s2 = String(t % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + s2 : m + ':' + s2; };

  // title block: name + date · type
  function title(x, y, maxW, sz) {
    let n = act.name || 'Activity';
    const fs = fitText(n, maxW, sz, 700);
    if (!hideTitle) {
      ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.5px'; ctx.fillText(n, x, y);
    }
    if (!hideDate) {
      ctx.fillStyle = sc.muted; ctx.font = F(26, 400); ctx.letterSpacing = '0';
      const dateY = hideTitle ? y : y + Math.round(40 * S);
      ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), x, dateY);
    }
    return fs;
  }

  // stat grid: 2-col max, icon + label + big value, fully scaled
  function grid(stats, x, y, w, h, cols) {
    if (!stats.length) return;
    const COLS = Math.min(stats.length, cols || 2), ROWS = Math.ceil(stats.length / COLS);
    const cW = w / COLS, cH = h / ROWS;
    stats.forEach((s, i) => {
      const col = i % COLS, row = Math.floor(i / COLS);
      const cx = x + col * cW + cW / 2, cy = y + row * cH;
      const { num, unit } = statVal(s, act);
      const iconS = Math.round(42 * S), lfs = Math.round(17 * S);
      let vfs = Math.round(58 * S);
      ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
      while (vfs > Math.round(20 * S) && ctx.measureText(num + (unit ? ' ' + unit : '')).width > cW * 0.8) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
      drawIcon(ctx, STAT_ICONS[s.key] || 'time', cx, cy + cH * 0.22, iconS, sc.icon);
      ctx.fillStyle = sc.accent; ctx.font = `600 ${lfs}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.letterSpacing = '0.04em';
      ctx.fillText(s.label.toUpperCase(), cx, cy + cH * 0.45);
      ctx.fillStyle = sc.text; ctx.font = `800 ${vfs}px -apple-system,sans-serif`; ctx.letterSpacing = '-1px';
      ctx.fillText(num, cx, cy + cH * 0.78);
      if (unit) { ctx.fillStyle = sc.muted; ctx.font = F(vfs * 0.44 / S, 500); ctx.letterSpacing = '0'; ctx.fillText(unit, cx, cy + cH * 0.92); }
    });
  }

  // stat rows: label left, value right — both on same baseline
  function rows(stats, x, y, w, h) {
    if (!stats.length) return;
    const rH = Math.min(Math.round(210 * S), h / stats.length);
    stats.forEach((s, i) => {
      const { num, unit } = statVal(s, act), ry = y + i * rH;
      const baseY = ry + rH * 0.64;
      let vfs = Math.round(64 * S);
      ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
      while (vfs > Math.round(22 * S) && ctx.measureText(num + (unit ? ' ' + unit : '')).width > w * 0.55) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
      ctx.fillStyle = sc.muted; ctx.font = F(20, 600); ctx.letterSpacing = '0.05em'; ctx.textAlign = 'left';
      ctx.fillText(s.label.toUpperCase(), x, baseY);
      ctx.fillStyle = sc.text; ctx.font = `800 ${vfs}px -apple-system,sans-serif`; ctx.letterSpacing = '-1px'; ctx.textAlign = 'right';
      ctx.fillText(num + (unit ? ' ' + unit : ''), x + w, baseY);
      ctx.letterSpacing = '0px';
    });
  }

  // ── SHARED 6-COL THEME HELPER ──
  function themed6(o) {
    // background
    if (!skipBg && o.bg) { ctx.fillStyle = o.bg; ctx.fillRect(0, 0, W, H); }
    if (!skipBg && o.overlay) o.overlay();
    // title
    const titleH = Math.round((hideDate ? 108 : 152) * S);
    const nm = act.name || 'Activity';
    fitText(nm, W - P * 2, 44, 700);
    ctx.fillStyle = o.headText || sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.5px';
    ctx.fillText(nm, P, Math.round(96 * S));
    if (!hideDate) {
      ctx.fillStyle = o.headMuted || sc.muted; ctx.font = F(22, 400); ctx.letterSpacing = '0';
      ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, Math.round(130 * S));
    }
    // spatial layout: route fills everything except tiles
    const COLS = 6, gap = Math.round(10 * S), ROWS = Math.ceil(selected.length / COLS);
    const minTile = Math.round(130 * S);
    const tilesMinH = ROWS * (minTile + gap) + Math.round(20 * S);
    const routeH = Math.max(H - titleH - tilesMinH - Math.round(10 * S), Math.round(280 * S));
    const tilesY = titleH + routeH + Math.round(8 * S);
    const tilesAvail = H - tilesY - Math.round(18 * S);
    const tH = Math.min(Math.round(240 * S), Math.floor((tilesAvail - gap * (ROWS - 1)) / Math.max(ROWS, 1)));
    const tW = (W - P * 2 - gap * (COLS - 1)) / COLS;
    const r = Math.round((o.tileR !== undefined ? o.tileR : 10) * S);
    // route
    if (polyline && polyline.length > 1) {
      if (o.routeGlow) { ctx.shadowColor = o.routeCol; ctx.shadowBlur = Math.round(o.routeGlow * S); }
      if (o.routeAlpha !== undefined) ctx.globalAlpha = o.routeAlpha;
      drawRoute(ctx, polyline, P, titleH, W - P * 2, routeH, o.routeCol || sc.accent, Math.round(6 * S));
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    }
    // tiles
    selected.forEach((s, i) => {
      const col = i % COLS, row = Math.floor(i / COLS);
      const tx = P + col * (tW + gap), ty = tilesY + row * (tH + gap), cx = tx + tW / 2;
      // bg
      ctx.beginPath(); ctx.roundRect(tx, ty, tW, tH, r);
      ctx.fillStyle = typeof o.tileBg === 'function' ? o.tileBg(i) : (o.tileBg || 'rgba(255,255,255,0.06)');
      ctx.fill();
      // border
      if (o.tileBorder) {
        const bc = typeof o.tileBorder === 'function' ? o.tileBorder(i) : o.tileBorder;
        if (bc) { ctx.beginPath(); ctx.roundRect(tx, ty, tW, tH, r); ctx.strokeStyle = bc; ctx.lineWidth = Math.round(1.5 * S); ctx.stroke(); }
      }
      // left accent bar
      if (o.tileBar) {
        const bc = typeof o.tileBar === 'function' ? o.tileBar(i) : o.tileBar;
        if (bc) { ctx.fillStyle = bc; ctx.fillRect(tx, ty, Math.round(3 * S), tH); }
      }
      const { num, unit } = statVal(s, act), disp = num + (unit ? ' ' + unit : '');
      const iS = Math.round(Math.min(26, tH * 0.155) * S);
      const iCol = typeof o.iconCol === 'function' ? o.iconCol(i) : (o.iconCol || sc.accent);
      const lCol = typeof o.lblCol === 'function' ? o.lblCol(i) : (o.lblCol || sc.muted);
      const vCol = typeof o.valCol === 'function' ? o.valCol(i) : (o.valCol || sc.text);
      drawIcon(ctx, STAT_ICONS[s.key] || 'time', cx, ty + tH * 0.26, iS, iCol);
      let lfs = Math.round(11 * S); ctx.font = `700 ${lfs}px -apple-system,sans-serif`;
      const lbl = s.label.toUpperCase();
      while (lfs > 6 && ctx.measureText(lbl).width > tW * 0.9) { lfs--; ctx.font = `700 ${lfs}px -apple-system,sans-serif`; }
      ctx.fillStyle = lCol; ctx.textAlign = 'center'; ctx.letterSpacing = '0.03em'; ctx.fillText(lbl, cx, ty + tH * 0.53);
      let vfs = Math.round(30 * S); ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
      while (vfs > 10 && ctx.measureText(disp).width > tW * 0.9) { vfs--; ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
      ctx.fillStyle = vCol; ctx.letterSpacing = '-0.5px'; ctx.fillText(disp, cx, ty + tH * 0.87);
      ctx.letterSpacing = '0px';
    });
  }

  // ── CUSTOM — every element free-placed; positions in customPos (normalized) ──
  function drawCustom() {
    const isMain = canvas.id === 'storyCanvas';
    const hits = isMain ? (window._customHits = []) : null;
    const reg = (id, x, y, w, h) => { if (hits) hits.push({ id, x, y, w, h }); };
    ensureCustomPositions(selected);
    // background: keep fully transparent for the transparent scheme; otherwise
    // fill the scheme colour (a photo, when uploaded, is already drawn above)
    if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }

    // mirror an element around (cx,cy) per its fx/fy flip flags, then draw
    const flip = (pos, cx, cy, fn) => {
      const sx = pos.fx ? -1 : 1, sy = pos.fy ? -1 : 1;
      if (sx === 1 && sy === 1) { fn(); return; }
      ctx.save(); ctx.translate(cx, cy); ctx.scale(sx, sy); ctx.translate(-cx, -cy); fn(); ctx.restore();
    };

    // route box
    if (!hideRoute && polyline && polyline.length > 1) {
      const rb = customPos.route;
      const rw = rb.w * W, rh = rb.h * H, rx = rb.x * W - rw / 2, ry = rb.y * H - rh / 2;
      flip(rb, rb.x * W, rb.y * H, () => drawRoute(ctx, polyline, rx, ry, rw, rh, sc.accent, Math.round(6 * S)));
      reg('route', rx, ry, rw, rh);
    }

    // title
    if (!hideTitle) {
      const t = customPos.title, k = t.s || 1, cx = t.x * W, cy = t.y * H, nm = act.name || 'Activity';
      const fs = fitText(nm, W * 0.96, 50 * k, 700);
      ctx.fillStyle = sc.text; ctx.textAlign = 'center'; ctx.letterSpacing = '-0.5px';
      flip(t, cx, cy, () => ctx.fillText(nm, cx, cy));
      const w = Math.min(ctx.measureText(nm).width, W * 0.96);
      reg('title', cx - w / 2, cy - fs, w, fs * 1.35);
      ctx.letterSpacing = '0px';
    }

    // date · type
    if (!hideDate) {
      const d = customPos.date, k = d.s || 1, cx = d.x * W, cy = d.y * H;
      ctx.fillStyle = sc.muted; ctx.font = F(26 * k, 400); ctx.textAlign = 'center'; ctx.letterSpacing = '0px';
      const txt = (act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || '');
      flip(d, cx, cy, () => ctx.fillText(txt, cx, cy));
      const w = ctx.measureText(txt).width;
      reg('date', cx - w / 2, cy - Math.round(28 * S * k), w, Math.round(40 * S * k));
    }

    // each selected stat — label over value, centred at its point
    selected.forEach(s => {
      const pos = customPos.stats[s.key]; if (!pos) return;
      const k = pos.s || 1, cx = pos.x * W, cy = pos.y * H;
      const { num, unit } = statVal(s, act), disp = num + (unit ? ' ' + unit : '');
      ctx.textAlign = 'center';
      let vfs = Math.round(60 * S * k); ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
      while (vfs > Math.round(22 * S) && ctx.measureText(disp).width > W * 0.6) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
      flip(pos, cx, cy, () => {
        ctx.fillStyle = sc.accent; ctx.font = `600 ${Math.round(20 * S * k)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.04em';
        ctx.fillText(s.label.toUpperCase(), cx, cy - Math.round(10 * S * k));
        ctx.fillStyle = sc.text; ctx.font = `800 ${vfs}px -apple-system,sans-serif`; ctx.letterSpacing = '-1px';
        ctx.fillText(disp, cx, cy + Math.round(44 * S * k));
      });
      ctx.letterSpacing = '0px';
      const w = Math.max(ctx.measureText(disp).width, Math.round(130 * S * k));
      reg('stat:' + s.key, cx - w / 2, cy - Math.round(36 * S * k), w, Math.round(100 * S * k));
    });

    // wordmark
    if (!hideLogo) {
      const l = customPos.logo, k = l.s || 1, cx = l.x * W, cy = l.y * H, txt = 'ASCENT';
      ctx.textAlign = 'center'; ctx.fillStyle = withAlpha(sc.text, 170);
      ctx.font = `800 ${Math.round(24 * S * k)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.06em';
      flip(l, cx, cy, () => ctx.fillText(txt, cx, cy));
      const w = ctx.measureText(txt).width;
      reg('logo', cx - w / 2, cy - Math.round(24 * S * k), w, Math.round(34 * S * k));
      ctx.letterSpacing = '0px';
    }

    // drag affordances (main canvas only, never exported): selected = solid, rest = dashed
    if (isMain && customEditMode && hits) {
      ctx.save();
      const pad = Math.round(10 * S);
      hits.forEach(h => {
        const on = customSel.has(h.id);
        ctx.setLineDash(on ? [] : [Math.round(9 * S), Math.round(7 * S)]);
        ctx.strokeStyle = on ? '#FC4C02' : 'rgba(252,76,2,0.45)';
        ctx.lineWidth = Math.round((on ? 3 : 2) * S);
        ctx.strokeRect(h.x - pad, h.y - pad, h.w + pad * 2, h.h + pad * 2);
      });
      // corner resize handles for a single selected element
      window._customHandles = [];
      if (customSel.size === 1) {
        const h = hits.find(hb => customSel.has(hb.id));
        if (h) {
          const hs = Math.round(18 * S), r = Math.round(24 * S);
          const corners = [[h.x - pad, h.y - pad], [h.x + h.w + pad, h.y - pad], [h.x - pad, h.y + h.h + pad], [h.x + h.w + pad, h.y + h.h + pad]];
          ctx.setLineDash([]); ctx.lineWidth = Math.max(2, Math.round(2.5 * S));
          corners.forEach(([hx, hy]) => {
            ctx.fillStyle = '#FC4C02'; ctx.strokeStyle = '#fff';
            ctx.beginPath(); ctx.roundRect(hx - hs / 2, hy - hs / 2, hs, hs, Math.round(5 * S)); ctx.fill(); ctx.stroke();
            window._customHandles.push({ id: h.id, x: hx, y: hy, r });
          });
        }
      } else if (customSel.size > 1) {
        // group: bounding box of all selected elements + corner resize handles
        const sel = hits.filter(hb => customSel.has(hb.id));
        if (sel.length) {
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          sel.forEach(h => { minX = Math.min(minX, h.x); minY = Math.min(minY, h.y); maxX = Math.max(maxX, h.x + h.w); maxY = Math.max(maxY, h.y + h.h); });
          minX -= pad; minY -= pad; maxX += pad; maxY += pad;
          ctx.setLineDash([Math.round(6 * S), Math.round(5 * S)]);
          ctx.strokeStyle = '#FC4C02'; ctx.lineWidth = Math.round(2.5 * S);
          ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
          const hs = Math.round(18 * S), r = Math.round(24 * S);
          const corners = [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]];
          ctx.setLineDash([]); ctx.lineWidth = Math.max(2, Math.round(2.5 * S));
          corners.forEach(([hx, hy]) => {
            ctx.fillStyle = '#FC4C02'; ctx.strokeStyle = '#fff';
            ctx.beginPath(); ctx.roundRect(hx - hs / 2, hy - hs / 2, hs, hs, Math.round(5 * S)); ctx.fill(); ctx.stroke();
            window._customHandles.push({ group: true, x: hx, y: hy, r });
          });
        }
      }
      // marquee rectangle
      const m = window._customMarquee;
      if (m) {
        ctx.setLineDash([Math.round(8 * S), Math.round(6 * S)]);
        ctx.strokeStyle = '#FC4C02'; ctx.lineWidth = Math.round(2 * S);
        ctx.fillStyle = 'rgba(252,76,2,0.10)';
        const mx = Math.min(m.x, m.x + m.w), my = Math.min(m.y, m.y + m.h), mw = Math.abs(m.w), mh = Math.abs(m.h);
        ctx.fillRect(mx, my, mw, mh); ctx.strokeRect(mx, my, mw, mh);
      }
      // alignment + equal-spacing guides (Figma-style)
      const guides = window._customGuides;
      if (guides) {
        ctx.setLineDash([]); ctx.strokeStyle = '#ff2d9b'; ctx.lineWidth = Math.max(1, Math.round(2 * S));
        const t = Math.round(8 * S);
        guides.forEach(g => {
          ctx.beginPath();
          if (g.v != null) { ctx.moveTo(g.v, 0); ctx.lineTo(g.v, H); ctx.stroke(); }
          else if (g.h != null) { ctx.moveTo(0, g.h); ctx.lineTo(W, g.h); ctx.stroke(); }
          else if (g.seg) {
            const [x1, y1, x2, y2] = g.seg;
            ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            ctx.beginPath();
            if (Math.abs(y1 - y2) < 1) { ctx.moveTo(x1, y1 - t); ctx.lineTo(x1, y1 + t); ctx.moveTo(x2, y2 - t); ctx.lineTo(x2, y2 + t); }
            else { ctx.moveTo(x1 - t, y1); ctx.lineTo(x1 + t, y1); ctx.moveTo(x2 - t, y2); ctx.lineTo(x2 + t, y2); }
            ctx.stroke();
          }
        });
      }
      ctx.restore();
    }
  }

  // The chart templates (and Custom, which is dragged by hand) are laid out on
  // the grid above directly. Every other template is drawn as before but moved
  // down so its top margin P lands on SAFE_T (9.6%), with H shortened by the
  // same amount so its bottom margin still ends at ~96%; fills that start at
  // the top edge are stretched back up over the strip the move uncovers.
  const GRID = ['gauge', 'chrono', 'record', 'pixel', 'graphs', 'heart', 'cadence', 'speed', 'slope', 'drift', 'peaks', 'spread', 'efforts', 'besteffort', 'topclimb', 'zones', 'tank', 'power', 'climb', 'nightrun', 'splits'];
  const DY = layout === 'custom' || GRID.includes(layout) ? 0 : SAFE_T - P;
  // Hide Top: a chart template keeps only its bottom part (chart, stats, foot)
  // and leaves the rest of the card to the photo
  const TOP_CUT = hideTop && GRID.includes(layout) && layout !== 'graphs' ? Math.round(H * ({ gauge: 0.5, chrono: 0.47, record: 0.55, pixel: 0.56 }[layout] || 0)) || CH_T - Math.round(70 * S) : 0;   // taller graphics reach higher
  if (TOP_CUT) { if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
    ctx.save(); ctx.beginPath(); ctx.rect(0, TOP_CUT, W, H - TOP_CUT); ctx.clip(); }
  if (DY) { ctx.save(); ctx.translate(0, DY); H -= DY;
    const fill = CanvasRenderingContext2D.prototype.fillRect;
    ctx.fillRect = function (x, y, w, h) { if (y <= 0 && y + h > 0) { h += y + DY; y = -DY; } return fill.call(this, x, y, w, h); }; }

  switch (layout) {

    case 'custom': { drawCustom(); break; }

    /* 0. STRAVA — official-style share card: white card, map, 3-col stat row */
    case 'strava': {
      // transparent scheme → translucent glass card so a photo / transparency
      // shows through; white scheme → white card; else the scheme's solid card
      const useLightCard = !isTransp && /rgba?\(255,\s*255,\s*255/.test(sc.card);
      const cardBg = isTransp ? 'rgba(18,18,20,0.42)' : (useLightCard ? '#ffffff' : sc.card);
      const tCol = useLightCard ? '#0f0f0f' : (isTransp ? '#ffffff' : sc.text);
      const mCol = useLightCard ? '#888888' : (isTransp ? 'rgba(255,255,255,0.62)' : sc.muted);
      const dCol = useLightCard ? '#e8e8e8' : (isTransp ? 'rgba(255,255,255,0.18)' : sc.div);
      const aCol = sc.accent;
      const mapTint = useLightCard ? '#f3f3f3' : 'rgba(255,255,255,0.06)';

      // backdrop frame for opaque schemes; transparent scheme stays see-through
      if (!skipBg && !isTransp) {
        ctx.fillStyle = '#070708';
        ctx.fillRect(0, 0, W, H);
      }

      // card with shadow
      const cardR = Math.round(28 * S);
      const cardX = Math.round(36 * S), cardY = Math.round(72 * S);
      const cardW = W - cardX * 2, cardH = H - cardY * 2;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = Math.round(40 * S);
      ctx.shadowOffsetY = Math.round(8 * S);
      let cardFill = cardBg;
      if (typeof cardBg === 'string' && cardBg.startsWith('linear-gradient')) {
        const m = cardBg.match(/linear-gradient\([^,]+,\s*([^,]+),\s*([^)]+)\)/);
        if (m) {
          const g = ctx.createLinearGradient(cardX, cardY, cardX + cardW * 0.6, cardY + cardH);
          g.addColorStop(0, m[1].trim()); g.addColorStop(1, m[2].trim());
          cardFill = g;
        } else cardFill = '#1a1a1a';
      }
      ctx.fillStyle = cardFill;
      ctx.beginPath(); ctx.roundRect(cardX, cardY, cardW, cardH, cardR); ctx.fill();
      ctx.restore();

      const innerX = cardX + Math.round(48 * S);
      const innerW = cardW - Math.round(96 * S);
      let yc = cardY + Math.round(56 * S);

      // top meta line: TYPE · DATE
      if (!hideDate) {
        ctx.fillStyle = aCol;
        ctx.font = `700 ${Math.round(18 * S)}px -apple-system,sans-serif`;
        ctx.textAlign = 'left'; ctx.letterSpacing = '0.10em';
        ctx.fillText((act.type || 'ACTIVITY').toUpperCase() + '   ·   ' + (act.start_date ? fmtDt(act.start_date).toUpperCase() : ''), innerX, yc);
        yc += Math.round(34 * S);
      }

      // activity name
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        let nfs = Math.round(58 * S);
        ctx.font = `800 ${nfs}px -apple-system,sans-serif`;
        while (nfs > Math.round(22 * S) && ctx.measureText(nm).width > innerW) {
          nfs -= Math.max(1, Math.round(2 * S));
          ctx.font = `800 ${nfs}px -apple-system,sans-serif`;
        }
        ctx.fillStyle = tCol; ctx.textAlign = 'left'; ctx.letterSpacing = '-1px';
        ctx.fillText(nm, innerX, yc + nfs);
        yc += nfs + Math.round(10 * S);
      }

      // location subline
      const locParts = [act.location_city, act.location_state, act.location_country].filter(Boolean);
      if (locParts.length && !hideDate) {
        const locStr = locParts.join(', ');
        ctx.fillStyle = mCol;
        ctx.font = `400 ${Math.round(22 * S)}px -apple-system,sans-serif`;
        ctx.letterSpacing = '0';
        ctx.fillText(locStr, innerX, yc + Math.round(22 * S));
        yc += Math.round(38 * S);
      }
      yc += Math.round(20 * S);

      // map area
      const statsBlockH = Math.round(180 * S);
      const logoBlockH = Math.round(60 * S);
      const mapAvailH = (cardY + cardH) - yc - statsBlockH - logoBlockH - Math.round(40 * S);
      const mapH = Math.max(Math.round(220 * S), mapAvailH);
      ctx.fillStyle = mapTint;
      ctx.beginPath(); ctx.roundRect(innerX, yc, innerW, mapH, Math.round(16 * S)); ctx.fill();
      if (polyline && polyline.length > 1 && !hideRoute) {
        drawRoute(ctx, polyline,
          innerX + Math.round(28 * S), yc + Math.round(28 * S),
          innerW - Math.round(56 * S), mapH - Math.round(56 * S),
          aCol, Math.round(7 * S));
      } else if (hideRoute) {
        // empty
      } else {
        ctx.fillStyle = mCol;
        ctx.font = `500 ${Math.round(22 * S)}px -apple-system,sans-serif`;
        ctx.textAlign = 'center'; ctx.letterSpacing = '0';
        ctx.fillText('No route data', innerX + innerW / 2, yc + mapH / 2);
      }
      yc += mapH + Math.round(34 * S);

      // 3-cell stat row (use first 3 selected, with sensible default)
      let cellStats = selected.slice(0, 3);
      if (cellStats.length < 3) {
        const fallback = STAT_DEFS.filter(s => ['distance', 'moving_time', 'total_elevation_gain'].includes(s.key));
        for (const f of fallback) {
          if (cellStats.length >= 3) break;
          if (!cellStats.find(c => c.key === f.key)) cellStats.push(f);
        }
      }
      const cellW = innerW / cellStats.length;
      cellStats.forEach((s, i) => {
        const cxc = innerX + i * cellW + cellW / 2;
        if (i > 0) {
          ctx.fillStyle = dCol;
          ctx.fillRect(innerX + i * cellW, yc + Math.round(14 * S), Math.max(1, Math.round(1 * S)), Math.round(108 * S));
        }
        const { num, unit } = statVal(s, act);
        const disp = num + (unit ? ' ' + unit : '');
        ctx.fillStyle = mCol;
        ctx.font = `600 ${Math.round(17 * S)}px -apple-system,sans-serif`;
        ctx.textAlign = 'center'; ctx.letterSpacing = '0.06em';
        ctx.fillText(s.label.toUpperCase(), cxc, yc + Math.round(34 * S));
        let vfs = Math.round(54 * S);
        ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
        while (vfs > Math.round(20 * S) && ctx.measureText(disp).width > cellW * 0.86) {
          vfs -= Math.max(1, Math.round(2 * S));
          ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
        }
        ctx.fillStyle = tCol; ctx.letterSpacing = '-1px';
        ctx.fillText(disp, cxc, yc + Math.round(102 * S));
      });

      // strava wordmark bottom-right
      if (!hideLogo) {
        ctx.fillStyle = aCol;
        ctx.font = `900 ${Math.round(24 * S)}px -apple-system,sans-serif`;
        ctx.textAlign = 'right'; ctx.letterSpacing = '0.04em';
        ctx.fillText('STRAVA', cardX + cardW - Math.round(48 * S), cardY + cardH - Math.round(40 * S));
        ctx.letterSpacing = '0';
      }
      break;
    }

    /* 1. STRIP — centered card, 2-col stat grid */
    case 'strip': {
      const COLS = Math.min(selected.length, 2), ROWS = Math.ceil(selected.length / COLS);
      const cW = W - P * 2, rH = Math.round(240 * S);
      const hH = Math.round(180 * S), cardH = hH + ROWS * rH;
      const cY = Math.round((H - cardH) / 2);
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(P, cY, cW, cardH); }
      title(P + Math.round(52 * S), cY + Math.round(82 * S), cW - Math.round(104 * S), 52);
      grid(selected, P, cY + hH, cW, ROWS * rH, COLS);
      break;
    }

    /* 2. GRID — full card, 2-col */
    case 'grid': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(0, 0, W, H); }
      title(P, Math.round(100 * S), W - P * 2, 62);
      grid(selected, 0, Math.round(195 * S), W, H - Math.round(210 * S), 2);
      break;
    }

    /* 3. HERO — giant first stat, 2-col rest */
    case 'hero': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(P, P, W - P * 2, H - P * 2); }
      title(P + Math.round(52 * S), P + Math.round(78 * S), W - P * 2 - Math.round(104 * S), 50);
      if (selected.length > 0) {
        const s = selected[0]; const { num, unit } = statVal(s, act);
        ctx.fillStyle = sc.accent; ctx.font = F(32, 700); ctx.textAlign = 'center'; ctx.letterSpacing = '0.12em';
        ctx.fillText(s.label.toUpperCase(), W / 2, P + Math.round(240 * S));
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', W / 2, P + Math.round(315 * S), Math.round(72 * S), sc.accent);
        const hfs = fitText(num, W - P * 4, 172, 900);
        ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em'; ctx.textAlign = 'center';
        ctx.fillText(num, W / 2, P + Math.round(540 * S));
        if (unit) { ctx.fillStyle = sc.muted; ctx.font = F(44, 400); ctx.letterSpacing = '0'; ctx.fillText(unit, W / 2, P + Math.round(598 * S)); }
        if (selected.length > 1) {
          grid(selected.slice(1), P, P + Math.round(650 * S), W - P * 2, H - P * 2 - Math.round(660 * S), 2);
        }
      }
      break;
    }

    /* 4. MAP — route top, stats bottom */
    case 'map': {
      const mapH = Math.round(H * 0.46);
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(0, 0, W, H); }
      const routeBg = sc.card !== 'transparent' ? sc.card : 'rgba(255,255,255,0.06)';
      if (!skipBg) { ctx.fillStyle = routeBg; ctx.fillRect(0, 0, W, mapH); }
      if (polyline && polyline.length > 1) {
        drawRoute(ctx, polyline, P, Math.round(P * 0.7), W - P * 2, mapH - P * 1.3, sc.accent, Math.round(6 * S));
      } else {
        ctx.fillStyle = sc.muted; ctx.font = F(34, 400); ctx.textAlign = 'center'; ctx.fillText('No route data', W / 2, mapH / 2);
      }
      const bY = mapH + Math.round(16 * S);
      title(P, bY + Math.round(72 * S), W - P * 2, 50);
      grid(selected, 0, bY + Math.round(165 * S), W, H - bY - Math.round(170 * S), 2);
      break;
    }

    /* COLLAGE — scatter many mini activity stickers (route outline + stats) around
       the edges over a background photo, leaving the centre clear for the subject.
       Pulls from the whole `acts` history, not just the selected activity. */
    case 'collage': {
      if (!skipBg) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      // deterministic hash → [0,1) so sticker positions stay put across redraws
      const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
      // fit a route polyline into a box (aspect-correct, no fill) — ignores hideRoute
      const outline = (pts, ox, oy, ow, oh, col, lw) => {
        let minLa = 90, maxLa = -90, minLn = 180, maxLn = -180;
        for (const [la, ln] of pts) { if (la < minLa) minLa = la; if (la > maxLa) maxLa = la; if (ln < minLn) minLn = ln; if (ln > maxLn) maxLn = ln; }
        const kx = Math.cos((minLa + maxLa) / 2 * Math.PI / 180) || 1;
        const spanLn = (maxLn - minLn) * kx || 1e-4, spanLa = (maxLa - minLa) || 1e-4;
        const sc2 = Math.min(ow / spanLn, oh / spanLa), dw = spanLn * sc2, dh = spanLa * sc2;
        const bx = ox + (ow - dw) / 2, by = oy + (oh - dh) / 2;
        ctx.beginPath();
        pts.forEach((p, i) => { const X = bx + (p[1] - minLn) * kx * sc2, Y = by + (maxLa - p[0]) * sc2; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
      };

      // efforts above the adjustable distance floor, with a GPS track
      const MIN_DIST = (collageMinKm || 0) * 1000; // metres
      const withGps = (typeof acts !== 'undefined' && acts ? acts : []).filter(a => a && a.map && a.map.summary_polyline && (a.distance || 0) >= MIN_DIST);
      // most impressive first; rides lead (cyclist), other GPS activities fill the
      // tail so a high sticker count still has enough to show
      const byDist = arr => arr.slice().sort((x, y) => (y.distance || 0) - (x.distance || 0));
      const pool = byDist(withGps.filter(a => isRide(a))).concat(byDist(withGps.filter(a => !isRide(a))));

      // keep-clear box (drag on the preview) — stickers avoid this area so a
      // photo subject stays visible; centre-based normalized {x,y,w,h}
      const clr = collageClear || { x: 0.5, y: 0.5, w: 0.32, h: 0.46 };
      const clrPx = { x: (clr.x - clr.w / 2) * W, y: (clr.y - clr.h / 2) * H, w: clr.w * W, h: clr.h * H };
      if (canvas.id === 'storyCanvas') window._collageClearBox = clrPx;

      // scatter grid sized to the requested count — more stickers → finer grid
      // (and smaller stickers). Build enough cells to survive the clear-box cutout.
      const target = Math.max(1, Math.min(collageCount || 30, pool.length));
      const cellsNeeded = Math.ceil(target * 1.4);
      const cols = Math.max(3, Math.round(Math.sqrt(cellsNeeded * W / H)));
      const rows = Math.max(3, Math.ceil(cellsNeeded / cols));
      const mX = W * 0.07, mY = H * 0.045, cells = [];
      const gx = c => mX + (c + 0.5) / cols * (W - 2 * mX);
      const gy = r => mY + (r + 0.5) / rows * (H - 2 * mY);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const px = gx(c), py = gy(r);
        if (px >= clrPx.x && px <= clrPx.x + clrPx.w && py >= clrPx.y && py <= clrPx.y + clrPx.h) continue;
        cells.push({ c, r });
      }
      const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
      // cap to the requested count, spread evenly across the remaining cells
      const want = Math.min(target, cells.length);
      const picks = [];
      for (let k = 0; k < want; k++) picks.push(cells[Math.floor(k * cells.length / want)]);
      // sticker size follows the cell size so a dense grid packs tighter
      const cellMin = Math.min((W - 2 * mX) / cols, (H - 2 * mY) / rows);
      const baseBox = cellMin * 1.25;
      const q = clamp(baseBox / (150 * S), 0.42, 1.1); // font/detail scale vs. the original size
      const jit = q * 0.28; // less jitter when dense, so stickers overlap less
      // fewer stat lines on tiny stickers so they stay legible
      const statsMax = q < 0.6 ? 1 : (q < 0.85 ? 2 : 3);

      for (let i = 0; i < want; i++) {
        const a = pool[i], cell = picks[i];
        let pts; try { pts = decodePolyline(a.map.summary_polyline); } catch { continue; }
        if (!pts || pts.length < 2) continue;
        const box = Math.round(baseBox * (0.85 + rnd(i + 5) * 0.3));
        const cx = clamp(gx(cell.c) + (rnd(i + 1) - 0.5) * (W / cols) * jit, box * 0.5, W - box * 0.5);
        const cy = clamp(gy(cell.r) + (rnd(i + 20) - 0.5) * (H / rows) * jit, box * 0.5, H - box * 0.5);
        const rot = (rnd(i + 7) - 0.5) * 0.42; // ±12°
        const col = rnd(i + 3) < 0.6 ? sc.accent : '#ffffff';
        const kind = rnd(i + 11); // <.35 route-only sticker · else route + stats

        // which stats each sticker shows follows the stat toggles (capped by size);
        // evaluated per-activity so every sticker reflects its own ride
        const chosen = STAT_DEFS.filter(s => checkedStats.has(s.key) && statApplies(s, a)).slice(0, statsMax);
        const stats = chosen.length ? chosen : [STAT_DEFS[0]];

        ctx.save();
        ctx.translate(cx, cy); ctx.rotate(rot);
        ctx.textAlign = 'center';
        let y = -box * 0.15;
        if (kind >= 0.35) { // has a route outline
          outline(pts, -box / 2, -box * 0.62, box, box * 0.55, col, Math.max(1, Math.round(3.2 * S * q)));
          y = box * 0.02;
        }
        if (kind < 0.35) { // route-only sticker — nothing else to draw
          ctx.restore(); continue;
        }
        // stacked stat rows: tiny label + bold value (reference-card style)
        const rowH = Math.round(46 * S * q);
        ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = Math.round(6 * S * q);
        stats.forEach((s, j) => {
          const { num, unit } = statVal(s, a), disp = num + (unit ? ' ' + unit : '');
          const ry = y + j * rowH;
          ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = `600 ${Math.round(12 * S * q)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.08em';
          ctx.fillText(s.label.toUpperCase(), 0, ry);
          let vfs = Math.round(26 * S * q); ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
          while (vfs > Math.round(9 * S) && ctx.measureText(disp).width > box * 1.1) { vfs--; ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
          ctx.fillStyle = '#ffffff'; ctx.letterSpacing = '-0.3px';
          ctx.fillText(disp, 0, ry + Math.round(26 * S * q));
        });
        ctx.shadowBlur = 0;
        // little accent tag — only when there's room (respects the Logo toggle)
        if (!hideLogo && q >= 0.85) {
          ctx.fillStyle = sc.accent; ctx.font = `700 ${Math.round(13 * S * q)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em';
          ctx.fillText('ASCENT', 0, y + stats.length * rowH + Math.round(4 * S));
        }
        ctx.restore();
      }

      if (want === 0) { ctx.fillStyle = sc.muted; ctx.font = F(34, 400); ctx.textAlign = 'center'; ctx.fillText('No route data', W / 2, H / 2); }

      // keep-clear box affordance — main canvas while editing only, never exported
      if (canvas.id === 'storyCanvas' && customEditMode) {
        ctx.save();
        ctx.setLineDash([Math.round(11 * S), Math.round(9 * S)]);
        ctx.strokeStyle = 'rgba(252,76,2,0.85)'; ctx.lineWidth = Math.round(2.5 * S);
        ctx.strokeRect(clrPx.x, clrPx.y, clrPx.w, clrPx.h);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(252,76,2,0.95)'; ctx.font = `700 ${Math.round(19 * S)}px -apple-system,sans-serif`;
        ctx.textAlign = 'center'; ctx.fillText('KEEP CLEAR, drag / resize', clrPx.x + clrPx.w / 2, clrPx.y - Math.round(12 * S));
        const hs = Math.round(20 * S);
        ctx.fillStyle = '#FC4C02'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.round(2.5 * S);
        ctx.beginPath(); ctx.roundRect(clrPx.x + clrPx.w - hs / 2, clrPx.y + clrPx.h - hs / 2, hs, hs, Math.round(5 * S)); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      break;
    }

    /* 5. MINIMAL — clean typography, no icons */
    case 'minimal': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(0, 0, W, H); }
      title(P, Math.round(130 * S), W - P * 2, 58);
      const lY = Math.round(230 * S);
      rows(selected, P, lY, W - P * 2, H - lY - P);
      break;
    }

    /* 6. SPLIT — left accent panel, right stats list */
    case 'split': {
      const sX = Math.round(W * 0.41);
      if (!skipBg) { ctx.globalAlpha = 0.72; ctx.fillStyle = sc.accent; ctx.fillRect(0, 0, sX, H); ctx.globalAlpha = 1; }
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(sX, 0, W - sX, H); }
      ctx.save(); ctx.translate(sX / 2, H / 2); ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.font = `900 ${Math.round(88 * S)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.letterSpacing = '-2px';
      ctx.fillText((act.type || 'ACTIVITY').toUpperCase(), 0, Math.round(32 * S)); ctx.restore();
      if (polyline && polyline.length > 1) {
        drawRoute(ctx, polyline, Math.round(20 * S), Math.round(H * 0.28), sX - Math.round(40 * S), Math.round(H * 0.4), 'rgba(255,255,255,0.7)', Math.round(4 * S));
      }
      if (!hideDate) {
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = F(25, 500); ctx.textAlign = 'center'; ctx.letterSpacing = '0';
        ctx.fillText(act.start_date ? fmtDt(act.start_date) : '', sX / 2, Math.round(H * 0.88));
      }
      const rx = sX + Math.round(50 * S), rw = W - rx - Math.round(36 * S);
      let nm = act.name || 'Activity';
      const nfs = fitText(nm, rw, 40, 700);
      if (!hideTitle) {
        ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.5px'; ctx.fillText(nm, rx, Math.round(96 * S));
      }
      if (!hideDate) {
        ctx.fillStyle = sc.muted; ctx.font = F(24, 400); ctx.letterSpacing = '0'; ctx.fillText(act.type || '', rx, Math.round(132 * S));
      }
      rows(selected, rx, Math.round(162 * S), rw, H - Math.round(174 * S));
      break;
    }

    /* 7. STACKED — full-width rows with icon */
    case 'stacked': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(P, P, W - P * 2, H - P * 2); }
      title(P + Math.round(50 * S), P + Math.round(74 * S), W - P * 2 - Math.round(100 * S), 50);
      const lY = P + Math.round(164 * S);
      const available = H - P * 2 - Math.round(164 * S);
      const rH = Math.min(Math.round(188 * S), available / Math.max(selected.length, 1));
      selected.forEach((s, i) => {
        const { num, unit } = statVal(s, act), ry = lY + i * rH;
        const iconS = Math.round(36 * S);
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', P + iconS * 1.4, ry + rH / 2, iconS, sc.icon);
        ctx.fillStyle = sc.muted; ctx.font = F(20, 600); ctx.letterSpacing = '0.05em'; ctx.textAlign = 'left';
        ctx.fillText(s.label.toUpperCase(), P + iconS * 2.8, ry + rH / 2 - Math.round(8 * S));
        let vfs = Math.round(56 * S);
        const maxVW = (W - P * 2) * 0.36;
        ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
        while (vfs > Math.round(20 * S) && ctx.measureText(num).width > maxVW) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.accent; ctx.letterSpacing = '-1px'; ctx.textAlign = 'right';
        ctx.fillText(num, W - P - Math.round(80 * S), ry + rH / 2 + Math.round(22 * S));
        if (unit) { ctx.fillStyle = sc.muted; ctx.font = F(22, 500); ctx.letterSpacing = '0'; ctx.fillText(unit, W - P - Math.round(38 * S), ry + rH / 2 + Math.round(20 * S)); }
      });
      break;
    }

    /* 8. CINEMA — dark borders top/bottom, center card */
    case 'cinema': {
      if (sc.card !== 'transparent') { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); }
      const cY = Math.round(H * 0.19), cH = Math.round(H * 0.62);
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(0, cY, W, cH); }
      title(P, cY + Math.round(72 * S), W - P * 2, 50);
      grid(selected, 0, cY + Math.round(160 * S), W, cH - Math.round(168 * S), 2);
      if (!hideLogo) {
        ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.font = F(26, 400); ctx.textAlign = 'center'; ctx.letterSpacing = '0.12em';
        ctx.fillText('ASCENT · ' + new Date().getFullYear(), W / 2, cY - Math.round(32 * S)); ctx.letterSpacing = '0px';
      }
      if (polyline && polyline.length > 1) {
        drawRoute(ctx, polyline, P, cY + cH + Math.round(32 * S), W - P * 2, H - (cY + cH) - Math.round(48 * S), sc.accent, Math.round(4 * S));
      }
      break;
    }

    /* 9. NEON — dark glow */
    case 'neon': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card === 'rgba(18,18,18,0.97)' || sc.card === 'rgba(5,5,5,0.97)' || sc.card === 'rgba(10,12,28,0.97)' ? sc.card : '#050510'; ctx.fillRect(0, 0, W, H); }
      const grd = ctx.createLinearGradient(0, 0, W, H);
      grd.addColorStop(0, sc.accent + '22'); grd.addColorStop(.5, sc.accent + '30'); grd.addColorStop(1, sc.accent + '08');
      if (!skipBg) { ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H); }
      let nm2 = act.name || 'Activity';
      const nfs2 = fitText(nm2, W - P * 2, 48, 700);
      if (!hideTitle) {
        ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.5px'; ctx.fillText(nm2, P, Math.round(96 * S));
      }
      if (!hideDate) {
        ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.font = F(28, 400); ctx.letterSpacing = '0';
        ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, Math.round(138 * S));
      }
      let statsY = Math.round(185 * S);
      if (polyline && polyline.length > 1) {
        ctx.shadowColor = sc.accent; ctx.shadowBlur = Math.round(14 * S);
        const routeH = Math.round(480 * S);
        drawRoute(ctx, polyline, P, statsY, W - P * 2, routeH, sc.accent, Math.round(5 * S));
        ctx.shadowBlur = 0; statsY += routeH + Math.round(40 * S);
      }
      const COLS = Math.min(selected.length, 2), ROWS = Math.ceil(selected.length / COLS);
      const cW = (W - P * 2) / COLS, cH = (H - statsY - Math.round(30 * S)) / ROWS;
      selected.forEach((s, i) => {
        const col = i % COLS, row = Math.floor(i / COLS);
        const cx = P + col * cW + cW / 2, cy = statsY + row * cH;
        const { num, unit } = statVal(s, act);
        const iconS = Math.round(44 * S);
        ctx.shadowColor = sc.accent; ctx.shadowBlur = Math.round(7 * S);
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', cx, cy + cH * 0.24, iconS, sc.accent);
        ctx.shadowBlur = 0;
        ctx.fillStyle = sc.accent; ctx.font = F(18, 600); ctx.textAlign = 'center'; ctx.letterSpacing = '0.06em';
        ctx.fillText(s.label.toUpperCase(), cx, cy + cH * 0.52);
        let vfs = Math.round(Math.min(66, cH * 0.32) * S);
        ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
        while (vfs > Math.round(18 * S) && ctx.measureText(num + (unit ? ' ' + unit : '')).width > cW * 0.8) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.letterSpacing = '-1px';
        ctx.fillText(num + (unit ? ' ' + unit : ''), cx, cy + cH * 0.86); ctx.letterSpacing = '0px';
      });
      break;
    }

    /* 10. SPORT — diagonal accent, right stats list */
    case 'sport': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(0, 0, W, H); }
      ctx.save(); ctx.beginPath(); ctx.moveTo(0, -DY); ctx.lineTo(W * 0.55, -DY); ctx.lineTo(W * 0.38, H);   // -DY: from the canvas's top edge
      ctx.lineTo(0, H); ctx.closePath();
      ctx.globalAlpha = 0.72; ctx.fillStyle = sc.accent; ctx.fill(); ctx.globalAlpha = 1; ctx.restore();
      ctx.save(); ctx.translate(W * 0.18, H / 2); ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.font = `900 ${Math.round(115 * S)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.letterSpacing = '-2px';
      ctx.fillText((act.type || 'SPORT').toUpperCase(), 0, Math.round(42 * S)); ctx.restore();
      if (polyline && polyline.length > 1) {
        ctx.globalAlpha = 0.25; drawRoute(ctx, polyline, Math.round(18 * S), Math.round(H * 0.1), W * 0.37 - Math.round(36 * S), Math.round(H * 0.8), '#fff', Math.round(4 * S)); ctx.globalAlpha = 1;
      }
      const rx = W * 0.42, rw = W - rx - P;
      let nm3 = act.name || 'Activity';
      const nfs3 = fitText(nm3, rw, 42, 700);
      if (!hideTitle) {
        ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.5px'; ctx.fillText(nm3, rx, Math.round(106 * S));
      }
      if (!hideDate) {
        ctx.fillStyle = sc.muted; ctx.font = F(24, 400); ctx.letterSpacing = '0';
        ctx.fillText(act.start_date ? fmtDt(act.start_date) : '', rx, Math.round(142 * S));
      }
      rows(selected, rx, Math.round(165 * S), rw, H - Math.round(180 * S));
      break;
    }

    /* 11. GRADIENT — vertical gradient BG, stat grid centered */
    case 'gradient': {
      if (!skipBg) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        if (sc.card !== 'transparent') { g.addColorStop(0, sc.card); g.addColorStop(1, sc.accent + 'cc'); }
        else { g.addColorStop(0, sc.accent + '44'); g.addColorStop(1, sc.accent + 'cc'); }
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        const lineY = Math.round(H * 0.65);
        ctx.globalAlpha = 0.15; ctx.fillStyle = sc.accent; ctx.fillRect(0, lineY, W, H - lineY); ctx.globalAlpha = 1;
      }
      title(P, Math.round(110 * S), W - P * 2, 56);
      const sY = Math.round(220 * S), sH = H - Math.round(240 * S);
      if (polyline && polyline.length > 1) {
        drawRoute(ctx, polyline, P, sY, W - P * 2, Math.round(380 * S), sc.text === '#111' ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.4)', Math.round(5 * S));
        grid(selected, 0, sY + Math.round(410 * S), W, H - sY - Math.round(420 * S), 2);
      } else {
        grid(selected, 0, sY, W, sH, 2);
      }
      break;
    }

    /* 12. BADGE — stats as rounded pill badges */
    case 'badge': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(0, 0, W, H); }
      title(P, Math.round(120 * S), W - P * 2, 56);
      const bpad = Math.round(28 * S), bh = Math.round(130 * S), bgap = Math.round(22 * S);
      const bw = (W - P * 2 - bgap) / 2;
      selected.forEach((s, i) => {
        const col = i % 2, row = Math.floor(i / 2);
        const bx = P + col * (bw + bgap), by = Math.round(240 * S) + row * (bh + bgap);
        const r = Math.round(18 * S);
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, r);
        ctx.fillStyle = i % 3 === 0 ? sc.accent + '22' : sc.card === 'transparent' ? 'rgba(255,255,255,0.08)' : sc.div;
        ctx.fill();
        ctx.strokeStyle = i % 3 === 0 ? sc.accent + '66' : sc.div; ctx.lineWidth = Math.round(1.5 * S); ctx.stroke();
        const { num, unit } = statVal(s, act);
        const iconS2 = Math.round(28 * S);
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', bx + bpad, by + bh / 2, iconS2, i % 3 === 0 ? sc.accent : sc.icon);
        ctx.fillStyle = sc.muted; ctx.font = F(17, 600); ctx.letterSpacing = '0.04em'; ctx.textAlign = 'left';
        ctx.fillText(s.label.toUpperCase(), bx + bpad * 2.2, by + bh * 0.38);
        let vfs2 = Math.round(46 * S); ctx.font = `800 ${vfs2}px -apple-system,sans-serif`;
        while (vfs2 > Math.round(18 * S) && ctx.measureText(num + (unit ? ' ' + unit : '')).width > bw - bpad * 2.5) { vfs2 -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs2}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.5px';
        ctx.fillText(num + (unit ? ' ' + unit : ''), bx + bpad * 2.2, by + bh * 0.76);
      });
      break;
    }

    /* 13. TILES — 5 or 6 compact stat tiles per row */
    case 'tiles': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(0, 0, W, H); }
      title(P, Math.round(118 * S), W - P * 2, 52);

      const COLS = selected.length > 5 ? 6 : 5;
      const gap = Math.round(10 * S);
      const tW = (W - P * 2 - gap * (COLS - 1)) / COLS;

      // optional route strip at bottom
      const hasRoute = polyline && polyline.length > 1;
      const routeH = hasRoute ? Math.round(340 * S) : 0;
      const routeY = H - routeH - Math.round(30 * S);

      // distribute tiles in available height
      const tilesAreaH = routeH > 0 ? routeY - Math.round(230 * S) - Math.round(20 * S) : H - Math.round(230 * S) - Math.round(30 * S);
      const ROWS = Math.ceil(selected.length / COLS);
      const tH = Math.min(Math.round(260 * S), Math.floor((tilesAreaH - gap * (ROWS - 1)) / ROWS));
      const startY = Math.round(220 * S);

      selected.forEach((s, i) => {
        const col = i % COLS, row = Math.floor(i / COLS);
        const tx = P + col * (tW + gap), ty = startY + row * (tH + gap);
        const cx = tx + tW / 2;
        const r = Math.round(14 * S);

        // tile background
        ctx.beginPath(); ctx.roundRect(tx, ty, tW, tH, r);
        const isAccent = i % 5 === 0;
        ctx.fillStyle = isAccent ? (sc.accent + '28') : (sc.card === 'transparent' ? 'rgba(255,255,255,0.07)' : sc.div);
        ctx.fill();
        if (isAccent) { ctx.strokeStyle = sc.accent + '55'; ctx.lineWidth = Math.round(1.5 * S); ctx.stroke(); }

        const { num, unit } = statVal(s, act);

        // icon — top portion of tile
        const iconS = Math.round(Math.min(26, tH * 0.15) * S);
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', cx, ty + tH * 0.26, iconS, isAccent ? sc.accent : sc.icon);

        // label — middle
        let lfs = Math.round(13 * S);
        ctx.font = `700 ${lfs}px -apple-system,sans-serif`;
        const lbl = s.label.toUpperCase();
        while (lfs > Math.round(7 * S) && ctx.measureText(lbl).width > tW * 0.9) { lfs--; ctx.font = `700 ${lfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = isAccent ? sc.accent : sc.muted; ctx.textAlign = 'center'; ctx.letterSpacing = '0.03em';
        ctx.fillText(lbl, cx, ty + tH * 0.54);

        // value — bottom
        const disp = num + (unit ? ' ' + unit : '');
        let vfs = Math.round(32 * S);
        ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
        while (vfs > Math.round(12 * S) && ctx.measureText(disp).width > tW * 0.92) { vfs--; ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.5px';
        ctx.fillText(disp, cx, ty + tH * 0.86);
        ctx.letterSpacing = '0px';
      });

      // route strip at bottom
      if (hasRoute) {
        ctx.globalAlpha = 0.35;
        drawRoute(ctx, polyline, P, routeY, W - P * 2, routeH - Math.round(10 * S), sc.accent, Math.round(4 * S));
        ctx.globalAlpha = 1;
      }
      break;
    }

    /* 14. INK — high contrast B&W with bold type */
    case 'ink': {
      const bg = sc.card === 'transparent' ? 'transparent' : (sc.card.includes('255,255,255') ? '#fff' : '#0a0a0a');
      const fg = bg === '#fff' ? '#0a0a0a' : bg === 'transparent' ? sc.text : '#f0f0f0';
      const mg = bg === '#fff' ? '#888' : bg === 'transparent' ? sc.muted : '#444';
      if (bg !== 'transparent') { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
      // big type name
      let nm = act.name || 'Activity';
      ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.letterSpacing = '-2px';
      const nfs = fitText(nm, W - P * 2, 80, 900);
      if (!hideTitle) { ctx.fillText(nm, P, Math.round(120 * S)); }
      if (!hideDate) {
        ctx.fillStyle = mg; ctx.font = F(26, 400); ctx.letterSpacing = '2px';
        ctx.fillText((act.start_date ? fmtDt(act.start_date) : '').toUpperCase(), P, Math.round(162 * S));
      }
      // thick divider line
      ctx.fillStyle = sc.accent; ctx.fillRect(P, Math.round(182 * S), Math.round(88 * S), Math.round(5 * S));
      // stats as large numbers — dynamic row height so all fit
      const inkStartY = Math.round(215 * S);
      const inkAvail = H - inkStartY - Math.round(30 * S);
      const inkRH = Math.min(Math.round(200 * S), Math.floor(inkAvail / Math.max(selected.length, 1)));
      selected.forEach((s, i) => {
        const { num, unit } = statVal(s, act), ry = inkStartY + i * inkRH;
        ctx.fillStyle = mg; ctx.font = F(18, 700); ctx.letterSpacing = '0.08em'; ctx.textAlign = 'left';
        ctx.fillText(s.label.toUpperCase(), P, ry + Math.round(26 * S));
        // fit value font
        const maxNumW = W - P * 2 - (unit ? Math.round(120 * S) : 0);
        let vfs = Math.round(Math.min(80, inkRH * 0.55) * S);
        ctx.font = `900 ${vfs}px -apple-system,sans-serif`;
        while (vfs > Math.round(20 * S) && ctx.measureText(num).width > maxNumW) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `900 ${vfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = fg; ctx.letterSpacing = '-2px'; ctx.textAlign = 'left';
        ctx.fillText(num, P, ry + inkRH - Math.round(18 * S));
        if (unit) {
          // measure num width with current font BEFORE switching to unit font
          const numW = ctx.measureText(num).width;
          ctx.fillStyle = sc.accent; ctx.font = F(Math.min(28, vfs * 0.38 / S), 700); ctx.letterSpacing = '0';
          ctx.fillText(unit, P + numW + Math.round(10 * S), ry + inkRH - Math.round(20 * S));
        }
      });
      break;
    }



    /* 15. NIGHT RUN — frosted glass card, waveform charts, bar splits */
    case 'nightrun': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      // the ride as intervals.icu draws an activity: elevation as a grey fill
      // behind, each ticked stat that has a stream as its own coloured line on
      // its own scale, all on one time axis; the stats row is the legend
      const STREAM = { average_speed: 'velocity_smooth', max_speed: 'velocity_smooth', average_heartrate: 'heartrate', max_heartrate: 'heartrate', average_cadence: 'cadence',
        average_watts: 'watts_smooth', norm_power: 'watts_smooth', max_watts: 'watts_smooth', w_per_kg: 'watts_smooth', intensity: 'watts_smooth', tss: 'watts_smooth', kilojoules: 'watts_smooth' };
      const COL = { watts_smooth: '#b07cff', heartrate: '#ff5a5f', cadence: '#f5b82e', velocity_smooth: '#3fa7ff' };
      const data = k => { const d = currentStreams && currentStreams[k] && currentStreams[k].data; return d && d.length > 1 ? d : null; };
      const hero = selected[0], rest = selected.slice(1, 5);
      if (hero) { const { num, unit } = statVal(hero, act); y += Math.round(40 * S);
        ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText(hero.label.toUpperCase(), P, y); ctx.letterSpacing = '0px';
        const hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`; ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em';
        ctx.fillText(num, P - Math.round(6 * S), y + hs * 0.95); ctx.letterSpacing = '0px';
        if (unit) { const nw = ctx.measureText(num).width; ctx.fillStyle = sc.muted; ctx.font = F(44, 600); ctx.fillText(unit, P + nw + Math.round(12 * S), y + hs * 0.95); }
        y += hs + Math.round(40 * S); }
      const cX = P, cW = W - P * 2, cTop = Math.max(y + Math.round(60 * S), CH_T), cBot = CH_B, cH = cBot - cTop;
      const cols = 160, thin = d => { const per = d.length / cols, o = []; for (let c = 0; c < cols; c++) { let sm = 0, k = 0; for (let i2 = Math.floor(c * per); i2 < Math.floor((c + 1) * per); i2++) { sm += d[i2] || 0; k++; } o.push(k ? sm / k : 0); } return o; };
      const lines = [...new Set(selected.slice(0, 5).map(st => STREAM[st.key]).filter(k => k && data(k)))];
      const alt = data('altitude');
      if (!hideRoute && (alt || lines.length)) {
        if (alt) { const v = thin(alt), lo = Math.min(...v), hi = Math.max(...v);
          ctx.fillStyle = withAlpha(sc.muted, 0x40); ctx.beginPath(); ctx.moveTo(cX, cBot);
          v.forEach((a, c) => ctx.lineTo(cX + c / (cols - 1) * cW, cBot - (a - lo) / ((hi - lo) || 1) * cH * 0.9)); ctx.lineTo(cX + cW, cBot); ctx.closePath(); ctx.fill(); }
        lines.forEach(k => { const raw = thin(data(k)), v = raw.map((_, c) => { let sm = 0, n2 = 0; for (let d = -3; d <= 3; d++) if (raw[c + d] != null) { sm += raw[c + d]; n2++; } return sm / n2; }), sorted = v.filter(x => x > 0).sort((a, b) => a - b);
          const lo = sorted[Math.floor(sorted.length * 0.02)] || 0, hi = sorted[Math.ceil(sorted.length * 0.98) - 1] || 1;
          ctx.strokeStyle = COL[k]; ctx.lineWidth = Math.max(1, Math.round(3 * S)); ctx.lineJoin = 'round'; ctx.beginPath();
          v.forEach((a, c) => { const yy = cBot - Math.min(1, Math.max(0, (a - lo) / ((hi - lo) || 1))) * cH * 0.95, xx = cX + c / (cols - 1) * cW; c ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); }); ctx.stroke(); });
        ctx.fillStyle = withAlpha(sc.muted, 0x66); ctx.fillRect(cX, cBot, cW, Math.max(1, Math.round(2 * S)));
        const tm = data('time'), end = tm ? tm[tm.length - 1] : (act.elapsed_time || 0), clk = t => Math.floor(t / 3600) + ':' + String(Math.floor(t % 3600 / 60)).padStart(2, '0');
        ctx.fillStyle = sc.muted; ctx.font = F(18, 600); ctx.textAlign = 'left'; ctx.fillText('0:00', cX, cBot + Math.round(28 * S)); ctx.textAlign = 'right'; ctx.fillText(clk(end), cX + cW, cBot + Math.round(28 * S));
      } else if (polyline && polyline.length > 1 && !hideRoute) drawRoute(ctx, polyline, cX, cTop, cW, cH, sc.accent, Math.round(6 * S));
      // the legend row: a dot in the line's colour before each stat that is drawn
      if (rest.length) { const cw = (W - P * 2) / rest.length, yb = ST_Y, dot = Math.round(8 * S);
        rest.forEach((st, i) => { const { num, unit } = statVal(st, act), x = P + i * cw, k = STREAM[st.key], on = k && lines.includes(k) && !hideRoute;
          if (on) { ctx.fillStyle = COL[k]; ctx.beginPath(); ctx.arc(x + dot, yb - Math.round(66 * S), dot, 0, Math.PI * 2); ctx.fill(); }
          ctx.textAlign = 'left'; ctx.fillStyle = sc.text; ctx.font = F(24, 500); ctx.fillText(st.label, x + (on ? dot * 2 + Math.round(8 * S) : 0), yb - Math.round(58 * S));
          let vf = Math.round(48 * S); ctx.font = `800 ${vf}px -apple-system,sans-serif`; while (vf > Math.round(14 * S) && ctx.measureText(num + (unit ? ' ' + unit : '')).width > cw * 0.92) { vf--; ctx.font = `800 ${vf}px -apple-system,sans-serif`; }
          ctx.fillStyle = sc.text; ctx.fillText(num, x, yb);
          if (unit) { const nw = ctx.measureText(num).width; ctx.fillStyle = sc.muted; ctx.font = F(24, 600); ctx.fillText(' ' + unit, x + nw, yb); } }); }
      ctx.textAlign = 'left';
      break;
    }

    /* 16. EXPLORER — full-bleed photo, route trace, top stat bar */
    case 'explorer': {
      // ── background ──
      if (!skipBg && !isTransp) {
        ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H);
        // subtle texture dots
        ctx.fillStyle = 'rgba(255,255,255,0.015)';
        for (let i = 0; i < 200; i++) {
          const tx = (Math.sin(i * 1.7) * 0.5 + 0.5) * W, ty = (Math.sin(i * 2.3 + 1) * 0.5 + 0.5) * H;
          ctx.beginPath(); ctx.arc(tx, ty, Math.random() * 2 + 0.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      // photo BG: main drawLayout already applied the image + 0.45 overlay

      // ── route — drawn large across full canvas ──
      if (polyline && polyline.length > 1) {
        const routeCol = sc.accent;
        ctx.shadowColor = routeCol; ctx.shadowBlur = Math.round(18 * S);
        ctx.globalAlpha = 0.18;
        drawRoute(ctx, polyline, Math.round(60 * S), Math.round(180 * S), W - Math.round(120 * S), H - Math.round(320 * S), routeCol, Math.round(10 * S));
        ctx.globalAlpha = 1; ctx.shadowBlur = 0;
        ctx.shadowColor = routeCol; ctx.shadowBlur = Math.round(12 * S);
        drawRoute(ctx, polyline, Math.round(60 * S), Math.round(180 * S), W - Math.round(120 * S), H - Math.round(320 * S), routeCol, Math.round(5 * S));
        ctx.shadowBlur = 0;
      }

      // ── top stat pill row (driven by the checked stats) ──
      const isCycE = isRide(act);
      const exDefault = STAT_DEFS.filter(s => ['total_elevation_gain', 'distance', isCycE ? 'average_speed' : 'average_heartrate', 'moving_time'].includes(s.key));
      const topStats = (selected.length ? selected : exDefault).slice(0, 5).map(s => {
        const { num, unit } = statVal(s, act);
        return { lbl: s.label, val: num + (unit ? ' ' + unit : '') };
      });
      const pillH = Math.round(72 * S), pillY = Math.round(64 * S);
      // pill background
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.beginPath(); ctx.roundRect(Math.round(44 * S), pillY, W - Math.round(88 * S), pillH, Math.round(16 * S)); ctx.fill();

      const pW = (W - Math.round(88 * S)) / topStats.length;
      topStats.forEach((st, i) => {
        const px = Math.round(44 * S) + i * pW + pW / 2;
        if (i > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.15)';
          ctx.fillRect(Math.round(44 * S) + i * pW, pillY + Math.round(12 * S), Math.round(1 * S), pillH - Math.round(24 * S));
        }
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.textAlign = 'center'; ctx.letterSpacing = '0.06em';
        let lf = Math.round(12 * S); ctx.font = `600 ${lf}px -apple-system,sans-serif`;
        const lbl = st.lbl.toUpperCase();
        while (lf > Math.round(8 * S) && ctx.measureText(lbl).width > pW * 0.92) { lf--; ctx.font = `600 ${lf}px -apple-system,sans-serif`; }
        ctx.fillText(lbl, px, pillY + Math.round(24 * S));
        ctx.fillStyle = '#fff'; ctx.letterSpacing = '-0.5px';
        let vf = Math.round(22 * S); ctx.font = `800 ${vf}px -apple-system,sans-serif`;
        while (vf > Math.round(11 * S) && ctx.measureText(st.val).width > pW * 0.88) { vf--; ctx.font = `800 ${vf}px -apple-system,sans-serif`; }
        ctx.fillText(st.val, px, pillY + Math.round(52 * S));
      });

      // ── bottom name band ──
      const bandH = Math.round(130 * S), bandY = H - bandH;
      const bandGrad = ctx.createLinearGradient(0, bandY - Math.round(40 * S), 0, H);
      bandGrad.addColorStop(0, 'transparent'); bandGrad.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = bandGrad; ctx.fillRect(0, bandY - Math.round(40 * S), W, bandH + Math.round(40 * S));

      const nm3 = act.name || 'Activity';
      let nfs3 = Math.round(52 * S);
      ctx.font = `900 ${nfs3}px -apple-system,sans-serif`;
      while (nfs3 > Math.round(22 * S) && ctx.measureText(nm3).width > W - Math.round(120 * S)) { nfs3 -= Math.max(1, Math.round(2 * S)); ctx.font = `900 ${nfs3}px -apple-system,sans-serif`; }
      if (!hideTitle) {
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.letterSpacing = '-1px';
        ctx.fillText(nm3, Math.round(52 * S), bandY + Math.round(58 * S));
      }

      if (!hideDate) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = `400 ${Math.round(20 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0';
        ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), Math.round(52 * S), bandY + Math.round(90 * S));
      }

      // Strava logo mark bottom-right
      if (!hideLogo) {
        // ctx.fillStyle = sc.accent; ctx.font = `900 ${Math.round(28 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '-1px'; ctx.textAlign = 'right';
        // ctx.fillText('STRAVA', W - Math.round(52 * S), bandY + Math.round(90 * S));
      }

      break;
    }

    /* 17. TOPO — true topographic map: marching-squares contours + route overlay */
    case 'topo': {
      // background — scheme-derived
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }

      const isMainC = canvas.id === 'storyCanvas';
      const realTopo = (typeof topoCache !== 'undefined') ? topoCache[act.id] : null;
      const useReal = realTopo && typeof realTopo === 'object' && realTopo.grid;
      // fetch the real elevation grid (main canvas only); it redraws when ready
      if (isMainC && !realTopo && typeof ensureTopoGrid === 'function' && polyline && polyline.length > 1) ensureTopoGrid(act);

      // marching squares over a height grid → contour lines
      const marchGrid = (grid, RES, ox, oy, cw, ch, lo, hi, LEVELS) => {
        for (let l = 0; l < LEVELS; l++) {
          const level = lo + (hi - lo) * l / (LEVELS - 1);
          const isIdx = (l % 4 === 0);
          ctx.strokeStyle = sc.accent + (isIdx ? '88' : '24');
          ctx.lineWidth = (isIdx ? 1.7 : 0.9) * S;
          ctx.beginPath();
          for (let gy = 0; gy < RES; gy++) for (let gx = 0; gx < RES; gx++) {
            const h0 = grid[gy][gx], h1 = grid[gy][gx + 1], h2 = grid[gy + 1][gx + 1], h3 = grid[gy + 1][gx];
            let mi = 0; if (h0 > level) mi |= 1; if (h1 > level) mi |= 2; if (h2 > level) mi |= 4; if (h3 > level) mi |= 8;
            if (mi === 0 || mi === 15) continue;
            const x0 = ox + gx * cw, y0 = oy + gy * ch;
            const eTop = (level - h0) / (h1 - h0), eRight = (level - h1) / (h2 - h1), eBot = (level - h3) / (h2 - h3), eLeft = (level - h0) / (h3 - h0);
            const tX = x0 + eTop * cw, tY = y0, rX = x0 + cw, rY = y0 + eRight * ch, bX = x0 + eBot * cw, bY = y0 + ch, lX = x0, lY = y0 + eLeft * ch;
            switch (mi) {
              case 1: case 14: ctx.moveTo(tX, tY); ctx.lineTo(lX, lY); break;
              case 2: case 13: ctx.moveTo(tX, tY); ctx.lineTo(rX, rY); break;
              case 3: case 12: ctx.moveTo(lX, lY); ctx.lineTo(rX, rY); break;
              case 4: case 11: ctx.moveTo(bX, bY); ctx.lineTo(rX, rY); break;
              case 5:          ctx.moveTo(tX, tY); ctx.lineTo(rX, rY); ctx.moveTo(bX, bY); ctx.lineTo(lX, lY); break;
              case 6: case 9:  ctx.moveTo(tX, tY); ctx.lineTo(bX, bY); break;
              case 7: case 8:  ctx.moveTo(lX, lY); ctx.lineTo(bX, bY); break;
              case 10:         ctx.moveTo(tX, tY); ctx.lineTo(lX, lY); ctx.moveTo(bX, bY); ctx.lineTo(rX, rY); break;
            }
          }
          ctx.stroke();
        }
      };

      const mapX = P, mapY = Math.round(P * 1.0), mapW = W - P * 2, mapH = Math.round(H * 0.50);

      if (useReal) {
        // ── REAL topography: contours from a DEM grid, route projected on top ──
        const N = realTopo.N, g = realTopo.grid;
        const minLa = realTopo.minLa, maxLa = realTopo.maxLa, minLn = realTopo.minLn, maxLn = realTopo.maxLn;
        const cosLat = Math.cos((minLa + maxLa) / 2 * Math.PI / 180) || 1;
        const spanLng = (maxLn - minLn) * cosLat || 1e-6, spanLat = (maxLa - minLa) || 1e-6;
        const scale = Math.min(mapW / spanLng, mapH / spanLat);
        const drawW = spanLng * scale, drawH = spanLat * scale;
        const offX = mapX + (mapW - drawW) / 2, offY = mapY + (mapH - drawH) / 2;
        marchGrid(g, N - 1, offX, offY, drawW / (N - 1), drawH / (N - 1), realTopo.mn, realTopo.mx, 14);
        if (polyline && polyline.length > 1 && !hideRoute) {
          const px = ll => offX + (ll[1] - minLn) * cosLat * scale;
          const py = ll => offY + (maxLa - ll[0]) * scale;
          ctx.shadowColor = sc.accent; ctx.shadowBlur = Math.round(16 * S);
          ctx.strokeStyle = sc.accent; ctx.lineWidth = Math.round(6 * S); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.beginPath();
          polyline.forEach((c, i) => { i ? ctx.lineTo(px(c), py(c)) : ctx.moveTo(px(c), py(c)); });
          ctx.stroke(); ctx.shadowBlur = 0;
          const a0 = polyline[0], b0 = polyline[polyline.length - 1];
          ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(px(a0), py(a0), Math.round(7 * S), 0, 6.283); ctx.fill();
          ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(px(b0), py(b0), Math.round(7 * S), 0, 6.283); ctx.fill();
        }
      } else {
        // ── fallback: synthetic terrain (while the DEM loads or if unavailable) ──
        const seedI = (act.id || 12345) % 9973;
        const rand = (n) => { const x = Math.sin(seedI * 0.0137 + n * 12.9898) * 43758.5453; return x - Math.floor(x); };
        const PEAK_COUNT = 3 + Math.floor(rand(1) * 3);
        const peaks = [];
        for (let p = 0; p < PEAK_COUNT; p++) peaks.push({ x: W * (0.15 + rand(p * 7 + 3) * 0.70), y: H * (0.12 + rand(p * 11 + 5) * 0.76), h: 70 + rand(p * 13 + 9) * 70, r: W * (0.18 + rand(p * 17 + 2) * 0.16), sign: rand(p * 19 + 1) > 0.25 ? 1 : -0.55 });
        const noisePhase = rand(99) * 6.28;
        const heightAt = (x, y) => { let h = 0; for (const pk of peaks) { const dx = (x - pk.x) / pk.r, dy = (y - pk.y) / pk.r; h += pk.h * pk.sign * Math.exp(-(dx * dx + dy * dy) * 0.7); } h += Math.sin(x * 0.0095 + noisePhase) * Math.cos(y * 0.0088 + noisePhase * 1.7) * 7; h += Math.sin(x * 0.024 + noisePhase * 2.1) * Math.cos(y * 0.021 + noisePhase * 3.3) * 3; return h; };
        const RES = 28, cgw = W / RES, cgh = H / RES, grid = [];
        for (let gy = 0; gy <= RES; gy++) { grid[gy] = []; for (let gx = 0; gx <= RES; gx++) grid[gy][gx] = heightAt(gx * cgw, gy * cgh); }
        marchGrid(grid, RES, 0, 0, cgw, cgh, -25, 110, 18);
        if (polyline && polyline.length > 1 && !hideRoute) {
          ctx.shadowColor = sc.accent; ctx.shadowBlur = Math.round(20 * S);
          drawRoute(ctx, polyline, P, Math.round(P * 1.2), W - P * 2, Math.round(H * 0.50), sc.accent, Math.round(6 * S));
          ctx.shadowBlur = 0;
        }
      }

      // corner survey ticks
      ctx.strokeStyle = sc.accent + '66';
      ctx.lineWidth = Math.max(1, Math.round(1.4 * S));
      const tickL = Math.round(20 * S);
      [[P, P, 1, 1], [W - P, P, -1, 1], [P, H - P, 1, -1], [W - P, H - P, -1, -1]].forEach(([cx_, cy_, dx, dy]) => {
        ctx.beginPath();
        ctx.moveTo(cx_, cy_); ctx.lineTo(cx_ + tickL * dx, cy_);
        ctx.moveTo(cx_, cy_); ctx.lineTo(cx_, cy_ + tickL * dy);
        ctx.stroke();
      });

      // coordinate labels (start lat/lng) at top corners
      if (act.start_latlng && act.start_latlng.length === 2) {
        ctx.fillStyle = sc.accent + 'aa';
        ctx.font = `700 ${Math.round(13 * S)}px -apple-system,sans-serif`;
        ctx.letterSpacing = '0.08em';
        ctx.textAlign = 'left';
        ctx.fillText(act.start_latlng[0].toFixed(3) + '° N', P + Math.round(28 * S), P + Math.round(14 * S));
        ctx.textAlign = 'right';
        ctx.fillText(act.start_latlng[1].toFixed(3) + '° E', W - P - Math.round(28 * S), P + Math.round(14 * S));
        ctx.letterSpacing = '0';
      }

      // title block
      let cyT = Math.round(H * 0.60);
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        let nfs = Math.round(46 * S);
        ctx.font = `800 ${nfs}px -apple-system,sans-serif`;
        while (nfs > Math.round(18 * S) && ctx.measureText(nm).width > W - P * 2) {
          nfs -= Math.max(1, Math.round(2 * S));
          ctx.font = `800 ${nfs}px -apple-system,sans-serif`;
        }
        ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.5px';
        ctx.fillText(nm, P, cyT);
        cyT += Math.round(36 * S);
      }
      if (!hideDate) {
        ctx.fillStyle = sc.muted; ctx.font = `400 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0'; ctx.textAlign = 'left';
        ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, cyT);
      }

      // stat tiles (2-col)
      const statY = Math.round(H * 0.68);
      const COLS2 = 2, gap2 = Math.round(10 * S);
      const ROWS2 = Math.ceil(selected.length / COLS2);
      const tW2 = (W - P * 2 - gap2) / COLS2;
      const tH2 = Math.min(Math.round(170 * S), Math.floor((H - statY - P - gap2 * (ROWS2 - 1)) / Math.max(ROWS2, 1)));
      selected.forEach((s, i) => {
        const col = i % COLS2, row = Math.floor(i / COLS2);
        const tx = P + col * (tW2 + gap2), ty = statY + row * (tH2 + gap2);
        ctx.fillStyle = sc.card !== 'transparent' ? sc.card : 'rgba(0,0,0,0.55)';
        ctx.beginPath(); ctx.roundRect(tx, ty, tW2, tH2, Math.round(10 * S)); ctx.fill();
        ctx.strokeStyle = sc.accent + '44'; ctx.lineWidth = Math.round(1 * S);
        ctx.beginPath(); ctx.roundRect(tx, ty, tW2, tH2, Math.round(10 * S)); ctx.stroke();
        ctx.fillStyle = sc.accent; ctx.fillRect(tx, ty, tW2, Math.round(3 * S));
        const { num, unit } = statVal(s, act);
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', tx + tW2 / 2, ty + tH2 * 0.26, Math.round(22 * S), sc.accent + 'cc');
        ctx.fillStyle = sc.muted; ctx.font = `700 ${Math.round(11 * S)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.letterSpacing = '0.05em';
        ctx.fillText(s.label.toUpperCase(), tx + tW2 / 2, ty + tH2 * 0.55);
        let vfs = Math.round(32 * S); ctx.font = `900 ${vfs}px -apple-system,sans-serif`;
        const disp = num + (unit ? ' ' + unit : '');
        while (vfs > 10 && ctx.measureText(disp).width > tW2 * 0.88) { vfs--; ctx.font = `900 ${vfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.5px';
        ctx.fillText(disp, tx + tW2 / 2, ty + tH2 * 0.86);
      });
      ctx.letterSpacing = '0';

      // bottom logo
      if (!hideLogo) {
        ctx.fillStyle = sc.accent + 'aa';
        ctx.font = `900 ${Math.round(13 * S)}px -apple-system,sans-serif`;
        ctx.textAlign = 'right'; ctx.letterSpacing = '0.18em';
        ctx.fillText('TOPO · ASCENT', W - P, H - Math.round(28 * S));
        ctx.letterSpacing = '0';
      }
      break;
    }

    /* 18. GRAPHIC — visual stat circles + bars, designed for transparent bg */
    case 'graphic': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }

      const isCycG = isRide(act);
      const gStats = selected.slice(0, 6);
      const numS = gStats.length;

      // top: big donut for first stat
      const donutR = Math.round(150 * S);
      const donutCx = W / 2, donutCy = Math.round(80 * S) + donutR + Math.round(20 * S);
      if (numS > 0) {
        const s0 = gStats[0]; const { num: n0, unit: u0 } = statVal(s0, act);
        // track
        ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = Math.round(22 * S); ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.arc(donutCx, donutCy, donutR, 0, Math.PI * 2); ctx.stroke();
        // fill arc — use distance % of some max, or just 0.72 of circle
        const arcFrac = 0.72;
        ctx.strokeStyle = sc.accent; ctx.lineWidth = Math.round(22 * S); ctx.lineCap = 'round';
        ctx.shadowColor = sc.accent + '88'; ctx.shadowBlur = Math.round(20 * S);
        ctx.beginPath(); ctx.arc(donutCx, donutCy, donutR, -Math.PI / 2, -Math.PI / 2 + arcFrac * Math.PI * 2); ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = sc.muted; ctx.font = `700 ${Math.round(16 * S)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.letterSpacing = '0.08em';
        // ctx.fillText(s0.label.toUpperCase(), donutCx, donutCy - Math.round(28 * S));
        ctx.fillText(
          s0.label.toUpperCase(),
          donutCx,
          donutCy - donutR * 0.35
        );

        let dfs = Math.round(80 * S); ctx.font = `900 ${dfs}px -apple-system,sans-serif`;
        while (dfs > 20 && ctx.measureText(n0).width > donutR * 1.4) { dfs -= 2; ctx.font = `900 ${dfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.text; ctx.letterSpacing = '-2px';
        // ctx.fillText(n0, donutCx, donutCy + Math.round(28 * S)); ctx.letterSpacing = '0';
        // value (tetap di tengah tapi sedikit turun)
        ctx.fillText(
          n0,
          donutCx,
          donutCy + donutR * 0.15
        ); ctx.letterSpacing = '0';
        // if (u0) { ctx.fillStyle = sc.muted; ctx.font = `500 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.fillText(u0, donutCx, donutCy + Math.round(64 * S)); }
        if (u0) {
          ctx.fillText(
            u0,
            donutCx,
            donutCy + donutR * 0.40
          );
        }
      }

      const donutBottom = donutCy + donutR + Math.round(32 * S);
      let gContentY = donutBottom + Math.round(28 * S);
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        let nfs = Math.round(38 * S); ctx.font = `700 ${nfs}px -apple-system,sans-serif`;
        while (nfs > 16 && ctx.measureText(nm).width > W - P * 2) { nfs -= 2; ctx.font = `700 ${nfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.text; ctx.textAlign = 'center'; ctx.letterSpacing = '-0.5px';
        ctx.fillText(nm, W / 2, gContentY);
        gContentY += nfs + Math.round(6 * S);
      }
      if (!hideDate) {
        ctx.fillStyle = sc.muted; ctx.font = `400 ${Math.round(20 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0'; ctx.textAlign = 'center';
        ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), W / 2, gContentY + Math.round(22 * S));
        gContentY += Math.round(44 * S);
      }
      gContentY += Math.round(16 * S);

      const barStats = gStats.slice(1);
      const bBaseY = gContentY;
      const bH = Math.round(92 * S), bGap = Math.round(10 * S);
      const bW = W - P * 2;
      barStats.forEach((s, i) => {
        const { num, unit } = statVal(s, act);
        const by = bBaseY + i * (bH + bGap);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.beginPath(); ctx.roundRect(P, by, bW, bH, Math.round(8 * S)); ctx.fill();
        ctx.fillStyle = sc.accent + '33';
        ctx.beginPath(); ctx.roundRect(P, by, bW * 0.65, bH, Math.round(8 * S)); ctx.fill();
        ctx.fillStyle = sc.accent; ctx.beginPath(); ctx.roundRect(P, by, Math.round(4 * S), bH, Math.round(2 * S)); ctx.fill();
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', P + Math.round(40 * S), by + bH / 2, Math.round(22 * S), sc.icon);
        ctx.fillStyle = sc.muted; ctx.font = `600 ${Math.round(13 * S)}px -apple-system,sans-serif`; ctx.textAlign = 'left'; ctx.letterSpacing = '0.05em';
        ctx.fillText(s.label.toUpperCase(), P + Math.round(66 * S), by + bH * 0.47);
        const disp = num + (unit ? ' ' + unit : '');
        let vfs = Math.round(34 * S); ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
        while (vfs > 14 && ctx.measureText(disp).width > bW * 0.38) { vfs -= 2; ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.text; ctx.textAlign = 'right'; ctx.letterSpacing = '-0.5px';
        ctx.fillText(disp, P + bW - Math.round(20 * S), by + bH * 0.66); ctx.letterSpacing = '0';
      });

      if (polyline && polyline.length > 1 && !hideRoute) {
        const rX = W - Math.round(240 * S), rY = H - Math.round(240 * S), rS = Math.round(200 * S);
        ctx.globalAlpha = 0.25;
        drawRoute(ctx, polyline, rX, rY, rS, rS, sc.accent, Math.round(4 * S));
        ctx.globalAlpha = 1;
      }

      if (false) {
        ctx.fillText('STRAVA', W - P, H - Math.round(44 * S));
      }
      break;
    }

    /* 19. FIELD — photo-overlay style, route dominant right side, stats scattered */
    case 'field': {
      // solid theme background when no photo
      if (!skipBg && !isTransp) {
        ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H);
        // vignette
        const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.85);
        vig.addColorStop(0, 'transparent'); vig.addColorStop(1, 'rgba(0,0,0,0.35)');
        ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
      }

      // helper: draw a stat block at position (label above, value below)
      function statBlock(lbl, val, x, y, align) {
        ctx.save();
        ctx.textAlign = align || 'left';
        ctx.fillStyle = 'rgba(255,255,255,0.58)'; ctx.font = `600 ${Math.round(17 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.08em';
        ctx.fillText(lbl.toUpperCase(), x, y);
        ctx.fillStyle = '#ffffff'; ctx.font = `800 ${Math.round(42 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '-1px';
        ctx.fillText(val, x, y + Math.round(54 * S));
        ctx.restore();
      }

      const isCycF = isRide(act);
      // stats driven by the checked toggles, placed into fixed field slots
      const fieldDefault = STAT_DEFS.filter(s => ['distance', 'total_elevation_gain', isCycF ? 'average_speed' : 'average_heartrate', 'average_watts', 'average_cadence', 'moving_time'].includes(s.key));
      const fieldStats = (selected.length ? selected : fieldDefault).slice(0, 6);
      const fieldSlots = [
        { x: P, y: Math.round(H * 0.12), a: 'left' },
        { x: W - P, y: Math.round(H * 0.12), a: 'right' },
        { x: P, y: Math.round(H * 0.50), a: 'left' },
        { x: P, y: Math.round(H * 0.76), a: 'left' },
        { x: W / 2, y: Math.round(H * 0.76), a: 'center' },
        { x: W - P, y: Math.round(H * 0.76), a: 'right' },
      ];

      // route — large, right half, slightly offset up
      if (polyline && polyline.length > 1 && !hideRoute) {
        const rX = Math.round(W * 0.30), rY = Math.round(H * 0.14), rW = Math.round(W * 0.64), rH = Math.round(H * 0.56);
        ctx.shadowColor = withAlpha(sc.accent, 0x59); ctx.shadowBlur = Math.round(16 * S);
        ctx.globalAlpha = 0.95;
        drawRoute(ctx, polyline, rX, rY, rW, rH, sc.accent, Math.round(5 * S));
        ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      }

      // place the checked stats into the field slots
      fieldStats.forEach((s, i) => {
        const slot = fieldSlots[i]; if (!slot) return;
        const { num, unit } = statVal(s, act);
        statBlock(s.label, num + (unit ? ' ' + unit : ''), slot.x, slot.y, slot.a);
      });

      // activity name + date — very bottom
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        let nfs = Math.round(30 * S); ctx.font = `700 ${nfs}px -apple-system,sans-serif`;
        while (nfs > 14 && ctx.measureText(nm).width > W - P * 2) { nfs--; ctx.font = `700 ${nfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.3px';
        ctx.fillText(nm, P, H - Math.round(80 * S));
      }
      if (!hideDate) {
        ctx.fillStyle = 'rgba(255,255,255,0.38)'; ctx.font = `400 ${Math.round(20 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0'; ctx.textAlign = 'left';
        ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, H - Math.round(48 * S));
      }
      if (!hideLogo) {
        // ctx.fillStyle = 'rgba(252,76,2,0.7)'; ctx.font = `900 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = Math.round(6 * S); ctx.letterSpacing = '0.08em'; ctx.textAlign = 'right';
        // ctx.fillText('STRAVA', W - P, H - Math.round(48 * S)); ctx.shadowBlur = 0;
      }
      break;
    }


    /* 20. BADGE WAVE — pill badges with inline waveform charts */
    case 'badgewave': {
      // ── background — scheme-derived ──
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }

      // ── header/title ──
      title(P, Math.round(120 * S), W - P * 2, 56);

      // ── badge grid ──
      const bpad = Math.round(28 * S),
        bh = Math.round(155 * S),
        bgap = Math.round(22 * S);
      const bw = (W - P * 2 - bgap) / 2;

      // Same real-stream mapping as Night Run — only stats with a real stream
      // get a waveform; everything else simply shows no chart (no fake data).
      const STAT_STREAM_MAP = {
        average_speed: 'velocity_smooth',
        max_speed: 'velocity_smooth',
        average_heartrate: 'heartrate',
        max_heartrate: 'heartrate',
        average_cadence: 'cadence',
        total_elevation_gain: 'altitude',
        // power stats graph the ride's 30-s power (story-ui.js fetchStreams)
        average_watts: 'watts_smooth', norm_power: 'watts_smooth', max_watts: 'watts_smooth',
        w_per_kg: 'watts_smooth', intensity: 'watts_smooth', tss: 'watts_smooth', kilojoules: 'watts_smooth',
      };

      selected.forEach((s, i) => {
        const col = i % 2, row = Math.floor(i / 2);
        const bx = P + col * (bw + bgap),
          by = Math.round(240 * S) + row * (bh + bgap);
        const r = Math.round(20 * S);

        // badge container
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, r);
        const badgeBg = i % 3 === 0
          ? (sc.card === 'transparent' ? 'rgba(255,255,255,0.06)' : withAlpha(sc.accent, 0x22))
          : (sc.card === 'transparent' ? 'rgba(255,255,255,0.08)' : withAlpha(sc.div, 0xCC));
        ctx.fillStyle = badgeBg;
        ctx.fill();
        ctx.strokeStyle = i % 3 === 0 ? withAlpha(sc.accent, 0x77) : (sc.card === 'transparent' ? 'rgba(255,255,255,0.15)' : sc.div);
        ctx.lineWidth = Math.round(1.5 * S);
        ctx.stroke();

        // icon
        const iconS2 = Math.round(26 * S);
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', bx + bpad, by + bh * 0.28, iconS2, i % 3 === 0 ? sc.accent : sc.icon);

        // label
        ctx.fillStyle = sc.muted;
        ctx.font = `700 ${Math.round(13 * S)}px -apple-system,sans-serif`;
        ctx.letterSpacing = '0.05em';
        ctx.textAlign = 'left';
        ctx.fillText(s.label.toUpperCase(), bx + bpad * 2.1, by + bh * 0.32);

        // value
        const { num, unit } = statVal(s, act);
        let vfs2 = Math.round(42 * S);
        ctx.font = `900 ${vfs2}px -apple-system,sans-serif`;
        const disp = num + (unit ? ' ' + unit : '');
        while (vfs2 > Math.round(20 * S) && ctx.measureText(disp).width > bw - bpad * 2.8) {
          vfs2 -= Math.max(1, Math.round(2 * S));
          ctx.font = `900 ${vfs2}px -apple-system,sans-serif`;
        }
        ctx.fillStyle = sc.text;
        ctx.letterSpacing = '-0.5px';
        ctx.fillText(disp, bx + bpad * 2.1, by + bh * 0.62);

        // inline real-stream waveform — same data source/approach as Night Run
        const streamKey = STAT_STREAM_MAP[s.key];
        const streamData = streamKey && currentStreams && currentStreams[streamKey] && currentStreams[streamKey].data;
        if (streamData && streamData.length > 1) {
          const waveH = Math.round(34 * S);
          const waveX = bx + bpad * 2.1;
          const waveW = bw - bpad * 2.1 - Math.round(12 * S);
          const waveY = by + bh - waveH - Math.round(16 * S);
          drawAreaChart(ctx, streamData, waveX, waveY, waveW, waveH, sc.accent, Math.round(2.5 * S));
          const dmax = Math.max(...streamData);
          if (streamKey === 'altitude' || streamKey === 'heartrate' || streamKey === 'watts_smooth') {
            ctx.fillStyle = sc.muted;
            ctx.font = `600 ${Math.round(9 * S)}px -apple-system,sans-serif`;
            ctx.textAlign = 'right';
            ctx.fillText(streamKey === 'altitude' ? '▲ ' + Math.round(elevVal(dmax)) + elevUnit() : streamKey === 'watts_smooth' ? '⚡ ' + Math.round(dmax) + ' W' : '♥ ' + Math.round(dmax),
              bx + bw - bpad * 0.8, waveY + waveH + Math.round(12 * S));
          }
        }
      });
      break;
    }

    /* 21. POSTER — editorial: faint route, big name + 3 stats */
    case 'poster': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      if (polyline && polyline.length > 1) { ctx.globalAlpha = 0.5; drawRoute(ctx, polyline, P, Math.round(110 * S), W - P * 2, Math.round(H * 0.46), sc.accent, Math.round(6 * S)); ctx.globalAlpha = 1; }
      let py = Math.round(H * 0.70);
      if (!hideDate) { ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.textAlign = 'left'; ctx.letterSpacing = '0.12em'; ctx.fillText(((act.type || 'ACTIVITY') + '  ·  ' + (act.start_date ? fmtDt(act.start_date) : '')).toUpperCase(), P, py); py += Math.round(18 * S); ctx.letterSpacing = '0'; }
      if (!hideTitle) { const nm = act.name || 'Activity'; const fs = fitText(nm, W - P * 2, 76, 800); ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-1px'; ctx.fillText(nm, P, py + fs); py += fs + Math.round(46 * S); ctx.letterSpacing = '0'; }
      const p3 = selected.slice(0, 3); const pcw = (W - P * 2) / Math.max(p3.length, 1);
      p3.forEach((s, i) => { const { num, unit } = statVal(s, act); const x = P + i * pcw;
        ctx.fillStyle = sc.muted; ctx.font = F(17, 600); ctx.textAlign = 'left'; ctx.letterSpacing = '0.05em'; ctx.fillText(s.label.toUpperCase(), x, py);
        ctx.fillStyle = sc.text; ctx.font = `800 ${Math.round(46 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '-1px'; ctx.fillText(num + (unit ? ' ' + unit : ''), x, py + Math.round(52 * S)); ctx.letterSpacing = '0'; });
      break;
    }

    /* 22. TICKET — boarding-pass style with perforation */
    case 'ticket': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      const cX = Math.round(64 * S), cW = W - cX * 2, cY = Math.round(150 * S), cH = H - cY * 2;
      ctx.fillStyle = isTransp ? 'rgba(20,20,22,0.5)' : (sc.card === 'transparent' ? '#141416' : sc.card);
      ctx.beginPath(); ctx.roundRect(cX, cY, cW, cH, Math.round(26 * S)); ctx.fill();
      const rH = Math.round(cH * 0.40);
      if (polyline && polyline.length > 1) drawRoute(ctx, polyline, cX + Math.round(44 * S), cY + Math.round(44 * S), cW - Math.round(88 * S), rH - Math.round(20 * S), sc.accent, Math.round(6 * S));
      const perfY = cY + rH;
      ctx.fillStyle = isTransp ? baseBg : baseBgDark;
      ctx.beginPath(); ctx.arc(cX, perfY, Math.round(20 * S), 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cX + cW, perfY, Math.round(20 * S), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = sc.div; ctx.lineWidth = Math.round(2 * S); ctx.setLineDash([Math.round(9 * S), Math.round(9 * S)]);
      ctx.beginPath(); ctx.moveTo(cX + Math.round(34 * S), perfY); ctx.lineTo(cX + cW - Math.round(34 * S), perfY); ctx.stroke(); ctx.setLineDash([]);
      let ty = perfY + Math.round(58 * S); const ix = cX + Math.round(44 * S);
      if (!hideTitle) { const nm = act.name || 'Activity'; fitText(nm, cW - Math.round(88 * S), 38, 800); ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.5px'; ctx.fillText(nm, ix, ty); ty += Math.round(16 * S); ctx.letterSpacing = '0'; }
      if (!hideDate) { ctx.fillStyle = sc.muted; ctx.font = F(20, 400); ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), ix, ty + Math.round(22 * S)); ty += Math.round(40 * S); }
      const t4 = selected.slice(0, 4); const tcw = (cW - Math.round(88 * S)) / Math.max(t4.length, 1);
      t4.forEach((s, i) => { const { num, unit } = statVal(s, act); const x = ix + i * tcw;
        ctx.fillStyle = sc.accent; ctx.font = F(12, 700); ctx.textAlign = 'left'; ctx.letterSpacing = '0.06em'; ctx.fillText(s.label.toUpperCase(), x, ty + Math.round(34 * S));
        let vf = Math.round(32 * S); ctx.font = `800 ${vf}px -apple-system,sans-serif`; const disp = num + (unit ? ' ' + unit : '');
        while (vf > Math.round(14 * S) && ctx.measureText(disp).width > tcw * 0.92) { vf--; ctx.font = `800 ${vf}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.5px'; ctx.fillText(disp, x, ty + Math.round(72 * S)); ctx.letterSpacing = '0'; });
      break;
    }

    /* 23. CORNERS — route centred, a stat in each corner */
    case 'corners': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      if (!hideTitle) { const nm = act.name || 'Activity'; fitText(nm, W - P * 2, 40, 700); ctx.fillStyle = sc.text; ctx.textAlign = 'center'; ctx.letterSpacing = '-0.5px'; ctx.fillText(nm, W / 2, Math.round(110 * S)); ctx.letterSpacing = '0'; }
      if (!hideDate) { ctx.fillStyle = sc.muted; ctx.font = F(22, 400); ctx.textAlign = 'center'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), W / 2, Math.round(148 * S)); }
      if (polyline && polyline.length > 1) drawRoute(ctx, polyline, Math.round(W * 0.18), Math.round(H * 0.32), Math.round(W * 0.64), Math.round(H * 0.36), sc.accent, Math.round(6 * S));
      const f4 = selected.slice(0, 4);
      const cpos = [[P, Math.round(H * 0.30), 'left'], [W - P, Math.round(H * 0.30), 'right'], [P, Math.round(H * 0.74), 'left'], [W - P, Math.round(H * 0.74), 'right']];
      f4.forEach((s, i) => { const { num, unit } = statVal(s, act); const [x, y, al] = cpos[i]; ctx.textAlign = al;
        ctx.fillStyle = sc.muted; ctx.font = F(16, 600); ctx.letterSpacing = '0.05em'; ctx.fillText(s.label.toUpperCase(), x, y);
        ctx.fillStyle = sc.text; ctx.font = `800 ${Math.round(40 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '-1px'; ctx.fillText(num + (unit ? ' ' + unit : ''), x, y + Math.round(44 * S)); ctx.letterSpacing = '0'; });
      break;
    }

    /* 24. BANDS — one full-width band per stat */
    case 'bands': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      title(P, Math.round(110 * S), W - P * 2, 52);
      const by0 = Math.round(220 * S), avail = H - by0 - Math.round(40 * S);
      const bn = Math.max(selected.length, 1), bh = Math.min(Math.round(150 * S), avail / bn);
      selected.forEach((s, i) => { const { num, unit } = statVal(s, act); const y = by0 + i * bh;
        if (i % 2 === 0) { ctx.fillStyle = withAlpha(sc.text, 0x0d); ctx.fillRect(P, y, W - P * 2, bh - Math.round(8 * S)); }
        drawIcon(ctx, STAT_ICONS[s.key] || 'time', P + Math.round(40 * S), y + bh / 2 - Math.round(4 * S), Math.round(34 * S), sc.accent);
        ctx.fillStyle = sc.muted; ctx.font = F(20, 600); ctx.textAlign = 'left'; ctx.letterSpacing = '0.04em'; ctx.fillText(s.label.toUpperCase(), P + Math.round(90 * S), y + bh / 2 + Math.round(7 * S));
        ctx.fillStyle = sc.text; ctx.font = `800 ${Math.round(48 * S)}px -apple-system,sans-serif`; ctx.textAlign = 'right'; ctx.letterSpacing = '-1px'; ctx.fillText(num + (unit ? ' ' + unit : ''), W - P - Math.round(20 * S), y + bh / 2 + Math.round(16 * S)); ctx.letterSpacing = '0'; });
      break;
    }

    /* 25. BIG STAT — one giant hero number + small row */
    case 'bigstat': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      if (!hideTitle) { const nm = act.name || 'Activity'; fitText(nm, W - P * 2, 40, 700); ctx.fillStyle = sc.text; ctx.textAlign = 'center'; ctx.letterSpacing = '-0.5px'; ctx.fillText(nm, W / 2, Math.round(120 * S)); ctx.letterSpacing = '0'; }
      if (!hideDate) { ctx.fillStyle = sc.muted; ctx.font = F(22, 400); ctx.textAlign = 'center'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), W / 2, Math.round(158 * S)); }
      if (selected.length) {
        const s0 = selected[0]; const { num, unit } = statVal(s0, act); const hy = Math.round(H * 0.40);
        ctx.fillStyle = sc.accent; ctx.font = F(30, 700); ctx.textAlign = 'center'; ctx.letterSpacing = '0.1em'; ctx.fillText(s0.label.toUpperCase(), W / 2, hy);
        fitText(num, W - P * 2, 240, 900); ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em'; ctx.textAlign = 'center'; ctx.fillText(num, W / 2, hy + Math.round(180 * S)); ctx.letterSpacing = '0';
        if (unit) { ctx.fillStyle = sc.muted; ctx.font = F(44, 500); ctx.fillText(unit, W / 2, hy + Math.round(248 * S)); }
        const rest = selected.slice(1, 4);
        if (rest.length) { const cw = (W - P * 2) / rest.length; rest.forEach((s, i) => { const { num: n2, unit: u2 } = statVal(s, act); const x = P + i * cw + cw / 2;
          ctx.fillStyle = sc.muted; ctx.font = F(15, 600); ctx.textAlign = 'center'; ctx.letterSpacing = '0.05em'; ctx.fillText(s.label.toUpperCase(), x, H - Math.round(150 * S));
          ctx.fillStyle = sc.text; ctx.font = `800 ${Math.round(38 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '-0.5px'; ctx.fillText(n2 + (u2 ? ' ' + u2 : ''), x, H - Math.round(100 * S)); ctx.letterSpacing = '0'; }); }
      }
      break;
    }

    /* 26. FRAME — gallery poster: inset keyline, centred title, route & stat strip */
    case 'frame': {
      if (!skipBg && sc.card !== 'transparent') { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const m = Math.round(54 * S), m2 = m + Math.round(18 * S);
      ctx.strokeStyle = withAlpha(sc.text, 60); ctx.lineWidth = Math.max(1, Math.round(2 * S));
      ctx.strokeRect(m, m, W - m * 2, H - m * 2);
      // centred title + date
      let yc = Math.round(196 * S);
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        fitText(nm, W - m2 * 2, 56, 700);
        ctx.fillStyle = sc.text; ctx.textAlign = 'center'; ctx.letterSpacing = '-0.5px';
        ctx.fillText(nm, W / 2, yc); ctx.letterSpacing = '0px';
      }
      if (!hideDate) {
        ctx.fillStyle = sc.accent; ctx.font = F(22, 600); ctx.textAlign = 'center'; ctx.letterSpacing = '0.14em';
        ctx.fillText(((act.start_date ? fmtDt(act.start_date) : '') + '  ·  ' + (act.type || '')).toUpperCase(), W / 2, yc + Math.round(46 * S));
        ctx.letterSpacing = '0px';
      }
      // centred route
      if (!hideRoute && polyline && polyline.length > 1) {
        const rTop = Math.round(330 * S), rH = Math.round(960 * S), rx = m2 + Math.round(40 * S);
        drawRoute(ctx, polyline, rx, rTop, W - rx * 2, rH, sc.accent, Math.round(6 * S));
      }
      // centred stat strip (up to 4) with thin dividers
      const fcs = selected.slice(0, 4);
      if (fcs.length) {
        const stripY = Math.round(1500 * S), cW = (W - m2 * 2) / fcs.length;
        fcs.forEach((s, i) => {
          const cx = m2 + i * cW + cW / 2;
          const { num, unit } = statVal(s, act), disp = num + (unit ? ' ' + unit : '');
          if (i > 0) { ctx.fillStyle = withAlpha(sc.text, 40); ctx.fillRect(m2 + i * cW, stripY - Math.round(8 * S), Math.max(1, Math.round(1 * S)), Math.round(124 * S)); }
          ctx.fillStyle = sc.muted; ctx.font = F(17, 600); ctx.textAlign = 'center'; ctx.letterSpacing = '0.06em';
          ctx.fillText(s.label.toUpperCase(), cx, stripY + Math.round(28 * S));
          let vfs = Math.round(50 * S); ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
          while (vfs > Math.round(18 * S) && ctx.measureText(disp).width > cW * 0.86) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
          ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.5px'; ctx.fillText(disp, cx, stripY + Math.round(96 * S));
          ctx.letterSpacing = '0px';
        });
      }
      if (!hideLogo) {
        ctx.fillStyle = withAlpha(sc.text, 150); ctx.font = F(20, 800); ctx.textAlign = 'center'; ctx.letterSpacing = '0.1em';
        ctx.fillText('ASCENT', W / 2, H - m - Math.round(30 * S)); ctx.letterSpacing = '0px';
      }
      break;
    }

    /* 27. PACE — route as full-bleed art, bottom scrim, title + stat row */
    case 'pace': {
      // transparent scheme stays see-through (no solid fill, no scrim); opaque
      // schemes get a dark backdrop + bottom scrim for legible white text
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      if (!hideRoute && polyline && polyline.length > 1) {
        drawRoute(ctx, polyline, Math.round(60 * S), Math.round(150 * S), W - Math.round(120 * S), Math.round(1120 * S), sc.accent, Math.round(7 * S));
      }
      if (!skipBg && !isTransp) {
        const g = ctx.createLinearGradient(0, H * 0.46, 0, H);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.86)');
        ctx.fillStyle = g; ctx.fillRect(0, Math.round(H * 0.46), W, Math.round(H * 0.54));
      }
      let by = Math.round(1500 * S);
      if (!hideDate) {
        ctx.fillStyle = sc.accent; ctx.font = F(24, 700); ctx.textAlign = 'left'; ctx.letterSpacing = '0.12em';
        ctx.fillText((act.type || 'ACTIVITY').toUpperCase() + '  ·  ' + (act.start_date ? fmtDt(act.start_date).toUpperCase() : ''), P, by);
        ctx.letterSpacing = '0px';
      }
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        fitText(nm, W - P * 2, 64, 800);
        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.letterSpacing = '-1px';
        ctx.fillText(nm, P, by + Math.round(72 * S)); ctx.letterSpacing = '0px';
      }
      const pcs = selected.slice(0, 3);
      if (pcs.length) {
        const stripY = Math.round(1668 * S), cW = (W - P * 2) / pcs.length;
        pcs.forEach((s, i) => {
          const cx = P + i * cW;
          const { num, unit } = statVal(s, act), disp = num + (unit ? ' ' + unit : '');
          ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = F(17, 600); ctx.textAlign = 'left'; ctx.letterSpacing = '0.05em';
          ctx.fillText(s.label.toUpperCase(), cx, stripY);
          let vfs = Math.round(46 * S); ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
          while (vfs > Math.round(18 * S) && ctx.measureText(disp).width > cW * 0.92) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
          ctx.fillStyle = '#ffffff'; ctx.letterSpacing = '-0.5px'; ctx.fillText(disp, cx, stripY + Math.round(58 * S));
          ctx.letterSpacing = '0px';
        });
      }
      if (!hideLogo) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = F(19, 800); ctx.textAlign = 'right'; ctx.letterSpacing = '0.08em';
        ctx.fillText('ASCENT', W - P, H - Math.round(44 * S)); ctx.letterSpacing = '0px';
      }
      break;
    }

    /* 28. COLUMN — narrow centred column: title, route, divided stat list */
    case 'column': {
      if (!skipBg && sc.card !== 'transparent') { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const colW = Math.round(W * 0.72), colX = Math.round((W - colW) / 2);
      let yc = Math.round(176 * S);
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        fitText(nm, colW, 52, 700);
        ctx.fillStyle = sc.text; ctx.textAlign = 'center'; ctx.letterSpacing = '-0.5px';
        ctx.fillText(nm, W / 2, yc); ctx.letterSpacing = '0px'; yc += Math.round(46 * S);
      }
      if (!hideDate) {
        ctx.fillStyle = sc.muted; ctx.font = F(24, 400); ctx.textAlign = 'center'; ctx.letterSpacing = '0';
        ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), W / 2, yc); yc += Math.round(28 * S);
      }
      let routeBottom = yc;
      if (!hideRoute && polyline && polyline.length > 1) {
        const rH = Math.round(560 * S);
        drawRoute(ctx, polyline, colX, yc + Math.round(24 * S), colW, rH, sc.accent, Math.round(6 * S));
        routeBottom = yc + Math.round(24 * S) + rH;
      }
      if (selected.length) {
        const listY = routeBottom + Math.round(44 * S);
        const avail = H - listY - Math.round(120 * S);
        const rH = Math.min(Math.round(150 * S), avail / selected.length);
        selected.forEach((s, i) => {
          const { num, unit } = statVal(s, act), disp = num + (unit ? ' ' + unit : '');
          const ry = listY + i * rH, baseY = ry + rH * 0.62;
          ctx.strokeStyle = withAlpha(sc.text, 30); ctx.lineWidth = Math.max(1, Math.round(1 * S));
          ctx.beginPath(); ctx.moveTo(colX, ry); ctx.lineTo(colX + colW, ry); ctx.stroke();
          ctx.fillStyle = sc.muted; ctx.font = F(22, 600); ctx.textAlign = 'left'; ctx.letterSpacing = '0.04em';
          ctx.fillText(s.label.toUpperCase(), colX, baseY);
          let vfs = Math.round(44 * S); ctx.font = `800 ${vfs}px -apple-system,sans-serif`;
          while (vfs > Math.round(18 * S) && ctx.measureText(disp).width > colW * 0.5) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `800 ${vfs}px -apple-system,sans-serif`; }
          ctx.fillStyle = sc.text; ctx.textAlign = 'right'; ctx.letterSpacing = '-0.5px';
          ctx.fillText(disp, colX + colW, baseY); ctx.letterSpacing = '0px';
        });
      }
      if (!hideLogo) {
        ctx.fillStyle = withAlpha(sc.text, 140); ctx.font = F(20, 800); ctx.textAlign = 'center'; ctx.letterSpacing = '0.1em';
        ctx.fillText('ASCENT', W / 2, H - Math.round(56 * S)); ctx.letterSpacing = '0px';
      }
      break;
    }

    /* 29. SKY — photo-forward: hairline route across the frame, light centred
       stat stack (small label over big thin value), sport name off to the side */
    case 'sky': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = Math.round(12 * S);
      if (!hideRoute && polyline && polyline.length > 1) {
        drawRoute(ctx, polyline, Math.round(W * 0.05), Math.round(H * 0.16), Math.round(W * 0.90), Math.round(H * 0.62), withAlpha(sc.text, 200), Math.max(1, Math.round(3 * S)), true);
      }
      const sky = selected.slice(0, 4);
      const rowH = Math.round(180 * S);
      const y0 = Math.round(H * 0.44) - (sky.length * rowH) / 2;
      const cx = Math.round(W * 0.46);
      sky.forEach((s, i) => {
        // "47.61 km" → "47.61KM", but "1h 56m" → "1H 56M": drop the space before
        // a unit, keep it between two number groups
        const { num, unit } = statVal(s, act);
        const disp = (num + (unit ? (/^\d/.test(unit) ? ' ' : '') + unit : '')).toUpperCase();
        const ly = y0 + i * rowH + Math.round(34 * S);
        ctx.fillStyle = withAlpha(sc.text, 190); ctx.font = F(26, 400); ctx.textAlign = 'center'; ctx.letterSpacing = '0.02em';
        ctx.fillText(s.label, cx, ly);
        let vfs = Math.round(84 * S); ctx.font = `300 ${vfs}px -apple-system,sans-serif`;
        while (vfs > Math.round(24 * S) && ctx.measureText(disp).width > W * 0.5) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `300 ${vfs}px -apple-system,sans-serif`; }
        ctx.fillStyle = sc.text; ctx.letterSpacing = '0px';
        ctx.fillText(disp, cx, ly + Math.round(78 * S));
      });
      ctx.fillStyle = withAlpha(sc.text, 230); ctx.font = F(38, 400); ctx.textAlign = 'left'; ctx.letterSpacing = '0.14em';
      ctx.fillText((act.type || 'ACTIVITY').toUpperCase(), Math.round(W * 0.76), Math.round(H * 0.44));
      ctx.letterSpacing = '0px';
      // small 2×2 cross-cluster accent on the left, balancing the sport name
      {
        const acx = Math.round(W * 0.14), acy = Math.round(H * 0.435);
        const gap = Math.round(22 * S), arm = Math.round(7 * S);
        ctx.strokeStyle = withAlpha(sc.text, 230); ctx.lineWidth = Math.max(1, Math.round(3 * S)); ctx.lineCap = 'round';
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([dx, dy]) => {
          const px = acx + dx * gap / 2, py = acy + dy * gap / 2;
          ctx.beginPath(); ctx.moveTo(px - arm, py); ctx.lineTo(px + arm, py);
          ctx.moveTo(px, py - arm); ctx.lineTo(px, py + arm); ctx.stroke();
        });
      }
      // small typewriter-style caption under the stack, like the reference's "Day 2"
      let sy = y0 + sky.length * rowH + Math.round(40 * S);
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        let tfs = Math.round(32 * S); ctx.font = `500 ${tfs}px ui-monospace,Menlo,Consolas,monospace`;
        while (tfs > Math.round(16 * S) && ctx.measureText(nm).width > W * 0.8) { tfs -= Math.max(1, Math.round(2 * S)); ctx.font = `500 ${tfs}px ui-monospace,Menlo,Consolas,monospace`; }
        ctx.fillStyle = sc.text; ctx.textAlign = 'center'; ctx.letterSpacing = '0.1em';
        ctx.fillText(nm, cx, sy); ctx.letterSpacing = '0px'; sy += Math.round(46 * S);
      }
      if (!hideDate) {
        ctx.fillStyle = withAlpha(sc.text, 180); ctx.font = `400 ${Math.round(24 * S)}px ui-monospace,Menlo,Consolas,monospace`; ctx.textAlign = 'center'; ctx.letterSpacing = '0.1em';
        ctx.fillText(act.start_date ? fmtDt(act.start_date) : '', cx, sy); ctx.letterSpacing = '0px';
      }
      if (!hideLogo) {
        ctx.fillStyle = withAlpha(sc.text, 150); ctx.font = F(20, 700); ctx.textAlign = 'center'; ctx.letterSpacing = '0.12em';
        ctx.fillText('ASCENT', W / 2, H - Math.round(56 * S)); ctx.letterSpacing = '0px';
      }
      ctx.restore();
      break;
    }

    /* 30. OUTLINE — big haloed route outline over the photo, quiet stat row along
       the bottom edge */
    case 'outline': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      if (!hideRoute && polyline && polyline.length > 1) {
        const rx = Math.round(W * 0.12), ry = Math.round(H * 0.10), rw = Math.round(W * 0.76), rh = Math.round(H * 0.60);
        // hollow trace: stroke the path fat, then punch a slightly thinner stroke
        // out of it, leaving only the silhouette's two edges. Done offscreen so
        // the erase doesn't cut through the photo behind it.
        const thick = Math.max(6, Math.round(26 * S)), edge = Math.max(1, Math.round(3 * S));
        const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
        const tctx = tmp.getContext('2d');
        drawRoute(tctx, polyline, rx, ry, rw, rh, sc.text, thick, true);
        tctx.globalCompositeOperation = 'destination-out';
        drawRoute(tctx, polyline, rx, ry, rw, rh, '#000', thick - edge * 2, true);
        ctx.drawImage(tmp, 0, 0);
      }
      let oy = Math.round(H * 0.80);
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        fitText(nm, W - P * 2, 44, 600);
        ctx.fillStyle = sc.text; ctx.textAlign = 'center'; ctx.letterSpacing = '0.02em';
        ctx.fillText(nm, W / 2, oy); ctx.letterSpacing = '0px'; oy += Math.round(44 * S);
      }
      if (!hideDate) {
        ctx.fillStyle = withAlpha(sc.text, 170); ctx.font = F(24, 400); ctx.textAlign = 'center'; ctx.letterSpacing = '0.04em';
        ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), W / 2, oy); ctx.letterSpacing = '0px';
      }
      const ocs = selected.slice(0, 3);
      if (ocs.length) {
        const rowY = Math.round(H * 0.90), cW = (W - P * 2) / ocs.length;
        ocs.forEach((s, i) => {
          const ccx = P + i * cW + cW / 2;
          const { num, unit } = statVal(s, act), disp = num + (unit ? ' ' + unit : '');
          ctx.fillStyle = withAlpha(sc.text, 170); ctx.font = F(22, 400); ctx.textAlign = 'center'; ctx.letterSpacing = '0.02em';
          ctx.fillText(s.label, ccx, rowY);
          let vfs = Math.round(42 * S); ctx.font = `600 ${vfs}px -apple-system,sans-serif`;
          while (vfs > Math.round(18 * S) && ctx.measureText(disp).width > cW * 0.9) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `600 ${vfs}px -apple-system,sans-serif`; }
          ctx.fillStyle = sc.text; ctx.letterSpacing = '0px';
          ctx.fillText(disp, ccx, rowY + Math.round(52 * S));
        });
      }
      if (!hideLogo) {
        ctx.fillStyle = withAlpha(sc.text, 130); ctx.font = F(18, 700); ctx.textAlign = 'center'; ctx.letterSpacing = '0.12em';
        ctx.fillText('ASCENT', W / 2, H - Math.round(34 * S)); ctx.letterSpacing = '0px';
      }
      break;
    }

    /* 31. STREET — streetwear zine: checker strips, wireframe globe, crosshair,
       doubled display type, spec-sheet stat grid, hazard tape, barcode */
    case 'street': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const ink = sc.text, acc = sc.accent;
      const inv = isLightCard ? '#ffffff' : '#0a0a0a'; // text colour inside solid-ink boxes
      const lw = Math.max(1, Math.round(3 * S));
      const MONO = sz => `600 ${Math.round(sz * S)}px ui-monospace,Menlo,Consolas,monospace`;

      swChecker(ctx, 0, Math.round(28 * S) - DY, W, Math.round(40 * S), ink);   // stays on the canvas's top edge
      swChecker(ctx, 0, H - Math.round(68 * S), W, Math.round(40 * S), ink);

      // header row: globe · boxed wordmark · crosshair
      const hy = Math.round(210 * S);
      swGlobe(ctx, Math.round(150 * S), hy, Math.round(60 * S), ink, lw);
      swCrosshair(ctx, W - Math.round(150 * S), hy, Math.round(52 * S), acc, lw);
      if (!hideLogo) {
        const bw = Math.round(400 * S), bh = Math.round(66 * S);
        ctx.fillStyle = ink; ctx.fillRect((W - bw) / 2, hy - bh / 2, bw, bh);
        ctx.fillStyle = inv; ctx.font = MONO(26); ctx.textAlign = 'center'; ctx.letterSpacing = '0.22em';
        ctx.fillText('ASCENT WORLDWIDE', W / 2, hy + Math.round(9 * S)); ctx.letterSpacing = '0px';
      }

      // doubled display type: solid word + hollow echo underneath
      const word = (act.type || 'ACTIVITY').toUpperCase();
      let wfs = Math.round(170 * S); ctx.font = `900 ${wfs}px -apple-system,sans-serif`;
      while (wfs > Math.round(30 * S) && ctx.measureText(word).width > W - P * 2) { wfs -= Math.max(1, Math.round(2 * S)); ctx.font = `900 ${wfs}px -apple-system,sans-serif`; }
      const wy = Math.round(330 * S) + wfs;
      ctx.textAlign = 'center'; ctx.letterSpacing = '-2px';
      ctx.fillStyle = ink; ctx.fillText(word, W / 2, wy);
      ctx.strokeStyle = withAlpha(ink, 200); ctx.lineWidth = Math.max(1, Math.round(2.5 * S));
      ctx.strokeText(word, W / 2, wy + Math.round(wfs * 0.86));
      ctx.letterSpacing = '0px';
      swSparkle(ctx, Math.round(120 * S), wy - wfs * 0.5, Math.round(20 * S), acc);
      swSparkle(ctx, W - Math.round(110 * S), wy + wfs * 0.55, Math.round(26 * S), acc);
      swSparkle(ctx, W - Math.round(160 * S), wy + wfs * 0.85, Math.round(14 * S), acc);

      let yc = wy + Math.round(wfs * 0.86) + Math.round(70 * S);
      if (!hideTitle) {
        const nm = act.name || 'Activity';
        const tfs = fitText(nm, W * 0.8, 42, 800);
        ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.letterSpacing = '0.02em';
        ctx.fillText(nm, W / 2, yc); ctx.letterSpacing = '0px'; yc += Math.round(48 * S);
      }
      if (!hideDate) {
        ctx.fillStyle = withAlpha(ink, 180); ctx.font = MONO(22); ctx.textAlign = 'center'; ctx.letterSpacing = '0.18em';
        ctx.fillText('* ' + (act.start_date ? fmtDt(act.start_date).toUpperCase() : '') + ' *', W / 2, yc); ctx.letterSpacing = '0px'; yc += Math.round(30 * S);
      }

      // route in a bordered spec box with tick corners
      if (!hideRoute && polyline && polyline.length > 1) {
        const fx = P, fw = W - P * 2, fh = Math.round(470 * S);
        ctx.strokeStyle = withAlpha(ink, 140); ctx.lineWidth = Math.max(1, Math.round(2 * S));
        ctx.strokeRect(fx, yc, fw, fh);
        const tk = Math.round(18 * S);
        ctx.strokeStyle = ink; ctx.lineWidth = lw;
        [[fx, yc], [fx + fw, yc], [fx, yc + fh], [fx + fw, yc + fh]].forEach(([cx2, cy2]) => {
          ctx.beginPath(); ctx.moveTo(cx2 - tk, cy2); ctx.lineTo(cx2 + tk, cy2);
          ctx.moveTo(cx2, cy2 - tk); ctx.lineTo(cx2, cy2 + tk); ctx.stroke();
        });
        drawRoute(ctx, polyline, fx + Math.round(20 * S), yc + Math.round(20 * S), fw - Math.round(40 * S), fh - Math.round(40 * S), acc, Math.round(5 * S));
        yc += fh + Math.round(50 * S);
      } else { yc += Math.round(20 * S); }

      // spec-sheet stat grid: 2 cols, bordered cells, mono label + heavy value
      const sts = selected.slice(0, 6);
      if (sts.length) {
        const COLS = Math.min(2, sts.length), ROWS = Math.ceil(sts.length / COLS);
        const gw = W - P * 2, cW = gw / COLS, cH = Math.round(118 * S);
        ctx.strokeStyle = withAlpha(ink, 140); ctx.lineWidth = Math.max(1, Math.round(2 * S));
        ctx.strokeRect(P, yc, gw, cH * ROWS);
        for (let i = 1; i < ROWS; i++) { ctx.beginPath(); ctx.moveTo(P, yc + i * cH); ctx.lineTo(P + gw, yc + i * cH); ctx.stroke(); }
        for (let i = 1; i < COLS; i++) { ctx.beginPath(); ctx.moveTo(P + i * cW, yc); ctx.lineTo(P + i * cW, yc + cH * ROWS); ctx.stroke(); }
        sts.forEach((s, i) => {
          const cx2 = P + (i % COLS) * cW + Math.round(28 * S), cy2 = yc + Math.floor(i / COLS) * cH;
          const { num, unit } = statVal(s, act), disp = num + (unit ? ' ' + unit : '');
          ctx.fillStyle = withAlpha(ink, 170); ctx.font = MONO(19); ctx.textAlign = 'left'; ctx.letterSpacing = '0.14em';
          ctx.fillText(s.label.toUpperCase(), cx2, cy2 + Math.round(40 * S)); ctx.letterSpacing = '0px';
          let vfs = Math.round(46 * S); ctx.font = `900 ${vfs}px -apple-system,sans-serif`;
          while (vfs > Math.round(18 * S) && ctx.measureText(disp).width > cW - Math.round(56 * S)) { vfs -= Math.max(1, Math.round(2 * S)); ctx.font = `900 ${vfs}px -apple-system,sans-serif`; }
          ctx.fillStyle = ink; ctx.fillText(disp, cx2, cy2 + Math.round(94 * S));
        });
        yc += cH * ROWS + Math.round(44 * S);
      }

      swHazard(ctx, P, yc, W - P * 2, Math.round(26 * S), withAlpha(ink, 220));
      yc += Math.round(70 * S);

      // bottom band: barcode · chevrons · LIMITED box
      const by2 = Math.min(yc + Math.round(30 * S), H - Math.round(170 * S));
      if (!hideLogo) {
        swBarcode(ctx, P, by2, Math.round(230 * S), Math.round(58 * S), ink);
        const lbw = Math.round(230 * S), lbh = Math.round(58 * S);
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1, Math.round(2.5 * S));
        ctx.strokeRect(W - P - lbw, by2, lbw, lbh);
        ctx.fillStyle = ink; ctx.font = MONO(20); ctx.textAlign = 'center'; ctx.letterSpacing = '0.2em';
        ctx.fillText('LIMITED', W - P - lbw / 2, by2 + lbh * 0.62); ctx.letterSpacing = '0px';
      }
      swChevrons(ctx, W / 2 - Math.round(90 * S), by2 + Math.round(29 * S), 5, Math.round(34 * S), acc, lw);
      break;
    }


    /* SPLITS — per-kilometre (or per-mile) breakdown of the activity.
       Strava returns these on the DETAILED activity, which the story modal
       already fetches, so this costs no extra API call. Few splits get a
       labelled row each; a long ride gets a column chart instead, because 100
       labelled rows would be unreadable at 1080x1920. */
    case 'splits': {
      if (sc.card !== 'transparent') { ctx.fillStyle = sc.card; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);

      // Prefer miles when the dashboard is in imperial and Strava sent them.
      const rawSplits = (useImperial && Array.isArray(act.splits_standard) && act.splits_standard.length)
        ? act.splits_standard
        : (Array.isArray(act.splits_metric) ? act.splits_metric : []);
      const sp = rawSplits.filter(s => s && (s.moving_time || s.elapsed_time) > 0);

      if (!sp.length) {
        ctx.fillStyle = sc.muted; ctx.textAlign = 'center'; ctx.font = F(26, 500); ctx.letterSpacing = '0';
        ctx.fillText('No split data for this activity', W / 2, CH_B);
        rewindStats(ST_Y); ctx.textAlign = 'left';
        break;
      }

      const running = typeof isRun === 'function' && isRun(act);
      const secsOf = s => s.moving_time || s.elapsed_time || 0;
      const spdOf = s => s.average_speed || ((s.distance || 0) / (secsOf(s) || 1));
      const unitLbl = useImperial ? 'MILE' : 'KM';
      // fmtT() rounds to whole minutes, which flattens every split to "4m" —
      // splits need mm:ss (or h:mm:ss on a very slow one).
      const clock = t => {
        t = Math.round(t);
        const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s2 = t % 60;
        const pad = n => (n < 10 ? '0' : '') + n;
        return h ? `${h}:${pad(m)}:${pad(s2)}` : `${m}:${pad(s2)}`;
      };
      // On a 1 km split the duration IS the pace, so runs don't repeat it —
      // rides get their average speed alongside instead.
      const perfLabel = s => running ? '' : (kmh(spdOf(s)) + ' ' + speedUnit());

      const speeds = sp.map(spdOf);
      const fastest = Math.max.apply(null, speeds), slowest = Math.min.apply(null, speeds);
      const span = Math.max(fastest - slowest, 0.0001), bestIdx = speeds.indexOf(fastest), worstIdx = speeds.indexOf(slowest);
      // headline: the fastest split; the slowest goes in the line under it
      y += Math.round(40 * S);
      ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText('FASTEST ' + unitLbl, P, y); ctx.letterSpacing = '0px';
      const hv = running ? clock(secsOf(sp[bestIdx])) : kmh(fastest), hu = running ? '' : speedUnit();
      const hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`; ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em';
      ctx.fillText(hv, P - Math.round(6 * S), y + hs * 0.95); ctx.letterSpacing = '0px';
      if (hu) { const nw = ctx.measureText(hv).width; ctx.fillStyle = sc.muted; ctx.font = F(44, 600); ctx.fillText(hu, P + nw + Math.round(12 * S), y + hs * 0.95); }
      y += hs + Math.round(40 * S);
      ctx.fillStyle = sc.muted; ctx.font = F(24, 500);
      ctx.fillText(unitLbl.toLowerCase() + ' ' + (bestIdx + 1) + ' of ' + sp.length + ' · slowest ' + (running ? clock(secsOf(sp[worstIdx])) : perfLabel(sp[worstIdx])) + ' (' + unitLbl.toLowerCase() + ' ' + (worstIdx + 1) + ')', P, y);
      // one column per split in the bottom chart band
      const cTop = Math.max(y + Math.round(80 * S), CH_T), cBot = CH_B, cH = cBot - cTop - (sp.length <= 12 ? Math.round(34 * S) : 0);
      const gap = sp.length > 40 ? Math.max(1, Math.round(2 * S)) : Math.round(6 * S), cw = (W - P * 2 - gap * (sp.length - 1)) / sp.length;
      sp.forEach((s2, i) => { const frac = 0.18 + 0.82 * ((spdOf(s2) - slowest) / span), bh = Math.max(Math.round(4 * S), cH * frac), x = P + i * (cw + gap);
        ctx.fillStyle = i === bestIdx ? sc.accent : i === worstIdx ? withAlpha(sc.text, 0x40) : withAlpha(sc.text, 0x90);
        ctx.beginPath(); ctx.roundRect(x, cBot - bh, Math.max(1, cw), bh, Math.min(Math.round(6 * S), cw / 2)); ctx.fill();
        if (sp.length <= 12) { ctx.fillStyle = i === bestIdx ? sc.accent : sc.text; ctx.font = F(20, 800); ctx.textAlign = 'center';
          ctx.fillText(running ? clock(secsOf(s2)) : kmh(spdOf(s2)), x + cw / 2, cBot - bh - Math.round(10 * S)); } });
      ctx.fillStyle = sc.muted; ctx.font = F(18, 600); ctx.textAlign = 'left'; ctx.fillText('1', P, cBot + Math.round(28 * S));
      ctx.textAlign = 'right'; ctx.fillText(String(sp.length), W - P, cBot + Math.round(28 * S));
      rewindStats(ST_Y);
      ctx.textAlign = 'left';
      break;
    }



    /* ══ 2026-10 additions: photo-first, typographic, elevation, retro ══ */

    /* PHOTO — the photo is the card: a soft bottom scrim, route traced in white,
       name and a single quiet stat row. Without a photo it falls back to a deep
       accent-lit backdrop so the card still reads. */
    case 'photo': {
      if (!skipBg) {
        ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H);
        const glow = ctx.createRadialGradient(W * 0.75, H * 0.2, 0, W * 0.75, H * 0.2, W * 1.1);
        glow.addColorStop(0, withAlpha(sc.accent, 0x55)); glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
      }
      const scrim = ctx.createLinearGradient(0, H * 0.45, 0, H);
      scrim.addColorStop(0, 'rgba(0,0,0,0)'); scrim.addColorStop(1, 'rgba(0,0,0,0.78)');
      ctx.fillStyle = scrim; ctx.fillRect(0, H * 0.45, W, H * 0.55);
      if (polyline && polyline.length > 1) {
        const rs = Math.round(Math.min(W, H) * 0.30);
        ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = Math.round(16 * S); ctx.shadowOffsetY = Math.round(4 * S);
        drawRoute(ctx, polyline, W - P - rs, P, rs, rs, '#ffffff', Math.round(6 * S));
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      }
      const ph = selected.slice(0, 4);
      let by = H - P;
      if (ph.length) {
        const cw = (W - P * 2) / ph.length;
        ph.forEach((s, i) => { const { num, unit } = statVal(s, act); const x = P + i * cw;
          ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.font = F(17, 600); ctx.letterSpacing = '0.08em';
          ctx.fillText(s.label.toUpperCase(), x, by - Math.round(52 * S));
          let vf = Math.round(44 * S); const disp = num + (unit ? ' ' + unit : '');
          ctx.font = `700 ${vf}px -apple-system,sans-serif`;
          while (vf > Math.round(18 * S) && ctx.measureText(disp).width > cw * 0.92) { vf--; ctx.font = `700 ${vf}px -apple-system,sans-serif`; }
          ctx.fillStyle = '#ffffff'; ctx.letterSpacing = '-0.5px'; ctx.fillText(disp, x, by); ctx.letterSpacing = '0'; });
        by -= Math.round(118 * S);
      }
      if (!hideDate) { ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = F(24, 500); ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + '  ·  ' + (act.type || ''), P, by); by -= Math.round(30 * S); }
      if (!hideTitle) { const nm = act.name || 'Activity'; const fs = fitText(nm, W - P * 2, 84, 800); ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.03em'; ctx.fillText(nm, P, by - Math.round(fs * 0.12)); ctx.letterSpacing = '0'; }
      if (!hideLogo) { ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `800 ${Math.round(24 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', P, P + Math.round(24 * S)); ctx.letterSpacing = '0'; }
      break;
    }

    /* POLAROID — the photo (or the route) printed on an instant-film frame,
       slightly turned, with a handwritten-style caption and the stats beneath. */
    case 'polaroid': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      if (skipBg) {
        // blur the photo behind the print so the print itself carries the picture
        try { ctx.save(); ctx.filter = `blur(${Math.round(36 * S)}px) brightness(0.6)`;
          const iw = storyBgImage.naturalWidth, ih = storyBgImage.naturalHeight, k = Math.max(W / iw, H / ih) * 1.15;
          ctx.drawImage(storyBgImage, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k); ctx.restore(); } catch { ctx.restore(); }
      }
      const fw = Math.round(W * 0.78), photoS = fw - Math.round(64 * S);
      const capH = Math.round(Math.min(230 * S, H * 0.16));
      const fh = Math.round(32 * S) + photoS + capH;
      const fx = (W - fw) / 2, fy = Math.max(Math.round(70 * S), (H - fh) / 2 - Math.round((H > W * 1.4 ? 150 : 40) * S));
      ctx.save(); ctx.translate(W / 2, fy + fh / 2); ctx.rotate(-0.035); ctx.translate(-W / 2, -(fy + fh / 2));
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = Math.round(40 * S); ctx.shadowOffsetY = Math.round(18 * S);
      ctx.fillStyle = '#f7f5f0'; ctx.fillRect(fx, fy, fw, fh);
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      const px = fx + Math.round(32 * S), py = fy + Math.round(32 * S);
      ctx.save(); ctx.beginPath(); ctx.rect(px, py, photoS, photoS); ctx.clip();
      if (skipBg) {
        const iw = storyBgImage.naturalWidth, ih = storyBgImage.naturalHeight, k = Math.max(photoS / iw, photoS / ih);
        ctx.drawImage(storyBgImage, px + (photoS - iw * k) / 2, py + (photoS - ih * k) / 2, iw * k, ih * k);
      } else { ctx.fillStyle = '#1b1b1d'; ctx.fillRect(px, py, photoS, photoS); }
      ctx.restore();
      if (polyline && polyline.length > 1) {
        const rs = skipBg ? Math.round(photoS * 0.32) : Math.round(photoS * 0.78);
        const rx = skipBg ? px + photoS - rs - Math.round(24 * S) : px + (photoS - rs) / 2;
        const ry = skipBg ? py + Math.round(24 * S) : py + (photoS - rs) / 2;
        drawRoute(ctx, polyline, rx, ry, rs, rs, skipBg ? '#ffffff' : sc.accent, Math.round((skipBg ? 5 : 7) * S));
      }
      const cy = py + photoS + Math.round(30 * S);
      if (!hideTitle) { const nm = act.name || 'Activity'; let fs = Math.round(52 * S); ctx.font = `italic 600 ${fs}px Georgia,"Times New Roman",serif`;
        while (fs > Math.round(22 * S) && ctx.measureText(nm).width > photoS) { fs--; ctx.font = `italic 600 ${fs}px Georgia,"Times New Roman",serif`; }
        ctx.fillStyle = '#26221c'; ctx.textAlign = 'left'; ctx.fillText(nm, px, cy + fs); }
      const pl = selected.slice(0, 3).map(s => { const { num, unit } = statVal(s, act); return num + (unit ? ' ' + unit : ''); });
      ctx.fillStyle = '#6b6457'; ctx.font = F(26, 500); ctx.textAlign = 'left';
      const line = (hideDate ? '' : (act.start_date ? fmtDt(act.start_date) + '   ' : '')) + pl.join('  ·  ');
      ctx.fillText(line, px, cy + Math.round(104 * S));
      ctx.restore();
      if (!hideLogo) { ctx.textAlign = 'center'; ctx.fillStyle = withAlpha(isLightCard ? '#000000' : '#ffffff', 0x80); ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', W / 2, H - Math.round(64 * S)); ctx.letterSpacing = '0'; }
      break;
    }

    /* COVER — a magazine cover: the distance set huge in a serif display cut,
       the activity as the cover line, the other stats as small cover stories. */
    case 'cover': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const serif = (wt, sz) => `${wt} ${Math.round(sz)}px "Didot","Bodoni 72","Playfair Display",Georgia,serif`;
      if (!hideLogo) {
        ctx.textAlign = 'left'; ctx.fillStyle = sc.text; ctx.font = serif('700', 120 * S); ctx.letterSpacing = '-0.02em';
        ctx.fillText('Ascent', P, P + Math.round(92 * S)); ctx.letterSpacing = '0';
      }
      if (!hideDate) { ctx.textAlign = 'right'; ctx.fillStyle = sc.muted; ctx.font = F(22, 600); ctx.letterSpacing = '0.1em';
        ctx.fillText((act.start_date ? new Date(act.start_date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : '').toUpperCase(), W - P, P + Math.round(90 * S)); ctx.letterSpacing = '0'; }
      ctx.fillStyle = sc.text; ctx.fillRect(P, P + Math.round(122 * S), W - P * 2, Math.max(1, Math.round(3 * S)));
      const hero = selected[0];
      if (hero) {
        const { num, unit } = statVal(hero, act);
        let hs = Math.round(Math.min(H * 0.34, 520 * S)); ctx.font = serif('400', hs);
        while (hs > Math.round(120 * S) && ctx.measureText(num).width > W - P * 2) { hs -= Math.round(4 * S); ctx.font = serif('400', hs); }
        const baseY = Math.round(H * (H > W * 1.4 ? 0.52 : 0.62));
        ctx.textAlign = 'left'; ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em'; ctx.fillText(num, P - Math.round(8 * S), baseY); ctx.letterSpacing = '0';
        const nw = ctx.measureText(num).width;
        if (unit) { ctx.fillStyle = sc.accent; ctx.font = serif('italic 400', hs * 0.28); ctx.fillText(unit, Math.min(P + nw + Math.round(10 * S), W - P - Math.round(140 * S)), baseY); }
        let ty = baseY + Math.round(70 * S);
        if (!hideTitle) { const nm = act.name || 'Activity'; let fs = Math.round(58 * S); ctx.font = serif('italic 400', fs);
          while (fs > Math.round(24 * S) && ctx.measureText(nm).width > W - P * 2) { fs--; ctx.font = serif('italic 400', fs); }
          ctx.fillStyle = sc.text; ctx.fillText(nm, P, ty + fs * 0.4); ty += fs + Math.round(30 * S); }
        selected.slice(1, 4).forEach((s) => { const { num: n2, unit: u2 } = statVal(s, act);
          if (ty > H - Math.round(90 * S)) return;
          ctx.fillStyle = sc.accent; ctx.font = F(20, 700); ctx.letterSpacing = '0.12em'; ctx.textAlign = 'left'; ctx.fillText(s.label.toUpperCase(), P, ty);
          ctx.letterSpacing = '0'; ctx.fillStyle = sc.text; ctx.font = serif('400', 46 * S); ctx.fillText(n2 + (u2 ? ' ' + u2 : ''), P, ty + Math.round(52 * S));
          ty += Math.round(96 * S); });
      }
      if (polyline && polyline.length > 1) { const rs = Math.round(Math.min(W * 0.34, H * 0.2)); ctx.globalAlpha = 0.9; drawRoute(ctx, polyline, W - P - rs, H - P - rs, rs, rs, sc.accent, Math.round(5 * S)); ctx.globalAlpha = 1; }
      break;
    }

    /* NUMBERS — nothing but the numbers: each stat set full-width, the first
       in the accent, labels tucked to the right edge. */
    case 'numbers': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let top = P;
      if (!hideTitle) { const nm = (act.name || 'Activity').toUpperCase(); fitText(nm, W - P * 2, 30, 800); ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '0.08em'; ctx.fillText(nm, P, top + Math.round(30 * S)); ctx.letterSpacing = '0'; top += Math.round(44 * S); }
      if (!hideDate) { ctx.fillStyle = sc.muted; ctx.font = F(22, 500); ctx.textAlign = 'left'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, top + Math.round(22 * S)); top += Math.round(36 * S); }
      const bottom = H - P - (hideLogo ? 0 : Math.round(50 * S));
      const ns = selected.slice(0, 6);
      if (ns.length) {
        const rowH = (bottom - top - Math.round(20 * S)) / ns.length;
        ns.forEach((s, i) => { const { num, unit } = statVal(s, act); const y = top + Math.round(20 * S) + rowH * (i + 1);
          const labelW = Math.round(200 * S);
          let fs = Math.round(Math.min(rowH * 0.92, 300 * S)); ctx.font = `900 ${fs}px -apple-system,sans-serif`;
          while (fs > Math.round(30 * S) && ctx.measureText(num).width > W - P * 2 - labelW) { fs -= Math.round(3 * S); ctx.font = `900 ${fs}px -apple-system,sans-serif`; }
          ctx.textAlign = 'left'; ctx.fillStyle = i === 0 ? sc.accent : sc.text; ctx.letterSpacing = '-0.04em'; ctx.fillText(num, P - Math.round(4 * S), y - rowH * 0.12); ctx.letterSpacing = '0';
          ctx.textAlign = 'right'; ctx.fillStyle = sc.muted; ctx.font = F(19, 700); ctx.letterSpacing = '0.08em';
          ctx.fillText(s.label.toUpperCase(), W - P, y - rowH * 0.12 - Math.round(30 * S));
          if (unit) { ctx.fillStyle = sc.text; ctx.font = F(30, 600); ctx.letterSpacing = '0'; ctx.fillText(unit, W - P, y - rowH * 0.12); }
          ctx.letterSpacing = '0';
          if (i < ns.length - 1) { ctx.fillStyle = sc.div; ctx.fillRect(P, y, W - P * 2, Math.max(1, Math.round(2 * S))); } });
      }
      if (!hideLogo) { ctx.textAlign = 'left'; ctx.fillStyle = sc.muted; ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', P, H - P); ctx.letterSpacing = '0'; }
      break;
    }

    /* CLIMB — the elevation profile is the hero: a full-width filled curve with
       height gridlines, the highest point marked, gain set large above it. */
    case 'climb':
    /* RIDGE — the profile as a mountain silhouette, layered for depth, under a
       low accent sun; stats sit in the sky. */
    case 'ridge': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const alt = currentStreams && currentStreams.altitude && currentStreams.altitude.data;
      const dst = currentStreams && currentStreams.distance && currentStreams.distance.data;
      const hasAlt = alt && alt.length > 4 && Math.max(...alt) - Math.min(...alt) > 1;
      // smooth + thin to ~300 points
      const prof = [];
      if (hasAlt) { const n = Math.min(300, alt.length), step = (alt.length - 1) / (n - 1);
        for (let i = 0; i < n; i++) { const j = Math.round(i * step), a = Math.max(0, j - 3), b = Math.min(alt.length - 1, j + 3);
          let sum = 0; for (let k = a; k <= b; k++) sum += alt[k]; prof.push({ e: sum / (b - a + 1), d: dst ? dst[j] : j }); }
        // clamp to the 2nd–98th percentile so a few glitchy readings don't flatten the curve
        const sorted = prof.map(p => p.e).sort((x, y) => x - y), lo = sorted[Math.floor(sorted.length * 0.02)], hi = sorted[Math.ceil(sorted.length * 0.98) - 1];
        prof.forEach(p => { p.e = Math.min(hi, Math.max(lo, p.e)); }); }
      const isRidge = layout === 'ridge';
      let ty = isRidge ? P : SAFE_T;
      const titleBlock = (color, mutedColor) => {
        if (!hideTitle) { const nm = act.name || 'Activity'; const fs = fitText(nm, W - P * 2, isRidge ? 64 : 56, 800); ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.02em'; ctx.fillText(nm, P, ty + fs); ctx.letterSpacing = '0'; ty += fs + Math.round(14 * S); }
        if (!hideDate) { ctx.fillStyle = mutedColor; ctx.font = F(24, 500); ctx.textAlign = 'left'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, ty + Math.round(24 * S)); ty += Math.round(46 * S); }
      };
      const statsRow = (y, color, mutedColor, list) => { if (!list.length) return; const cw = (W - P * 2) / list.length;
        list.forEach((s, i) => { const { num, unit } = statVal(s, act); const x = P + i * cw;
          ctx.textAlign = 'left'; ctx.fillStyle = mutedColor; ctx.font = F(17, 700); ctx.letterSpacing = '0.08em'; ctx.fillText(s.label.toUpperCase(), x, y);
          let vf = Math.round(46 * S); const disp = num + (unit ? ' ' + unit : ''); ctx.font = `800 ${vf}px -apple-system,sans-serif`;
          while (vf > Math.round(18 * S) && ctx.measureText(disp).width > cw * 0.92) { vf--; ctx.font = `800 ${vf}px -apple-system,sans-serif`; }
          ctx.fillStyle = color; ctx.letterSpacing = '-0.5px'; ctx.fillText(disp, x, y + Math.round(52 * S)); ctx.letterSpacing = '0'; }); };
      const mapX = (i) => prof.length > 1 ? (prof[i].d - prof[0].d) / ((prof[prof.length - 1].d - prof[0].d) || 1) : 0;
      if (!isRidge) {
        titleBlock(sc.text, sc.muted);
        const gain = selected.find(s => s.key === 'total_elevation_gain');
        const heroS = gain || selected[0];
        if (heroS) { const { num, unit } = statVal(heroS, act); ty += Math.round(30 * S);
          ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText(heroS.label.toUpperCase(), P, ty); ctx.letterSpacing = '0';
          let hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`;
          ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em'; ctx.fillText(num, P - Math.round(6 * S), ty + hs * 0.95); ctx.letterSpacing = '0';
          if (unit) { const nw = ctx.measureText(num).width; ctx.fillStyle = sc.muted; ctx.font = F(48, 600); ctx.fillText(unit, P + nw + Math.round(10 * S), ty + hs * 0.95); }
          ty += hs + Math.round(30 * S); }
        const rest = selected.filter(s => s !== heroS).slice(0, 3);
        const cTop = Math.max(ty + Math.round(60 * S), CH_T), cBot = CH_B;
        const cH = cBot - cTop, cX = P, cW = W - P * 2;
        if (hasAlt && !hideRoute) {
          const emin = Math.min(...prof.map(p => p.e)), emax = Math.max(...prof.map(p => p.e)), er = (emax - emin) || 1;
          const yOf = e => cBot - (cH * 0.9) * ((e - emin) / er);
          ctx.strokeStyle = sc.div; ctx.lineWidth = Math.max(1, Math.round(2 * S));
          for (let g = 0; g <= 3; g++) { const gy = cBot - (cH * 0.9) * (g / 3); ctx.beginPath(); ctx.moveTo(cX, gy); ctx.lineTo(cX + cW, gy); ctx.stroke();
            ctx.fillStyle = sc.muted; ctx.font = F(16, 500); ctx.textAlign = 'right'; ctx.fillText(Math.round(elevVal(emin + er * g / 3)) + ' ' + elevUnit(), cX + cW, gy - Math.round(8 * S)); }
          const fill = ctx.createLinearGradient(0, cTop, 0, cBot); fill.addColorStop(0, withAlpha(sc.accent, 0x99)); fill.addColorStop(1, withAlpha(sc.accent, 0x08));
          ctx.beginPath(); ctx.moveTo(cX, cBot); prof.forEach((p, i) => ctx.lineTo(cX + cW * mapX(i), yOf(p.e))); ctx.lineTo(cX + cW, cBot); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
          ctx.beginPath(); prof.forEach((p, i) => { const x = cX + cW * mapX(i), y = yOf(p.e); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
          ctx.strokeStyle = sc.accent; ctx.lineWidth = Math.round(5 * S); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
          let mi = 0; prof.forEach((p, i) => { if (p.e > prof[mi].e) mi = i; });
          const mx = cX + cW * mapX(mi), my = yOf(prof[mi].e);
          ctx.fillStyle = sc.text; ctx.beginPath(); ctx.arc(mx, my, Math.round(10 * S), 0, Math.PI * 2); ctx.fill();
          ctx.font = F(22, 700); ctx.textAlign = mx > W * 0.7 ? 'right' : 'left';
          ctx.fillText('MAX ' + Math.round(elevVal(prof[mi].e)) + ' ' + elevUnit(), mx + (mx > W * 0.7 ? -1 : 1) * Math.round(18 * S), my - Math.round(18 * S));
        } else if (polyline && polyline.length > 1) {
          drawRoute(ctx, polyline, cX, cTop, cW, cH, sc.accent, Math.round(6 * S));
        }
        rewindStats(ST_Y, rest);
      } else {
        // sky
        if (!skipBg) { const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, isLightCard ? '#fdfbf7' : baseBgDark); sky.addColorStop(1, withAlpha(sc.accent, isLightCard ? 0x30 : 0x40)); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H); }
        const sunR = Math.round(Math.min(W, H) * 0.16), sunY = H * 0.52;
        ctx.fillStyle = withAlpha(sc.accent, 0xdd); ctx.beginPath(); ctx.arc(W * 0.68, sunY, sunR, 0, Math.PI * 2); ctx.fill();
        titleBlock(sc.text, sc.muted);
        statsRow(ty + Math.round(50 * S), sc.text, sc.muted, selected.slice(0, 3));
        const base = H, peakTop = H * 0.48;
        const layers = [[0.55, 0x55, 0.82], [0.78, 0x99, 0.9], [1, 0xff, 1]];
        if (hasAlt && !hideRoute) {
          const emin = Math.min(...prof.map(p => p.e)), emax = Math.max(...prof.map(p => p.e)), er = (emax - emin) || 1;
          layers.forEach(([amp, a, shift], li) => {
            ctx.beginPath(); ctx.moveTo(0, base);
            prof.forEach((p, i) => { const x = W * mapX(i), wob = Math.sin(i / 9 + li * 2) * (H * 0.012) * (2 - li);
              const y = base - (base - peakTop) * amp * (0.18 + 0.82 * (p.e - emin) / er) * shift + wob; ctx.lineTo(x, y); });
            ctx.lineTo(W, base); ctx.closePath();
            ctx.fillStyle = li === 2 ? (isLightCard ? '#1a1714' : '#050506') : (li === 0 ? withAlpha(sc.accent, 0x66) : withAlpha(isLightCard ? '#3b3530' : '#1a0d08', 0xcc)); ctx.fill(); });
        } else {
          layers.forEach(([amp, a], li) => { ctx.beginPath(); ctx.moveTo(0, base);
            for (let x = 0; x <= W; x += Math.round(20 * S)) ctx.lineTo(x, base - (base - peakTop) * amp * (0.35 + 0.3 * Math.sin(x / W * 5 + li * 1.7) + 0.15 * Math.sin(x / W * 13 + li)));
            ctx.lineTo(W, base); ctx.closePath(); ctx.fillStyle = li === 2 ? (isLightCard ? '#1a1714' : '#050506') : (li === 0 ? withAlpha(sc.accent, 0x66) : withAlpha(isLightCard ? '#3b3530' : '#1a0d08', 0xcc)); ctx.fill(); });
        }
        if (polyline && polyline.length > 1) { const rs = Math.round(Math.min(W * 0.22, H * 0.14)); ctx.globalAlpha = 0.95; drawRoute(ctx, polyline, W - P - rs, H - P - rs, rs, rs, sc.accent, Math.round(4 * S)); ctx.globalAlpha = 1; }
        if (!hideLogo) { ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', P, H - P); ctx.letterSpacing = '0'; }
      }
      if (!isRidge && !hideLogo) { ctx.textAlign = 'right'; ctx.fillStyle = sc.muted; ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', W - P, SAFE_T + Math.round(22 * S)); ctx.letterSpacing = '0'; }
      break;
    }

    /* POWER — the ride's 30-s power as the hero: bars coloured by training
       zone (FTP from estimateFtp), NP set large, time in each zone below. */
    case 'power': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const pw = currentStreams && currentStreams.watts_smooth && currentStreams.watts_smooth.data;
      const pp = ridePower(act);
      const ftpV = (pp && pp.ftp) || 0;
      const zoneOf = w => (ftpV && typeof powerZoneFor === 'function') ? powerZoneFor(w, ftpV) : -1;
      const zoneCol = w => { const z = zoneOf(w); return z >= 0 ? POWER_ZONES[z].color : sc.accent; };
      let ty = SAFE_T + (hideLogo ? 0 : Math.round(50 * S));     // the logo sits top right, above the title
      if (!hideTitle) { const nm = act.name || 'Activity'; const fs = fitText(nm, W - P * 2, 56, 800); ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.02em'; ctx.fillText(nm, P, ty + fs); ctx.letterSpacing = '0'; ty += fs + Math.round(14 * S); }
      if (!hideDate) { ctx.fillStyle = sc.muted; ctx.font = F(24, 500); ctx.textAlign = 'left'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, ty + Math.round(24 * S)); ty += Math.round(46 * S); }
      // hero: normalized power, else average power, else the first ticked stat
      const heroS = selected.find(s => s.key === 'norm_power') || selected.find(s => s.key === 'average_watts') || selected[0];
      if (heroS) { const { num, unit } = statVal(heroS, act); ty += Math.round(30 * S);
        ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText(heroS.label.toUpperCase(), P, ty); ctx.letterSpacing = '0';
        const hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`;
        ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em'; ctx.fillText(num, P - Math.round(6 * S), ty + hs * 0.95); ctx.letterSpacing = '0';
        if (unit) { const nw = ctx.measureText(num).width; ctx.fillStyle = sc.muted; ctx.font = F(48, 600); ctx.fillText(unit, P + nw + Math.round(10 * S), ty + hs * 0.95); }
        ty += hs + Math.round(30 * S); }
      const cTop = Math.max(ty + Math.round(60 * S), CH_T), cBot = CH_B;
      const cH = cBot - cTop, cX = P, cW = W - P * 2;
      if (pw && pw.length > 10 && !hideRoute) {
        const n = Math.min(160, pw.length), step = pw.length / n, bars = [];
        for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = Math.floor(i * step); k < Math.floor((i + 1) * step); k++) { s += pw[k]; c++; } bars.push(c ? s / c : 0); }
        const top = Math.max(...bars) || 1, bw = cW / n;
        if (ftpV && ftpV < top) { const fy = cBot - cH * 0.92 * (ftpV / top); ctx.strokeStyle = sc.muted; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.setLineDash([Math.round(10 * S), Math.round(8 * S)]);
          ctx.beginPath(); ctx.moveTo(cX, fy); ctx.lineTo(cX + cW, fy); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = sc.muted; ctx.font = F(16, 600); ctx.textAlign = 'left'; ctx.fillText('FTP ' + Math.round(ftpV) + ' W', cX, fy - Math.round(8 * S)); }
        bars.forEach((v, i) => { const h = Math.max(Math.round(2 * S), cH * 0.92 * (v / top)); ctx.fillStyle = zoneCol(v);
          ctx.beginPath(); ctx.roundRect(cX + i * bw + bw * 0.12, cBot - h, bw * 0.76, h, Math.round(2 * S)); ctx.fill(); });
        let mi = 0; bars.forEach((v, i) => { if (v > bars[mi]) mi = i; });
        const mx = cX + (mi + 0.5) * bw; ctx.fillStyle = sc.text; ctx.font = F(22, 700); ctx.textAlign = mx > W * 0.7 ? 'right' : 'left';
        ctx.fillText('PEAK 30 s ' + Math.round(Math.max(...pw)) + ' W', mx + (mx > W * 0.7 ? -1 : 1) * Math.round(10 * S), cBot - cH * 0.92 - Math.round(14 * S));
        const pt = currentStreams.time && currentStreams.time.data;   // the bars run by sample, not by second
        markReps(s => { let i = pt ? pt.findIndex(t => t >= s) : s; if (i < 0) i = pw.length; return cX + Math.min(1, i / pw.length) * cW; }, cTop, cBot, cTop - Math.round(36 * S));
        // time in each zone, as one stacked bar
        if (ftpV) { const t = POWER_ZONES.map(() => 0); pw.forEach(v => { if (v > 0) t[zoneOf(v)]++; }); const tot = t.reduce((a, b) => a + b, 0) || 1;
          const zy = cBot + Math.round(12 * S), zh = Math.round(10 * S); let zx = cX;
          t.forEach((c, z) => { const w = cW * c / tot; if (w <= 0) return; ctx.fillStyle = POWER_ZONES[z].color; ctx.fillRect(zx, zy, w, zh); zx += w; });
          const best = t.indexOf(Math.max(...t)); ctx.fillStyle = sc.muted; ctx.font = F(24, 500); ctx.textAlign = 'left';
          ctx.fillText('Most time in Z' + (best + 1) + ' ' + POWER_ZONES[best].name + ' · ' + Math.round(t[best] / tot * 100) + '%', cX, ty + Math.round(10 * S)); }   // under the headline
      } else if (polyline && polyline.length > 1) {
        drawRoute(ctx, polyline, cX, cTop, cW, cH, sc.accent, Math.round(6 * S));
        ctx.fillStyle = sc.muted; ctx.font = F(18, 600); ctx.textAlign = 'center'; ctx.fillText(act.device_watts ? 'Loading power…' : 'No power-meter data on this activity', W / 2, cBot + Math.round(40 * S));
      }
      rewindStats(ST_Y, unmarked().filter(s => s !== heroS));
      if (!hideLogo) { ctx.textAlign = 'right'; ctx.fillStyle = sc.muted; ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', W - P, SAFE_T + Math.round(22 * S)); ctx.letterSpacing = '0'; }
      break;
    }

    /* RECEIPT — a till receipt for the ride: dotted leaders, a total, a
       barcode and a torn edge. Paper stock, so it ignores the dark themes. */
    case 'receipt': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      const mono = (wt, sz) => `${wt} ${Math.round(sz * S)}px "SF Mono",Menlo,Consolas,"Courier New",monospace`;
      const rw = Math.round(W * 0.74), rx = (W - rw) / 2, lines = selected.slice(0, 8);
      const lineH = Math.round(54 * S), headH = Math.round(300 * S), footH = Math.round(330 * S);
      let rh = headH + lines.length * lineH + footH;
      rh = Math.min(rh, H - Math.round(160 * S));
      const ry = Math.max(Math.round(80 * S), (H - rh) / 2), tooth = Math.round(18 * S);
      const grow = Math.min(1.22, Math.max(1, (H * 0.8) / rh));
      ctx.save(); ctx.translate(W / 2, ry + rh / 2); ctx.rotate(0.012); ctx.scale(grow, grow); ctx.translate(-W / 2, -(ry + rh / 2));
      ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = Math.round(34 * S); ctx.shadowOffsetY = Math.round(14 * S);
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + rw, ry); ctx.lineTo(rx + rw, ry + rh);
      for (let x = rx + rw; x > rx; x -= tooth * 2) { ctx.lineTo(x - tooth, ry + rh - tooth); ctx.lineTo(Math.max(rx, x - tooth * 2), ry + rh); }
      ctx.closePath(); ctx.fillStyle = '#f6f3ec'; ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      const ink = '#1f1d1a', faint = '#8c867a', ix = rx + Math.round(54 * S), iw = rw - Math.round(108 * S);
      let y = ry + Math.round(90 * S);
      ctx.textAlign = 'center'; ctx.fillStyle = ink; ctx.font = mono('800', 40); ctx.letterSpacing = '0.18em'; ctx.fillText(hideLogo ? 'ACTIVITY' : 'ASCENT', W / 2, y); ctx.letterSpacing = '0';
      y += Math.round(42 * S); ctx.font = mono('400', 22); ctx.fillStyle = faint; ctx.fillText('ACTIVITY RECEIPT', W / 2, y);
      y += Math.round(54 * S);
      ctx.textAlign = 'left'; ctx.fillStyle = ink; ctx.font = mono('400', 22);
      if (!hideDate && act.start_date) { const d = new Date(act.start_date); ctx.fillText(d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase(), ix, y); ctx.textAlign = 'right'; ctx.fillText(d.toTimeString().slice(0, 5), ix + iw, y); ctx.textAlign = 'left'; y += Math.round(34 * S); }
      if (!hideTitle) { const nm = (act.name || 'Activity').toUpperCase(); let fs = 26; ctx.font = mono('700', fs); while (fs > 14 && ctx.measureText(nm).width > iw) { fs--; ctx.font = mono('700', fs); } ctx.fillText(nm, ix, y); y += Math.round(34 * S); }
      const dash = () => { ctx.strokeStyle = faint; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.setLineDash([Math.round(8 * S), Math.round(8 * S)]); ctx.beginPath(); ctx.moveTo(ix, y); ctx.lineTo(ix + iw, y); ctx.stroke(); ctx.setLineDash([]); };
      y += Math.round(6 * S); dash(); y += Math.round(52 * S);
      ctx.font = mono('400', 26);
      lines.forEach(s => { if (y > ry + rh - footH + Math.round(40 * S)) return; const { num, unit } = statVal(s, act); const v = num + (unit ? ' ' + unit : ''), l = s.label.toUpperCase();
        ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.fillText(l, ix, y); ctx.textAlign = 'right'; ctx.fillText(v, ix + iw, y);
        const lw = ctx.measureText(l).width, vw = ctx.measureText(v).width; ctx.fillStyle = faint; ctx.textAlign = 'left';
        let dots = ''; const dw = ctx.measureText('.').width; const room = iw - lw - vw - Math.round(24 * S); for (let k = 0; k < room / dw; k++) dots += '.';
        ctx.fillText(dots, ix + lw + Math.round(12 * S), y); y += lineH; });
      dash(); y += Math.round(60 * S);
      if (selected[0]) { const { num, unit } = statVal(selected[0], act); ctx.fillStyle = ink; ctx.font = mono('800', 34); ctx.textAlign = 'left'; ctx.fillText('TOTAL', ix, y); ctx.textAlign = 'right'; ctx.fillText(num + (unit ? ' ' + unit : ''), ix + iw, y); }
      y += Math.round(50 * S);
      swBarcode(ctx, ix + iw * 0.12, y, iw * 0.76, Math.round(76 * S), ink);
      y += Math.round(118 * S); ctx.fillStyle = faint; ctx.font = mono('400', 20); ctx.textAlign = 'center'; ctx.fillText('THANK YOU · SEE YOU OUT THERE', W / 2, y);
      if (polyline && polyline.length > 1 && !hideRoute) { const rs = Math.round(110 * S); ctx.globalAlpha = 0.85; drawRoute(ctx, polyline, ix + iw - rs, ry + Math.round(30 * S), rs, rs, sc.accent, Math.round(3 * S), true); ctx.globalAlpha = 1; }
      ctx.restore(); ctx.textAlign = 'left';
      break;
    }

    /* BIB — a race number: safety-pin holes, the distance as the bib number,
       the activity as the event, stats along the tear-off strip. */
    case 'bib': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      const bw = Math.round(W * 0.84), bh = Math.round(Math.min(bw * 0.86, H * 0.66));
      const bx = (W - bw) / 2, by = (H - bh) / 2 - Math.round((H > W * 1.4 ? 60 : 0) * S);
      ctx.save(); ctx.translate(W / 2, by + bh / 2); ctx.rotate(-0.02); ctx.translate(-W / 2, -(by + bh / 2));
      ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = Math.round(36 * S); ctx.shadowOffsetY = Math.round(16 * S);
      ctx.fillStyle = '#fbfaf7'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, Math.round(18 * S)); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      const band = Math.round(bh * 0.17);
      ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, Math.round(18 * S)); ctx.clip();
      ctx.fillStyle = sc.accent; ctx.fillRect(bx, by, bw, band); ctx.fillRect(bx, by + bh - Math.round(bh * 0.22), bw, Math.round(bh * 0.22)); ctx.restore();
      const hole = Math.round(13 * S), ins = Math.round(34 * S);
      [[bx + ins, by + ins], [bx + bw - ins, by + ins], [bx + ins, by + bh - ins], [bx + bw - ins, by + bh - ins]].forEach(([hx, hy]) => {
        ctx.fillStyle = baseBgDark; ctx.beginPath(); ctx.arc(hx, hy, hole, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.stroke(); });
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
      if (!hideTitle) { const nm = (act.name || 'Activity').toUpperCase(); let fs = Math.round(44 * S); ctx.font = `900 ${fs}px -apple-system,sans-serif`; while (fs > Math.round(16 * S) && ctx.measureText(nm).width > bw - ins * 4) { fs--; ctx.font = `900 ${fs}px -apple-system,sans-serif`; } ctx.letterSpacing = '0.04em'; ctx.fillText(nm, W / 2, by + band / 2 + fs * 0.36); ctx.letterSpacing = '0'; }
      const hero = selected[0];
      if (hero) { const { num, unit } = statVal(hero, act); let hs = Math.round(bh * 0.42); ctx.font = `900 ${hs}px -apple-system,sans-serif`;
        while (hs > Math.round(60 * S) && ctx.measureText(num).width > bw - ins * 3) { hs -= Math.round(4 * S); ctx.font = `900 ${hs}px -apple-system,sans-serif`; }
        ctx.fillStyle = '#141414'; ctx.letterSpacing = '-0.04em'; ctx.fillText(num, W / 2, by + band + (bh - band - bh * 0.22) / 2 + hs * 0.36); ctx.letterSpacing = '0';
        if (unit) { ctx.fillStyle = '#7a756c'; ctx.font = F(30, 800); ctx.letterSpacing = '0.2em'; ctx.fillText(unit.toUpperCase() + (hideDate ? '' : '  ·  ' + (act.start_date ? fmtDt(act.start_date).toUpperCase() : '')), W / 2, by + bh - Math.round(bh * 0.22) - Math.round(26 * S)); ctx.letterSpacing = '0'; } }
      const strip = selected.slice(1, 4), sy = by + bh - Math.round(bh * 0.11);
      if (strip.length) { const cw = (bw - ins * 3) / strip.length; strip.forEach((s, i) => { const { num, unit } = statVal(s, act); const cx = bx + ins * 1.5 + cw * i + cw / 2;
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = F(15, 700); ctx.letterSpacing = '0.08em'; ctx.fillText(s.label.toUpperCase(), cx, sy - Math.round(18 * S));
        let vf = Math.round(34 * S); const disp = num + (unit ? ' ' + unit : ''); ctx.font = `800 ${vf}px -apple-system,sans-serif`;
        while (vf > Math.round(14 * S) && ctx.measureText(disp).width > cw * 0.9) { vf--; ctx.font = `800 ${vf}px -apple-system,sans-serif`; }
        ctx.fillStyle = '#ffffff'; ctx.letterSpacing = '0'; ctx.fillText(disp, cx, sy + Math.round(22 * S)); }); }
      ctx.restore();
      if (polyline && polyline.length > 1) { const rs = Math.round(Math.min(W * 0.24, (H - (by + bh)) * 0.7)); if (rs > Math.round(80 * S)) drawRoute(ctx, polyline, (W - rs) / 2, by + bh + Math.round(40 * S), rs, rs, sc.accent, Math.round(5 * S)); }
      if (!hideLogo) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', W / 2, Math.min(H - Math.round(50 * S), H - P / 2)); ctx.letterSpacing = '0'; }
      ctx.textAlign = 'left';
      break;
    }

    /* BOARD — a split-flap departures board: every stat spelled out one
       character per flap, the finish time as the "arrived" status. */
    case 'board': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      const mono = (wt, px) => `${wt} ${Math.max(1, Math.round(px))}px "SF Mono",Menlo,Consolas,"Courier New",monospace`;
      const hT = isLightCard ? '#f2f0ea' : sc.text, hM = isLightCard ? '#9a958a' : sc.muted;
      const items = selected.slice(0, 6).map(s => { const { num, unit } = statVal(s, act); return { lbl: s.label.toUpperCase(), val: (num + (unit ? ' ' + unit : '')).toUpperCase() }; });
      let y = P;
      if (!hideLogo) { ctx.textAlign = 'left'; ctx.fillStyle = hM; ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', P, y + Math.round(22 * S)); ctx.letterSpacing = '0px'; y += Math.round(60 * S); }
      if (!hideTitle) { const nm = act.name || 'Activity'; const fs = fitText(nm, W - P * 2, 64, 800); ctx.fillStyle = hT; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.02em'; ctx.fillText(nm, P, y + fs); ctx.letterSpacing = '0px'; y += fs + Math.round(16 * S); }
      if (!hideDate) { ctx.fillStyle = hM; ctx.font = F(24, 500); ctx.textAlign = 'left'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, y + Math.round(26 * S)); y += Math.round(44 * S); }
      const hasRoute = polyline && polyline.length > 1 && !hideRoute;
      const bx = P - Math.round(28 * S), bw = W - bx * 2, by = y + Math.round(44 * S);
      const headH = Math.round(96 * S), pad = Math.round(30 * S);
      const roomBelow = hasRoute ? Math.round(H * 0.24) : Math.round(40 * S);
      const rowH = Math.max(Math.round(70 * S), Math.min(Math.round(200 * S), (H - by - roomBelow - P - headH - pad) / Math.max(items.length, 1)));
      const bh = headH + rowH * items.length + pad;
      ctx.fillStyle = '#121214'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, Math.round(22 * S)); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.stroke();
      // header: what finished, and when
      ctx.fillStyle = '#8f8a7e'; ctx.font = mono(700, 20 * S); ctx.letterSpacing = '0.2em'; ctx.textAlign = 'left';
      ctx.fillText((act.type || 'ACTIVITY').toUpperCase(), bx + pad, by + headH * 0.58);
      if (act.start_date) { const end = new Date(new Date(act.start_date).getTime() + (act.elapsed_time || act.moving_time || 0) * 1000);
        ctx.textAlign = 'right'; ctx.fillStyle = sc.accent; ctx.fillText('ARRIVED ' + end.toTimeString().slice(0, 5), bx + bw - pad, by + headH * 0.58); }
      ctx.letterSpacing = '0px';
      ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(bx + pad, by + headH - Math.round(6 * S), bw - pad * 2, Math.max(1, Math.round(2 * S)));
      // flaps: one tile per character, right-aligned so the numbers line up
      const lblW = Math.round(bw * 0.3), valX0 = bx + pad + lblW, valW = bw - pad * 2 - lblW;
      const maxLen = Math.max(1, ...items.map(it => it.val.length));
      const gap = Math.max(1, Math.round(5 * S));
      const tw = Math.min(Math.round(66 * S), (valW + gap) / maxLen), th = Math.min(rowH * 0.74, tw * 1.42);
      items.forEach((it, i) => {
        const ry = by + headH + i * rowH, ty = ry + (rowH - th) / 2;
        let lf = Math.round(20 * S); ctx.font = mono(700, lf); while (lf > 6 && ctx.measureText(it.lbl).width > lblW - Math.round(16 * S)) { lf--; ctx.font = mono(700, lf); }
        ctx.fillStyle = '#b9b3a6'; ctx.textAlign = 'left'; ctx.letterSpacing = '0.06em'; ctx.fillText(it.lbl, bx + pad, ry + rowH / 2 + lf * 0.36); ctx.letterSpacing = '0px';
        const chars = it.val.split(''), startX = valX0 + valW - chars.length * tw + gap;
        chars.forEach((ch, k) => {
          const tx = startX + k * tw;
          ctx.fillStyle = '#232326'; ctx.beginPath(); ctx.roundRect(tx, ty, tw - gap, th, Math.round(5 * S)); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fillRect(tx, ty, tw - gap, th / 2);
          if (ch !== ' ') { ctx.fillStyle = '#f3efe4'; ctx.font = mono(800, th * 0.64); ctx.textAlign = 'center'; ctx.fillText(ch, tx + (tw - gap) / 2, ty + th / 2 + th * 0.23); }
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(tx, ty + th / 2 - Math.max(1, Math.round(1.5 * S)), tw - gap, Math.max(1, Math.round(3 * S)));
        });
      });
      if (hasRoute) { const top = by + bh + Math.round(50 * S), rs = Math.min(W - P * 2, H - top - P); if (rs > Math.round(60 * S)) drawRoute(ctx, polyline, (W - rs) / 2, top, rs, rs, sc.accent, Math.round(5 * S)); }
      ctx.textAlign = 'left';
      break;
    }

    /* ODOMETER — the first stat on mechanical counter wheels, the last
       wheel in the accent like an odometer's tenths; the rest listed below. */
    case 'odometer': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = P;
      if (!hideLogo) { ctx.textAlign = 'right'; ctx.fillStyle = sc.muted; ctx.font = `800 ${Math.round(22 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText('ASCENT', W - P, y + Math.round(22 * S)); ctx.letterSpacing = '0px'; y += Math.round(50 * S); }
      if (!hideTitle) { const nm = act.name || 'Activity'; const fs = fitText(nm, W - P * 2, 60, 800); ctx.fillStyle = sc.text; ctx.textAlign = 'left'; ctx.letterSpacing = '-0.02em'; ctx.fillText(nm, P, y + fs); ctx.letterSpacing = '0px'; y += fs + Math.round(14 * S); }
      if (!hideDate) { ctx.fillStyle = sc.muted; ctx.font = F(24, 500); ctx.textAlign = 'left'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), P, y + Math.round(26 * S)); y += Math.round(44 * S); }
      const hero = selected[0], rest = selected.slice(1, 5);
      const hasRoute = polyline && polyline.length > 1 && !hideRoute;
      if (hero) {
        const { num, unit } = statVal(hero, act);
        const chars = num.split(''), digits = chars.filter(c => /\d/.test(c)).length, seps = chars.length - digits;
        const hx = P, hw = W - P * 2, ipad = Math.round(22 * S), gap = Math.round(8 * S);
        const ww = Math.min(Math.round(150 * S), (hw - ipad * 2 - gap * (chars.length - 1)) / Math.max(digits + seps * 0.4, 1));
        const wh = Math.round(ww * 1.6), totalW = chars.reduce((a, c) => a + (/\d/.test(c) ? ww : ww * 0.4), 0) + gap * (chars.length - 1);
        const hy = Math.max(y + Math.round(90 * S), H * 0.26), boxW = totalW + ipad * 2, boxX = (W - boxW) / 2;
        ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.12em'; ctx.textAlign = 'center'; ctx.fillText(hero.label.toUpperCase(), W / 2, hy - Math.round(30 * S)); ctx.letterSpacing = '0px';
        ctx.fillStyle = '#1b1b1d'; ctx.beginPath(); ctx.roundRect(boxX, hy, boxW, wh + ipad * 2, Math.round(20 * S)); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = Math.max(1, Math.round(3 * S)); ctx.stroke();
        const lastDigit = chars.map((c, i) => /\d/.test(c) ? i : -1).filter(i => i >= 0).pop();
        let x = boxX + ipad;
        chars.forEach((c, i) => {
          if (!/\d/.test(c)) { ctx.fillStyle = '#e9e5da'; ctx.font = `900 ${Math.round(wh * 0.5)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.fillText(c, x + ww * 0.2, hy + ipad + wh * 0.82); x += ww * 0.4 + gap; return; }
          const tenths = i === lastDigit && chars.length > 1, wy = hy + ipad, pale = tenths && isPale(sc.accent);
          ctx.save(); ctx.beginPath(); ctx.roundRect(x, wy, ww, wh, Math.round(8 * S)); ctx.clip();
          ctx.fillStyle = tenths ? sc.accent : '#0c0c0d'; ctx.fillRect(x, wy, ww, wh);
          const d = +c, fs = Math.round(wh * 0.62); ctx.font = `800 ${fs}px -apple-system,sans-serif`; ctx.textAlign = 'center';
          // the neighbouring digits peek in above and below, as on a real wheel
          ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillText(String((d + 9) % 10), x + ww / 2, wy + wh * 0.5 - wh * 0.6 + fs * 0.36); ctx.fillText(String((d + 1) % 10), x + ww / 2, wy + wh * 0.5 + wh * 0.6 + fs * 0.36);
          ctx.fillStyle = pale ? '#141414' : '#ffffff'; ctx.fillText(c, x + ww / 2, wy + wh * 0.5 + fs * 0.36);
          const sh = ctx.createLinearGradient(0, wy, 0, wy + wh); sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(0.3, 'rgba(0,0,0,0)'); sh.addColorStop(0.7, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.6)');
          ctx.fillStyle = sh; ctx.fillRect(x, wy, ww, wh); ctx.restore();
          x += ww + gap;
        });
        if (unit) { ctx.fillStyle = sc.muted; ctx.font = F(30, 700); ctx.letterSpacing = '0.2em'; ctx.textAlign = 'center'; ctx.fillText(unit.toUpperCase(), W / 2, hy + wh + ipad * 2 + Math.round(52 * S)); ctx.letterSpacing = '0px'; }
        y = hy + wh + ipad * 2 + Math.round(unit ? 100 : 60) * S;
      }
      const listH = rest.length * Math.round(96 * S), listY = H - P - listH;
      if (hasRoute) { const top = y + Math.round(30 * S), rh = listY - top - Math.round(50 * S); if (rh > Math.round(120 * S)) drawRoute(ctx, polyline, P, top, W - P * 2, rh, sc.accent, Math.round(5 * S)); }
      rest.forEach((s, i) => { const { num, unit } = statVal(s, act), ry = listY + i * Math.round(96 * S);
        ctx.fillStyle = withAlpha(sc.muted, 0x55); ctx.fillRect(P, ry, W - P * 2, Math.max(1, Math.round(2 * S)));
        ctx.fillStyle = sc.muted; ctx.font = F(22, 600); ctx.textAlign = 'left'; ctx.fillText(s.label, P, ry + Math.round(62 * S));
        ctx.fillStyle = sc.text; ctx.font = F(44, 800); ctx.textAlign = 'right'; ctx.letterSpacing = '-0.5px'; ctx.fillText(num + (unit ? ' ' + unit : ''), W - P, ry + Math.round(64 * S)); ctx.letterSpacing = '0px'; });
      ctx.textAlign = 'left';
      break;
    }

    /* LOGBOOK — a page from a training diary: ruled lines, a margin rule,
       each stat written on its own line, the route sketched in pen. Paper
       stock, so it keeps its own colours whatever the theme. */
    case 'logbook': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      const serif = (wt, sz, it) => `${it ? 'italic ' : ''}${wt} ${Math.max(1, Math.round(sz * S))}px Georgia,"Times New Roman",serif`;
      const pw = Math.round(W * 0.86), ph = Math.round(H * 0.86), px = (W - pw) / 2, py = (H - ph) / 2;
      const ink = '#23201b', faint = '#7d766a', pen = isPale(sc.accent) ? '#c2410c' : sc.accent;
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-0.014); ctx.translate(-W / 2, -H / 2);
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = Math.round(40 * S); ctx.shadowOffsetY = Math.round(16 * S);
      ctx.fillStyle = '#f7f3e8'; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, Math.round(10 * S)); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      const lineH = Math.round(84 * S), top = py + Math.round(220 * S), mx = px + Math.round(120 * S), right = px + pw - Math.round(56 * S);
      ctx.strokeStyle = '#cdd9e6'; ctx.lineWidth = Math.max(1, Math.round(2 * S));
      for (let ly = top; ly < py + ph - Math.round(40 * S); ly += lineH) { ctx.beginPath(); ctx.moveTo(px, ly); ctx.lineTo(px + pw, ly); ctx.stroke(); }
      ctx.strokeStyle = '#e3a6a1'; ctx.beginPath(); ctx.moveTo(mx - Math.round(20 * S), py); ctx.lineTo(mx - Math.round(20 * S), py + ph); ctx.stroke();
      // binder holes down the left edge
      for (let k = 0; k < 3; k++) { ctx.fillStyle = baseBgDark; ctx.beginPath(); ctx.arc(px + Math.round(46 * S), py + ph * (0.2 + k * 0.3), Math.round(15 * S), 0, Math.PI * 2); ctx.fill(); }
      ctx.textAlign = 'left'; ctx.fillStyle = faint; ctx.font = serif(400, 26, true); ctx.fillText(hideLogo ? 'Training log' : 'Ascent · training log', mx, py + Math.round(84 * S));
      if (!hideDate && act.start_date) { ctx.textAlign = 'right'; ctx.fillStyle = ink; ctx.font = serif(400, 30, true); ctx.fillText(fmtDt(act.start_date), right, py + Math.round(84 * S)); }
      if (!hideTitle) { const nm = act.name || 'Activity'; let fs = 54; ctx.font = serif(700, fs); while (fs > 18 && ctx.measureText(nm).width > right - mx) { fs--; ctx.font = serif(700, fs); } ctx.textAlign = 'left'; ctx.fillStyle = ink; ctx.fillText(nm, mx, top - Math.round(18 * S)); }
      let ly = top + lineH;
      const routeSpace = polyline && polyline.length > 1 && !hideRoute ? Math.round(H * 0.3) : 0;
      selected.slice(0, 8).forEach(s => { if (ly - Math.round(10 * S) > py + ph - routeSpace - Math.round(30 * S)) return;
        const { num, unit } = statVal(s, act);
        ctx.textAlign = 'left'; ctx.fillStyle = faint; ctx.font = serif(400, 30, true); ctx.fillText(s.label, mx, ly - Math.round(14 * S));
        ctx.textAlign = 'right'; ctx.fillStyle = ink; ctx.font = serif(700, 40); ctx.fillText(num + (unit ? ' ' + unit : ''), right, ly - Math.round(14 * S));
        ly += lineH; });
      if (routeSpace) { const rs = Math.min(right - mx, py + ph - ly - Math.round(70 * S)); if (rs > Math.round(80 * S)) {
        ctx.textAlign = 'left'; ctx.fillStyle = faint; ctx.font = serif(400, 26, true); ctx.fillText('route', mx, ly + Math.round(30 * S));
        drawRoute(ctx, polyline, (mx + right - rs) / 2, ly + Math.round(50 * S), rs, rs, pen, Math.round(4 * S), true); } }
      ctx.restore(); ctx.textAlign = 'left';
      break;
    }

    /* STAMP — a passport page: the first stat inside a round entry stamp
       with the sport and date around its rim, a boxed stamp for two more,
       the route in an oval. Ink speckle is seeded by the activity id so a
       card always prints the same. */
    case 'stamp': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      let seed = (Number(act.id) || 7) % 2147483646 + 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      const pw = Math.round(W * 0.88), ph = Math.round(H * 0.86), px = (W - pw) / 2, py = (H - ph) / 2;
      const paper = '#efe8d8', ink = isPale(sc.accent) ? '#c2410c' : sc.accent, dark = '#2b2722';
      ctx.fillStyle = paper; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, Math.round(24 * S)); ctx.fill();
      ctx.strokeStyle = 'rgba(43,39,34,0.08)'; ctx.lineWidth = Math.max(1, Math.round(1.5 * S));
      for (let k = 0; k < 14; k++) { ctx.beginPath(); ctx.ellipse(W / 2, py + ph / 2, pw * (0.12 + k * 0.03), ph * (0.06 + k * 0.022), 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.textAlign = 'left'; ctx.fillStyle = dark; ctx.font = `700 ${Math.round(22 * S)}px Georgia,serif`; ctx.letterSpacing = '0.3em';
      ctx.fillText(hideLogo ? 'ENTRIES' : 'ASCENT · ENTRIES', px + Math.round(56 * S), py + Math.round(76 * S)); ctx.letterSpacing = '0px';
      if (!hideTitle) { const nm = act.name || 'Activity'; let fs = 46; ctx.font = `700 ${Math.round(fs * S)}px Georgia,serif`; while (fs > 16 && ctx.measureText(nm).width > pw - Math.round(112 * S)) { fs--; ctx.font = `700 ${Math.round(fs * S)}px Georgia,serif`; } ctx.fillText(nm, px + Math.round(56 * S), py + Math.round(140 * S)); }
      const speckle = (x, y, w, h, n) => { ctx.fillStyle = paper; for (let k = 0; k < n; k++) { ctx.globalAlpha = 0.35 + rnd() * 0.5; ctx.beginPath(); ctx.arc(x + rnd() * w, y + rnd() * h, Math.max(0.5, (0.6 + rnd() * 2.6) * S), 0, Math.PI * 2); ctx.fill(); } ctx.globalAlpha = 1; };
      const rimText = (txt, cx, cy, r, start) => { ctx.font = `800 ${Math.round(26 * S)}px -apple-system,sans-serif`; const step = (ctx.measureText('M').width * 0.9) / r;
        txt.split('').forEach((ch, k) => { const a = start + k * step; ctx.save(); ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.rotate(a + Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(ch, 0, 0); ctx.restore(); }); };
      // round entry stamp
      const hero = selected[0], cx = W / 2 - pw * 0.06, cy = py + ph * 0.38, R = Math.min(pw * 0.36, ph * 0.2);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.14); ctx.translate(-cx, -cy);
      ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.round(7 * S); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = Math.round(3 * S); ctx.beginPath(); ctx.arc(cx, cy, R * 0.72, 0, Math.PI * 2); ctx.stroke();
      const rim = ((act.type || 'Activity') + (hideDate || !act.start_date ? '' : ' · ' + fmtDt(act.start_date))).toUpperCase();
      ctx.font = `800 ${Math.round(26 * S)}px -apple-system,sans-serif`; const span = (ctx.measureText('M').width * 0.9) / (R * 0.86) * rim.length;
      rimText(rim, cx, cy, R * 0.86, -Math.PI / 2 - span / 2);
      if (hero) { const { num, unit } = statVal(hero, act); let hs = Math.round(R * 0.5); ctx.font = `900 ${hs}px -apple-system,sans-serif`;
        while (hs > Math.round(20 * S) && ctx.measureText(num).width > R * 1.2) { hs--; ctx.font = `900 ${hs}px -apple-system,sans-serif`; }
        ctx.textAlign = 'center'; ctx.fillText(num, cx, cy + hs * 0.3);
        ctx.font = `800 ${Math.round(24 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.16em'; ctx.fillText((unit || hero.label).toUpperCase(), cx, cy + hs * 0.3 + Math.round(42 * S)); ctx.letterSpacing = '0px'; }
      ctx.globalAlpha = 1; speckle(cx - R, cy - R, R * 2, R * 2, 160); ctx.restore();
      // boxed stamp: the next two stats
      const box = selected.slice(1, 3);
      if (box.length) { const bw = pw * 0.56, bh = Math.round(94 * S) * box.length + Math.round(70 * S), bx = px + pw - bw - Math.round(50 * S), by = cy + R + Math.round(70 * S);
        ctx.save(); ctx.translate(bx + bw / 2, by + bh / 2); ctx.rotate(0.07); ctx.translate(-(bx + bw / 2), -(by + bh / 2));
        ctx.globalAlpha = 0.88; ctx.strokeStyle = dark; ctx.fillStyle = dark; ctx.lineWidth = Math.round(5 * S); ctx.strokeRect(bx, by, bw, bh);
        ctx.lineWidth = Math.round(2 * S); ctx.strokeRect(bx + Math.round(10 * S), by + Math.round(10 * S), bw - Math.round(20 * S), bh - Math.round(20 * S));
        box.forEach((s, i) => { const { num, unit } = statVal(s, act), ry = by + Math.round(35 * S) + i * Math.round(94 * S);
          ctx.textAlign = 'left'; ctx.font = `700 ${Math.round(18 * S)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.14em'; ctx.fillText(s.label.toUpperCase(), bx + Math.round(32 * S), ry + Math.round(26 * S)); ctx.letterSpacing = '0px';
          let vf = Math.round(44 * S); const disp = num + (unit ? ' ' + unit : ''); ctx.font = `900 ${vf}px -apple-system,sans-serif`;
          while (vf > Math.round(14 * S) && ctx.measureText(disp).width > bw - Math.round(64 * S)) { vf--; ctx.font = `900 ${vf}px -apple-system,sans-serif`; }
          ctx.fillText(disp, bx + Math.round(32 * S), ry + Math.round(26 * S) + vf); });
        ctx.globalAlpha = 1; speckle(bx, by, bw, bh, 90); ctx.restore(); }
      // oval route stamp, bottom left
      if (polyline && polyline.length > 1 && !hideRoute) { const ow = pw * 0.34, oh = ow * 0.72, ox = px + Math.round(60 * S), oy = py + ph - oh - Math.round(60 * S);
        ctx.save(); ctx.translate(ox + ow / 2, oy + oh / 2); ctx.rotate(-0.05); ctx.translate(-(ox + ow / 2), -(oy + oh / 2));
        ctx.globalAlpha = 0.85; ctx.strokeStyle = ink; ctx.lineWidth = Math.round(4 * S); ctx.beginPath(); ctx.ellipse(ox + ow / 2, oy + oh / 2, ow / 2, oh / 2, 0, 0, Math.PI * 2); ctx.stroke();
        drawRoute(ctx, polyline, ox + ow * 0.22, oy + oh * 0.18, ow * 0.56, oh * 0.64, ink, Math.round(4 * S), true);
        ctx.globalAlpha = 1; speckle(ox, oy, ow, oh, 50); ctx.restore(); }
      ctx.textAlign = 'left';
      break;
    }


    /* FACTS: the ride as a nutrition-facts panel. Heavy black rules, the
       first stat as the "amount per ride" line, and a % column comparing
       each total with this sport's biggest in the loaded history. Paper
       stock, so it keeps its own colours. */
    case 'facts': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      const ink = '#111111';
      const hv = (wt, px) => `${wt} ${Math.max(1, Math.round(px))}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
      const fitF = (txt, maxW, px, wt) => { let f = Math.round(px); ctx.font = hv(wt, f); while (f > 4 && ctx.measureText(txt).width > maxW) { f--; ctx.font = hv(wt, f); } return f; };
      const pool = (typeof acts !== 'undefined' && Array.isArray(acts)) ? acts.filter(a => a.type === act.type) : [];
      const PCT = ['distance', 'moving_time', 'total_elevation_gain', 'kilojoules', 'calories', 'suffer_score', 'achievement_count'];
      const pctFor = k => { if (!PCT.includes(k) || pool.length < 3) return ''; const v = +act[k] || 0, m = Math.max(...pool.map(a => +a[k] || 0)); return v > 0 && m > 0 ? Math.round(v / m * 100) + '%' : ''; };
      const hero = selected[0], rest = selected.slice(1, 7);
      const pcts = rest.map(s => pctFor(s.key)), heroPct = hero ? pctFor(hero.key) : '', anyPct = !!heroPct || pcts.some(Boolean);
      const t = act.type || '', kind = /Run/.test(t) ? 'Run' : /Swim/.test(t) ? 'Swim' : /Walk|Hike/.test(t) ? 'Walk' : isRide(act) ? 'Ride' : 'Activity';
      const pw = Math.round(Math.min(W * 0.8, H * 0.6)), u = pw / 860, pad = Math.round(28 * u), iw = pw - pad * 2;
      const rowH = Math.round(62 * u), thin = Math.max(1, Math.round(2 * u)), thick = Math.max(2, Math.round(20 * u)), mid = Math.max(2, Math.round(9 * u));
      const titleH = Math.round(118 * u), subH = (hideTitle ? 0 : Math.round(42 * u)) + (hideDate ? 0 : Math.round(38 * u));
      const heroH = hero ? Math.round(122 * u) : 0, pctH = anyPct ? Math.round(42 * u) : Math.round(8 * u);
      const footH = Math.round((anyPct ? 84 : hideLogo ? 10 : 50) * u);
      const ph = pad + titleH + subH + Math.round(10 * u) + thick + heroH + mid + pctH + rest.length * rowH + mid + footH + pad;
      const hasRoute = polyline && polyline.length > 1 && !hideRoute, gapR = Math.round(44 * S);
      let rH = hasRoute ? Math.min(Math.round(H * 0.32), H - ph - P * 2 - gapR) : 0; if (rH < Math.round(80 * S)) rH = 0;
      const px = (W - pw) / 2, py = Math.round((H - ph - (rH ? rH + gapR : 0)) / 2);
      ctx.fillStyle = ink; ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(px + thin * 2, py + thin * 2, pw - thin * 4, ph - thin * 4);
      const x0 = px + pad; let y = py + pad, f;
      ctx.fillStyle = ink; ctx.textAlign = 'left';
      const tt = kind + ' Facts'; f = fitF(tt, iw, 104 * u, 900); ctx.letterSpacing = '-0.02em'; ctx.fillText(tt, x0 - Math.round(3 * u), y + f * 0.86); ctx.letterSpacing = '0px'; y += titleH;
      ctx.fillRect(x0, y - Math.round(14 * u), iw, thin);
      if (!hideTitle) { ctx.font = hv(700, 30 * u); ctx.textAlign = 'left'; ctx.fillText('Serving size', x0, y + Math.round(30 * u));
        const lw = ctx.measureText('Serving size').width + Math.round(24 * u), nm = act.name || 'Activity';
        fitF(nm, iw - lw, 30 * u, 900); ctx.textAlign = 'right'; ctx.fillText(nm, x0 + iw, y + Math.round(30 * u)); y += Math.round(42 * u); }
      if (!hideDate) { ctx.font = hv(400, 26 * u); ctx.textAlign = 'left'; ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + t, x0, y + Math.round(28 * u)); y += Math.round(38 * u); }
      y += Math.round(10 * u); ctx.fillRect(x0, y, iw, thick); y += thick;
      if (hero) { const { num, unit } = statVal(hero, act), v = num + (unit ? ' ' + unit : '');
        ctx.font = hv(700, 24 * u); ctx.textAlign = 'left'; ctx.fillText('Amount per ' + kind.toLowerCase(), x0, y + Math.round(32 * u));
        if (heroPct) { ctx.textAlign = 'right'; ctx.fillText(heroPct + ' of best*', x0 + iw, y + Math.round(32 * u)); }
        const vf = fitF(v, iw * 0.56, 76 * u, 900); ctx.textAlign = 'right'; ctx.fillText(v, x0 + iw, y + Math.round(108 * u));
        const vw = ctx.measureText(v).width; fitF(hero.label, iw - vw - Math.round(20 * u), 48 * u, 900); ctx.textAlign = 'left'; ctx.fillText(hero.label, x0, y + Math.round(108 * u)); y += heroH; }
      ctx.fillRect(x0, y, iw, mid); y += mid;
      if (anyPct) { ctx.font = hv(700, 24 * u); ctx.textAlign = 'right'; ctx.fillText('% of best*', x0 + iw, y + Math.round(30 * u)); }
      y += pctH;
      rest.forEach((s, i) => { const { num, unit } = statVal(s, act), by = y + rowH * 0.64;
        ctx.fillRect(x0, y, iw, thin);
        ctx.textAlign = 'left'; ctx.font = hv(800, 30 * u); ctx.fillText(s.label, x0, by);
        const lw = ctx.measureText(s.label + ' ').width; ctx.font = hv(400, 30 * u); ctx.fillText(num + (unit ? ' ' + unit : ''), x0 + lw, by);
        if (pcts[i]) { ctx.font = hv(800, 30 * u); ctx.textAlign = 'right'; ctx.fillText(pcts[i], x0 + iw, by); }
        y += rowH; });
      ctx.fillRect(x0, y, iw, mid); y += mid;
      ctx.font = hv(400, 20 * u); ctx.textAlign = 'left';
      if (anyPct) { ctx.fillText('* Compared with your biggest ' + (t || 'activity') + ' in the', x0, y + Math.round(30 * u)); ctx.fillText('loaded history.', x0, y + Math.round(56 * u)); }
      if (!hideLogo) { ctx.font = hv(900, 22 * u); ctx.letterSpacing = '0.12em'; ctx.textAlign = anyPct ? 'right' : 'left'; ctx.fillText('ASCENT', anyPct ? x0 + iw : x0, y + Math.round((anyPct ? 56 : 34) * u)); ctx.letterSpacing = '0px'; }
      if (rH) drawRoute(ctx, polyline, P, py + ph + gapR, W - P * 2, rH, sc.accent, Math.round(5 * S));
      ctx.textAlign = 'left';
      break;
    }

    /* POSTCARD: the back of a postcard. The title is the message with the
       route doodled under it, the stats go on the address lines, the first
       stat is the stamp's value and the date is the postmark. */
    case 'postcard': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      const serif = (wt, px, it) => `${it ? 'italic ' : ''}${wt} ${Math.max(1, Math.round(px))}px Georgia,"Times New Roman",serif`;
      const card = '#f4efe3', ink = '#2b2620', faint = '#857d70', ruleC = 'rgba(43,38,32,0.26)';
      const stampC = isPale(sc.accent) ? '#c2410c' : sc.accent;
      const pw = Math.round(W * 0.88), ph = Math.round(Math.min(H * 0.84, pw * 1.38)), px = (W - pw) / 2, py = (H - ph) / 2;
      const u = pw / 950, pad = Math.round(46 * u);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(0.012); ctx.translate(-W / 2, -H / 2);
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = Math.round(40 * S); ctx.shadowOffsetY = Math.round(14 * S);
      ctx.fillStyle = card; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, Math.round(8 * u)); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.fillStyle = faint; ctx.font = serif(400, 26 * u); ctx.letterSpacing = Math.round(10 * u) + 'px'; ctx.textAlign = 'center';
      ctx.fillText('POST CARD', px + pw / 2, py + pad + Math.round(22 * u)); ctx.letterSpacing = '0px';
      const top = py + pad + Math.round(66 * u), bot = py + ph - pad, divX = Math.round(px + pw * 0.5);
      ctx.fillStyle = ruleC; ctx.fillRect(divX, top, Math.max(1, Math.round(2 * u)), bot - top);
      // the stamp: perforated edge, the first stat as its value
      const sw = Math.round(pw * 0.25), sh = Math.round(sw * 1.22), sx = px + pw - pad - sw, sy = top;
      ctx.fillStyle = '#fbf8f1'; ctx.fillRect(sx, sy, sw, sh);
      const hr = Math.max(1, sw * 0.028), stp = hr * 2.7; ctx.fillStyle = card;
      for (let k = sx + stp / 2; k < sx + sw; k += stp) { ctx.beginPath(); ctx.arc(k, sy, hr, 0, Math.PI * 2); ctx.arc(k, sy + sh, hr, 0, Math.PI * 2); ctx.fill(); }
      for (let k = sy + stp / 2; k < sy + sh; k += stp) { ctx.beginPath(); ctx.arc(sx, k, hr, 0, Math.PI * 2); ctx.arc(sx + sw, k, hr, 0, Math.PI * 2); ctx.fill(); }
      const m = sw * 0.09; ctx.fillStyle = stampC; ctx.fillRect(sx + m, sy + m, sw - m * 2, sh - m * 2);
      const hero = selected[0];
      if (hero) { const { num, unit } = statVal(hero, act); let hf = Math.round(sw * 0.3); ctx.font = `900 ${hf}px -apple-system,sans-serif`;
        while (hf > 4 && ctx.measureText(num).width > sw - m * 3.4) { hf--; ctx.font = `900 ${hf}px -apple-system,sans-serif`; }
        ctx.fillStyle = '#fbf8f1'; ctx.textAlign = 'center'; ctx.fillText(num, sx + sw / 2, sy + sh * 0.56);
        if (unit) { ctx.font = `800 ${Math.round(sw * 0.1)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.1em'; ctx.fillText(unit.toUpperCase(), sx + sw / 2, sy + sh * 0.56 + sw * 0.16); ctx.letterSpacing = '0px'; } }
      if (!hideLogo) { ctx.fillStyle = '#fbf8f1'; ctx.font = `800 ${Math.round(sw * 0.075)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.16em'; ctx.textAlign = 'center'; ctx.fillText('ASCENT', sx + sw / 2, sy + m + sw * 0.13); ctx.letterSpacing = '0px'; }
      // the postmark: two rings with the date, wavy cancel lines running left
      const pr = sw * 0.4, pcx = sx - pr * 0.1, pcy = sy + sh * 0.72;
      ctx.strokeStyle = 'rgba(43,38,32,0.7)'; ctx.fillStyle = 'rgba(43,38,32,0.75)'; ctx.lineWidth = Math.max(1, Math.round(3 * u));
      ctx.beginPath(); ctx.arc(pcx, pcy, pr, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(pcx, pcy, pr * 0.8, 0, Math.PI * 2); ctx.stroke();
      if (!hideDate && act.start_date) { const d = new Date(act.start_date), mo = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()];
        ctx.textAlign = 'center'; ctx.font = `800 ${Math.round(pr * 0.3)}px -apple-system,sans-serif`; ctx.fillText(d.getDate() + ' ' + mo, pcx, pcy + pr * 0.06);
        ctx.font = `700 ${Math.round(pr * 0.2)}px -apple-system,sans-serif`; ctx.fillText(String(d.getFullYear()), pcx, pcy + pr * 0.36); }
      const wx1 = pcx - pr * 1.08, wx0 = Math.max(divX + pad * 0.6, wx1 - pw * 0.2);
      for (let k = -1.5; k <= 1.5; k++) { const wy = pcy + k * pr * 0.32; ctx.beginPath();
        for (let x = wx0; x <= wx1; x += Math.max(1, 2 * u)) { const yy = wy + Math.sin((x - wx0) / (pr * 0.22)) * pr * 0.07; x === wx0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy); } ctx.stroke(); }
      // address lines on the right carry the other stats
      const items = selected.slice(1, 6), y0 = sy + sh + Math.round(56 * u), colX = divX + pad * 0.7, colW = px + pw - pad - colX;
      const lineH = Math.max(Math.round(64 * u), Math.min(Math.round(130 * u), (bot - y0) / Math.max(items.length, 1)));
      items.forEach((s, i) => { const { num, unit } = statVal(s, act), yb = y0 + (i + 1) * lineH;
        ctx.fillStyle = ruleC; ctx.fillRect(colX, yb, colW, Math.max(1, Math.round(2 * u)));
        ctx.fillStyle = faint; ctx.font = serif(400, 19 * u); ctx.textAlign = 'left'; ctx.fillText(s.label, colX, yb - lineH * 0.56);
        const v = num + (unit ? ' ' + unit : ''); let vf = Math.round(Math.min(40 * u, lineH * 0.42)); ctx.font = serif(700, vf, true);
        while (vf > 4 && ctx.measureText(v).width > colW) { vf--; ctx.font = serif(700, vf, true); }
        ctx.fillStyle = ink; ctx.fillText(v, colX + Math.round(6 * u), yb - Math.round(10 * u)); });
      // the message on the left: title in a hand, date, then the route doodled below
      const mx = px + pad, mw = divX - pad * 0.7 - mx; let my = top + Math.round(16 * u);
      if (!hideTitle) { let tf = Math.round(54 * u), lines; const nm = act.name || 'Activity';
        const wrap = () => { const out = []; let cur = ''; for (const w of nm.split(/\s+/)) { const tt = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(tt).width > mw) { out.push(cur); cur = w; } else cur = tt; } if (cur) out.push(cur); return out; };
        do { ctx.font = serif(700, tf, true); lines = wrap(); if (lines.length <= 4 && lines.every(l => ctx.measureText(l).width <= mw)) break; tf--; } while (tf > 6);
        ctx.fillStyle = ink; ctx.textAlign = 'left'; lines.forEach(l => { my += tf * 1.18; ctx.fillText(l, mx, my); }); my += Math.round(18 * u); }
      if (!hideDate) { ctx.fillStyle = faint; ctx.font = serif(400, 26 * u, true); ctx.textAlign = 'left'; my += Math.round(30 * u); ctx.fillText((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || ''), mx, my); }
      if (polyline && polyline.length > 1 && !hideRoute) { const rt = my + Math.round(50 * u), rh = bot - rt; if (rh > Math.round(80 * u)) drawRoute(ctx, polyline, mx, rt, mw, rh, stampC, Math.max(1, Math.round(4 * u))); }
      ctx.restore();
      ctx.textAlign = 'left';
      break;
    }

    /* LABEL: each stat punched onto embossed label tape and stuck down at a
       slight angle under the route. Tilts and offsets are seeded by the
       activity id, so a card redraws the same way. */
    case 'label': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let seed = String(act.id || act.name || 'x').split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 1;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      let y = headBlock(P, sc.text, sc.muted, false);
      const items = selected.slice(0, 6).map(s => { const { num, unit } = statVal(s, act); return (s.label + '  ' + num + (unit ? ' ' + unit : '')).toUpperCase(); });
      const tapeH = Math.round(Math.min(100 * S, (H * 0.5) / Math.max(items.length, 1) * 0.78)), gap = Math.round(tapeH * 0.3);
      const stackTop = H - P - items.length * (tapeH + gap) + gap;
      const hasRoute = polyline && polyline.length > 1 && !hideRoute;
      if (hasRoute) { const rt = y + Math.round(40 * S), rh = stackTop - rt - Math.round(50 * S); if (rh > Math.round(100 * S)) drawRoute(ctx, polyline, P, rt, W - P * 2, rh, sc.accent, Math.round(6 * S)); }
      const second = isLightCard ? '#1a1a1a' : '#ece8df';
      const tf = (wt, px) => `${wt} ${Math.max(1, Math.round(px))}px "Arial Narrow","Roboto Condensed","Helvetica Neue",Arial,sans-serif`;
      items.forEach((txt, i) => {
        const col = i % 2 ? second : sc.accent, txtCol = isPale(col) ? '#1a1a1a' : '#ffffff';
        let fs = Math.round(tapeH * 0.5); ctx.font = tf(800, fs); ctx.letterSpacing = '0.08em';
        while (fs > 4 && ctx.measureText(txt).width + tapeH * 0.9 > W - P * 2) { fs--; ctx.font = tf(800, fs); }
        const tw = ctx.measureText(txt).width + tapeH * 0.9, ty = stackTop + i * (tapeH + gap);
        const tx = P + rnd() * Math.max(0, W - P * 2 - tw) * 0.5, ang = (rnd() - 0.5) * 0.06;
        ctx.save(); ctx.translate(tx + tw / 2, ty + tapeH / 2); ctx.rotate(ang);
        ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = Math.round(10 * S); ctx.shadowOffsetY = Math.round(4 * S);
        const c = tapeH * 0.12, x = -tw / 2, yy = -tapeH / 2;
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x + c, yy); ctx.lineTo(x + tw - c, yy); ctx.lineTo(x + tw, yy + c); ctx.lineTo(x + tw, yy + tapeH - c); ctx.lineTo(x + tw - c, yy + tapeH); ctx.lineTo(x + c, yy + tapeH); ctx.lineTo(x, yy + tapeH - c); ctx.lineTo(x, yy + c); ctx.closePath(); ctx.fill();
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        const g = ctx.createLinearGradient(0, yy, 0, yy + tapeH); g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.18)');
        ctx.fillStyle = g; ctx.fill();
        // raised letters: a dark offset under the face
        ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillText(txt, 0, fs * 0.36 + Math.max(1, Math.round(2 * S)));
        ctx.fillStyle = txtCol; ctx.fillText(txt, 0, fs * 0.36);
        ctx.letterSpacing = '0px'; ctx.restore();
      });
      ctx.textAlign = 'left';
      break;
    }

    /* CHRONO: a stopwatch stopped at the moving time. The long hand reads
       minutes, the lower dial hours and the upper dial seconds; the other
       stats are listed below. */
    case 'chrono': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      const mt = Math.round(act.moving_time || 0), hh = Math.floor(mt / 3600), mm = (mt % 3600) / 60, ss = mt % 60;
      const rest = selected.filter(s => s.key !== 'moving_time').slice(0, 3);
      // a compact watch anchored to the bottom: readout just above the stats row
      const R = Math.round(220 * S), ry = ST_Y - Math.round(214 * S);
      const cx = W / 2, cy = ry - Math.round(60 * S) - R * 1.08;
      const face = '#f1eee6', inkC = '#1b1a18', hand = isPale(sc.accent) ? '#c2410c' : sc.accent;
      // crown and case
      ctx.fillStyle = '#3a3a3d'; ctx.fillRect(cx - R * 0.09, cy - R * 1.2, R * 0.18, R * 0.16); ctx.beginPath(); ctx.roundRect(cx - R * 0.16, cy - R * 1.28, R * 0.32, R * 0.1, R * 0.03); ctx.fill();
      const cg = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R); cg.addColorStop(0, '#5b5b60'); cg.addColorStop(0.5, '#2a2a2d'); cg.addColorStop(1, '#4a4a4f');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, R * 1.08, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = face; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      // 60 ticks, numbers every 5
      for (let k = 0; k < 60; k++) { const a = k / 60 * Math.PI * 2 - Math.PI / 2, long = k % 5 === 0, r1 = R * (long ? 0.84 : 0.9);
        ctx.strokeStyle = inkC; ctx.lineWidth = Math.max(1, R * (long ? 0.016 : 0.007)); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * R * 0.95, cy + Math.sin(a) * R * 0.95); ctx.stroke();
        if (long) { ctx.fillStyle = inkC; ctx.font = `800 ${Math.round(R * 0.1)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.fillText(String(k || 60), cx + Math.cos(a) * R * 0.72, cy + Math.sin(a) * R * 0.72 + R * 0.036); } }
      const sub = (scx, scy, r, frac, n, lbl) => {
        ctx.strokeStyle = withAlpha(inkC, 0x99); ctx.lineWidth = Math.max(1, R * 0.008); ctx.beginPath(); ctx.arc(scx, scy, r, 0, Math.PI * 2); ctx.stroke();
        for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 - Math.PI / 2; ctx.beginPath(); ctx.moveTo(scx + Math.cos(a) * r * 0.78, scy + Math.sin(a) * r * 0.78); ctx.lineTo(scx + Math.cos(a) * r * 0.95, scy + Math.sin(a) * r * 0.95); ctx.stroke(); }
        ctx.fillStyle = withAlpha(inkC, 0xaa); ctx.font = `700 ${Math.round(r * 0.26)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.fillText(lbl, scx, scy + r * 0.5);
        const a = frac * Math.PI * 2 - Math.PI / 2; ctx.strokeStyle = inkC; ctx.lineWidth = Math.max(1, R * 0.014); ctx.beginPath(); ctx.moveTo(scx, scy); ctx.lineTo(scx + Math.cos(a) * r * 0.8, scy + Math.sin(a) * r * 0.8); ctx.stroke();
        ctx.fillStyle = inkC; ctx.beginPath(); ctx.arc(scx, scy, R * 0.02, 0, Math.PI * 2); ctx.fill(); };
      sub(cx, cy + R * 0.4, R * 0.22, (hh % 12) / 12 + mm / 720, 12, 'HRS');
      sub(cx, cy - R * 0.4, R * 0.22, ss / 60, 12, 'SEC');
      const a = mm / 60 * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = hand; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1, R * 0.025);
      ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * R * 0.18, cy - Math.sin(a) * R * 0.18); ctx.lineTo(cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * 0.9); ctx.stroke(); ctx.lineCap = 'butt';
      ctx.fillStyle = hand; ctx.beginPath(); ctx.arc(cx, cy, R * 0.05, 0, Math.PI * 2); ctx.fill();
      // the readout
      ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.12em'; ctx.textAlign = 'center'; ctx.fillText('MOVING TIME', cx, ry); ctx.letterSpacing = '0px';
      const rd = `${hh}:${String(Math.floor(mm)).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
      ctx.fillStyle = sc.text; ctx.font = `800 ${Math.round(72 * S)}px "SF Mono",Menlo,Consolas,monospace`; ctx.fillText(rd, cx, ry + Math.round(94 * S));
      rewindStats(ST_Y, rest);
      ctx.textAlign = 'left';
      break;
    }

    /* GAUGE: normalized power on a dial that runs to 1.5 x FTP with the
       arc painted in the training zones, so the needle shows how hard the
       ride was for this rider. IF, TSS and VI underneath. */
    case 'gauge': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      const pp = typeof ridePower === 'function' ? ridePower(act) : null;
      const rest = selected.filter(s => !['norm_power', 'average_watts', 'intensity', 'tss'].includes(s.key)).slice(0, 3);
      if (pp && pp.ftp && typeof POWER_ZONES !== 'undefined') {
        const val = pp.np || pp.avg, span = 1.5 * pp.ftp, sweep = Math.PI * 4 / 3, a0 = Math.PI * 5 / 6;
        const angOf = v => a0 + Math.min(Math.max(v, 0), span) / span * sweep;
        // a compact dial anchored to the bottom: IF / TSS / VI sit just above
        // the stats row and the dial just above them
        const R = Math.round(250 * S), my = ST_Y - Math.round(164 * S);
        const cx = W / 2, cy = my - Math.round(130 * S) - R * 0.46, lw = R * 0.13;
        // zone bands
        let lo = 0; ctx.lineWidth = lw; ctx.lineCap = 'butt';
        POWER_ZONES.forEach(z => { const hi = Math.min(z.hi * pp.ftp, span); if (hi > lo) { ctx.strokeStyle = z.color; ctx.beginPath(); ctx.arc(cx, cy, R, angOf(lo) + 0.012, angOf(hi) - 0.012); ctx.stroke(); } lo = hi; });
        // FTP mark
        const fa = angOf(pp.ftp); ctx.strokeStyle = sc.text; ctx.lineWidth = Math.max(1, Math.round(4 * S));
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(fa) * (R - lw * 0.7), cy + Math.sin(fa) * (R - lw * 0.7)); ctx.lineTo(cx + Math.cos(fa) * (R + lw * 0.7), cy + Math.sin(fa) * (R + lw * 0.7)); ctx.stroke();
        ctx.fillStyle = sc.muted; ctx.font = F(18, 700); ctx.textAlign = 'center'; ctx.fillText('FTP ' + Math.round(pp.ftp), cx + Math.cos(fa) * (R + lw * 1.6), cy + Math.sin(fa) * (R + lw * 1.6) + Math.round(6 * S));
        // scale ends
        ctx.font = F(18, 600); ctx.fillText('0', cx + Math.cos(a0) * (R + lw * 1.3), cy + Math.sin(a0) * (R + lw * 1.3) + Math.round(16 * S));
        ctx.fillText(Math.round(span) + ' W', cx + Math.cos(a0 + sweep) * (R + lw * 1.3), cy + Math.sin(a0 + sweep) * (R + lw * 1.3) + Math.round(16 * S));
        // needle
        const na = angOf(val); ctx.strokeStyle = sc.text; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1, Math.round(7 * S));
        ctx.beginPath(); ctx.moveTo(cx - Math.cos(na) * R * 0.12, cy - Math.sin(na) * R * 0.12); ctx.lineTo(cx + Math.cos(na) * (R - lw * 0.2), cy + Math.sin(na) * (R - lw * 0.2)); ctx.stroke(); ctx.lineCap = 'butt';
        ctx.fillStyle = sc.text; ctx.beginPath(); ctx.arc(cx, cy, R * 0.06, 0, Math.PI * 2); ctx.fill();
        // readout inside the open bottom of the dial
        const z = powerZoneFor(val, pp.ftp);
        ctx.fillStyle = sc.text; ctx.font = `900 ${Math.round(R * 0.3)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.letterSpacing = '-0.03em';
        ctx.fillText(Math.round(val) + '', cx, cy + R * 0.46); ctx.letterSpacing = '0px';
        ctx.fillStyle = sc.muted; ctx.font = F(22, 600); ctx.fillText((pp.np ? 'Normalized power' : 'Avg power') + ', W', cx, cy + R * 0.46 + Math.round(36 * S));
        ctx.fillStyle = POWER_ZONES[z].color; ctx.font = F(22, 800); ctx.fillText('Z' + (z + 1) + ' ' + POWER_ZONES[z].name, cx, cy + R * 0.46 + Math.round(70 * S));
        // IF / TSS / VI
        const mets = [['IF', pp.if ? pp.if.toFixed(2) : null], ['TSS', pp.tss ? Math.round(pp.tss) + '' : null], ['VI', pp.vi ? pp.vi.toFixed(2) : null], ['Avg', Math.round(pp.avg) + ' W']].filter(m => m[1]).slice(0, 3);
        const cw = (W - P * 2) / mets.length;
        mets.forEach(([k, v], i) => { const mx = P + cw * (i + 0.5);
          ctx.fillStyle = sc.muted; ctx.font = F(20, 700); ctx.letterSpacing = '0.1em'; ctx.fillText(k, mx, my); ctx.letterSpacing = '0px';
          ctx.fillStyle = sc.text; ctx.font = F(44, 800); ctx.fillText(v, mx, my + Math.round(50 * S)); });
      } else noPower(y, CH_B, act.device_watts ? 'Not enough power rides yet to estimate FTP' : 'No power-meter data on this activity');
      rewindStats(ST_Y, rest);
      ctx.textAlign = 'left';
      break;
    }

    /* ZONES: where the ride's time went, one bar per power zone with the
       time and share, NP / IF / TSS across the top. Seconds are counted the
       way the Power page counts them (pcSeconds holds each sample). */
    case 'zones': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      const pp = typeof ridePower === 'function' ? ridePower(act) : null, secs = powerSecs();
      if (pp && pp.ftp && secs && typeof POWER_ZONES !== 'undefined') {
        const t = POWER_ZONES.map(() => 0); for (let i = 0; i < secs.length; i++) if (secs[i] > 0) t[powerZoneFor(secs[i], pp.ftp)]++;
        const tot = t.reduce((a, b) => a + b, 0) || 1, mx = Math.max(...t) || 1;
        const mets = [[pp.np ? 'NP' : 'AVG', Math.round(pp.np || pp.avg) + ' W'], ['IF', pp.if ? pp.if.toFixed(2) : '–'], ['TSS', pp.tss ? Math.round(pp.tss) + '' : '–']];
        y += Math.round(50 * S); const cw = (W - P * 2) / 3;
        mets.forEach(([k, v], i) => { const x = P + cw * i;
          ctx.fillStyle = sc.accent; ctx.font = F(20, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText(k, x, y); ctx.letterSpacing = '0px';
          ctx.fillStyle = sc.text; ctx.font = F(60, 900); ctx.fillText(v, x, y + Math.round(66 * S)); });
        y += Math.round(110 * S);
        ctx.fillStyle = sc.muted; ctx.font = F(24, 500); ctx.textAlign = 'left'; ctx.fillText('Zones from your estimated FTP, ' + Math.round(pp.ftp) + ' W', P, y);
        // one rounded column per zone in the bottom chart band, time over each
        const dur = s => s >= 3600 ? Math.floor(s / 3600) + 'h ' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') + 'm' : s >= 60 ? Math.round(s / 60) + 'm' : s + 's';
        const gap = Math.round(14 * S), bw = (W - P * 2 - gap * 6) / 7, cBot = CH_B, cTop = Math.max(y + Math.round(80 * S), CH_T), room = cBot - cTop - Math.round(40 * S);
        POWER_ZONES.forEach((z, i) => { const x = P + i * (bw + gap), h = t[i] ? Math.max(Math.round(8 * S), room * t[i] / mx) : Math.round(4 * S);
          ctx.fillStyle = t[i] ? z.color : withAlpha(sc.muted, 0x33); ctx.beginPath(); ctx.roundRect(x, cBot - h, bw, h, Math.min(Math.round(10 * S), h / 2)); ctx.fill();
          ctx.textAlign = 'center'; ctx.fillStyle = sc.text; ctx.font = F(24, 800); ctx.fillText(dur(t[i]), x + bw / 2, cBot - h - Math.round(12 * S));
          ctx.fillStyle = sc.muted; ctx.font = F(20, 700); ctx.fillText('Z' + (i + 1), x + bw / 2, cBot + Math.round(30 * S)); });
      } else noPower(y, CH_B, !act.device_watts ? 'No power-meter data on this activity' : !(pp && pp.ftp) ? 'Not enough power rides yet to estimate FTP' : 'Loading power…');
      rewindStats(ST_Y);
      ctx.textAlign = 'left';
      break;
    }

    /* PEAKS: the ride's best average power from 5 s up to 60 min, drawn as
       a power-duration curve on a log time axis with each point labelled. */
    case 'peaks': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      const w = currentStreams && currentStreams.watts && currentStreams.watts.data, tm = currentStreams && currentStreams.time && currentStreams.time.data;
      const best = (w && w.length > 10 && typeof _pcBestFromStreams === 'function') ? _pcBestFromStreams(w, tm) : null;
      const span = (tm && tm.length) ? tm[tm.length - 1] : (act.elapsed_time || act.moving_time || 0);
      const wins = best ? PC_WINDOWS.filter(k => best[k] && k <= span) : [];
      const rest = selected.filter(s => !['max_watts'].includes(s.key)).slice(0, 3);
      if (wins.length >= 2) {
        const pp = typeof ridePower === 'function' ? ridePower(act) : null;
        const heroK = wins.includes(1200) ? 1200 : wins[wins.length - 1], hv = best[heroK];
        y += Math.round(40 * S);
        ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText('BEST ' + PC_LABELS[heroK].toUpperCase(), P, y); ctx.letterSpacing = '0px';
        const hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`; ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em';
        ctx.fillText(String(hv), P - Math.round(6 * S), y + hs * 0.95); ctx.letterSpacing = '0px';
        const nw = ctx.measureText(String(hv)).width; ctx.fillStyle = sc.muted; ctx.font = F(44, 600);
        const wkg = (typeof athWeightKnown === 'function' && athWeightKnown()) ? ' · ' + (hv / athWeightKnown()).toFixed(1) + ' W/kg' : '';
        ctx.fillText('W' + wkg, P + nw + Math.round(12 * S), y + hs * 0.95);
        y += hs + Math.round(40 * S);
        const cX = P, cW = W - P * 2, cBot = CH_B, cTop = Math.max(y + Math.round(60 * S), CH_T), cH = cBot - cTop;
        const lx = k => cX + (Math.log(k) - Math.log(5)) / (Math.log(3600) - Math.log(5)) * cW;
        const top = Math.max(...wins.map(k => best[k])) * 1.12, ly = v => cBot - v / top * cH;
        // grid at each window
        ctx.strokeStyle = withAlpha(sc.muted, 0x33); ctx.lineWidth = Math.max(1, Math.round(2 * S));
        PC_WINDOWS.forEach(k => { ctx.beginPath(); ctx.moveTo(lx(k), cTop); ctx.lineTo(lx(k), cBot); ctx.stroke();
          ctx.fillStyle = wins.includes(k) ? sc.muted : withAlpha(sc.muted, 0x66); ctx.font = F(18, 600); ctx.textAlign = 'center'; ctx.fillText(PC_LABELS[k], lx(k), cBot + Math.round(34 * S)); });
        if (pp && pp.ftp && pp.ftp < top) { const fy = ly(pp.ftp); ctx.setLineDash([Math.round(10 * S), Math.round(8 * S)]); ctx.strokeStyle = sc.muted;
          ctx.beginPath(); ctx.moveTo(cX, fy); ctx.lineTo(cX + cW, fy); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = sc.muted; ctx.font = F(16, 600); ctx.textAlign = 'right'; ctx.fillText('FTP ' + Math.round(pp.ftp) + ' W', cX + cW, fy - Math.round(8 * S)); }
        const pts = wins.map(k => [lx(k), ly(best[k])]);
        const g = ctx.createLinearGradient(0, cTop, 0, cBot); g.addColorStop(0, withAlpha(sc.accent, 0x55)); g.addColorStop(1, withAlpha(sc.accent, 0x00));
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(pts[0][0], cBot); pts.forEach(p => ctx.lineTo(p[0], p[1])); ctx.lineTo(pts[pts.length - 1][0], cBot); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = sc.accent; ctx.lineWidth = Math.max(1, Math.round(6 * S)); ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
        wins.forEach((k, i) => { const [px2, py2] = pts[i];
          ctx.fillStyle = baseBg; ctx.beginPath(); ctx.arc(px2, py2, Math.round(11 * S), 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = sc.accent; ctx.lineWidth = Math.max(1, Math.round(5 * S)); ctx.stroke();
          ctx.fillStyle = sc.text; ctx.font = F(k === heroK ? 30 : 24, 800); ctx.textAlign = i === 0 ? 'left' : i === wins.length - 1 ? 'right' : 'center';
          ctx.fillText(best[k] + ' W', px2 + (i === 0 ? -Math.round(8 * S) : i === wins.length - 1 ? Math.round(8 * S) : 0), py2 - Math.round(24 * S)); });
      } else noPower(y, CH_B, !act.device_watts ? 'No power-meter data on this activity' : 'Loading power…');
      rewindStats(ST_Y, rest);
      ctx.textAlign = 'left';
      break;
    }

    /* CALENDAR: a tear-off desk calendar page for the day of the ride: the
       month on a coloured band, the day number set huge, then the ride as
       that day's entry. Paper stock, so it keeps its own colours. */
    case 'calendar': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBgDark; ctx.fillRect(0, 0, W, H); }
      const paper = '#fbfaf7', ink = '#1d1b18', faint = '#837d72', band = isPale(sc.accent) ? '#c2410c' : sc.accent;
      const pw = Math.round(Math.min(W * 0.82, H * 0.62)), ph = Math.round(Math.min(H * 0.86, pw * 1.45)), px = (W - pw) / 2, py = (H - ph) / 2 + Math.round(10 * S);
      const u = pw / 900, pad = Math.round(54 * u);
      // the date as the athlete saw it: start_date_local is local time written as UTC
      const loc = act.start_date_local || act.start_date || '', lm = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(loc);
      const d = lm ? new Date(Date.UTC(+lm[1], +lm[2] - 1, +lm[3])) : null;
      const MON = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
      const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = Math.round(40 * S); ctx.shadowOffsetY = Math.round(14 * S);
      ctx.fillStyle = paper; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, Math.round(14 * u)); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      const bandH = Math.round(150 * u);
      ctx.save(); ctx.beginPath(); ctx.roundRect(px, py, pw, ph, Math.round(14 * u)); ctx.clip(); ctx.fillStyle = band; ctx.fillRect(px, py, pw, bandH); ctx.restore();
      // binding rings
      [0.28, 0.72].forEach(f => { const rx = px + pw * f; ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(rx, py + Math.round(34 * u), Math.round(14 * u), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3b3b3f'; ctx.beginPath(); ctx.roundRect(rx - Math.round(9 * u), py - Math.round(30 * u), Math.round(18 * u), Math.round(66 * u), Math.round(9 * u)); ctx.fill(); });
      ctx.fillStyle = isPale(band) ? ink : '#ffffff'; ctx.textAlign = 'center'; ctx.font = `900 ${Math.round(56 * u)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.12em';
      const bandTxt = hideDate || !d ? (act.type || 'ACTIVITY').toUpperCase() : MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
      ctx.fillText(bandTxt, px + pw / 2, py + bandH * 0.68); ctx.letterSpacing = '0px';
      // the day, or the first stat when the date is hidden
      let y = py + bandH;
      const big = hideDate || !d ? (selected[0] ? statVal(selected[0], act).num : '') : String(d.getUTCDate());
      let bf = Math.round(330 * u); ctx.font = `900 ${bf}px -apple-system,sans-serif`; while (bf > 8 && ctx.measureText(big).width > pw - pad * 2) { bf--; ctx.font = `900 ${bf}px -apple-system,sans-serif`; }
      ctx.fillStyle = ink; ctx.letterSpacing = '-0.04em'; ctx.fillText(big, px + pw / 2, y + bf * 0.86 + Math.round(30 * u)); ctx.letterSpacing = '0px';
      y += bf * 0.86 + Math.round(30 * u);
      ctx.fillStyle = faint; ctx.font = `600 ${Math.round(40 * u)}px -apple-system,sans-serif`;
      const sub = hideDate || !d ? (selected[0] ? (selected[0].label + (statVal(selected[0], act).unit ? ', ' + statVal(selected[0], act).unit : '')) : '') : DAY[d.getUTCDay()];
      ctx.fillText(sub, px + pw / 2, y + Math.round(58 * u)); y += Math.round(100 * u);
      // perforation
      ctx.strokeStyle = 'rgba(29,27,24,0.3)'; ctx.lineWidth = Math.max(1, Math.round(3 * u)); ctx.setLineDash([Math.round(4 * u), Math.round(10 * u)]);
      ctx.beginPath(); ctx.moveTo(px + Math.round(20 * u), y); ctx.lineTo(px + pw - Math.round(20 * u), y); ctx.stroke(); ctx.setLineDash([]);
      y += Math.round(44 * u);
      // the entry: start time and name, then the stats in two columns
      ctx.textAlign = 'left';
      if (lm && !hideDate) { ctx.fillStyle = band; ctx.font = `800 ${Math.round(32 * u)}px "SF Mono",Menlo,Consolas,monospace`; ctx.fillText(lm[4] + ':' + lm[5], px + pad, y + Math.round(34 * u)); }
      if (!hideTitle) { const tx = px + pad + (lm && !hideDate ? Math.round(130 * u) : 0), nm = act.name || 'Activity';
        let nf = Math.round(38 * u); ctx.font = `800 ${nf}px -apple-system,sans-serif`; while (nf > 6 && ctx.measureText(nm).width > px + pw - pad - tx) { nf--; ctx.font = `800 ${nf}px -apple-system,sans-serif`; }
        ctx.fillStyle = ink; ctx.fillText(nm, tx, y + Math.round(34 * u)); }
      if ((lm && !hideDate) || !hideTitle) y += Math.round(76 * u);
      const items = (hideDate || !d ? selected.slice(1) : selected).slice(0, 6), colW = (pw - pad * 2) / 2, cellH = Math.round(96 * u);
      items.forEach((s, i) => { const { num, unit } = statVal(s, act), cx0 = px + pad + (i % 2) * colW, cy0 = y + Math.floor(i / 2) * cellH;
        ctx.fillStyle = faint; ctx.font = `600 ${Math.round(22 * u)}px -apple-system,sans-serif`; ctx.fillText(s.label, cx0, cy0 + Math.round(24 * u));
        ctx.fillStyle = ink; ctx.font = `800 ${Math.round(44 * u)}px -apple-system,sans-serif`; ctx.fillText(num + (unit ? ' ' + unit : ''), cx0, cy0 + Math.round(74 * u)); });
      y += Math.ceil(items.length / 2) * cellH + Math.round(20 * u);
      const rh = py + ph - pad - y;
      if (polyline && polyline.length > 1 && !hideRoute && rh > Math.round(110 * u)) drawRoute(ctx, polyline, px + pad, y, pw - pad * 2, rh, band, Math.max(1, Math.round(5 * u)));
      if (!hideLogo) { ctx.fillStyle = faint; ctx.font = `800 ${Math.round(18 * u)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.16em'; ctx.textAlign = 'right'; ctx.fillText('ASCENT', px + pw - pad, py + ph - Math.round(26 * u)); ctx.letterSpacing = '0px'; }
      ctx.textAlign = 'left';
      break;
    }

    /* PIXEL: the route rasterised onto a coarse grid of square pixels, the
       cells it passes through lit in the accent, stats in a monospace list. */
    case 'pixel': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const mono = (wt, px) => `${wt} ${Math.max(1, Math.round(px))}px "SF Mono",Menlo,Consolas,"Courier New",monospace`;
      let y = SAFE_T;
      if (!hideLogo) { ctx.fillStyle = sc.accent; ctx.font = mono(800, 22 * S); ctx.letterSpacing = '0.2em'; ctx.textAlign = 'left'; ctx.fillText('ASCENT', P, y + Math.round(22 * S)); ctx.letterSpacing = '0px'; y += Math.round(60 * S); }
      if (!hideTitle) { const nm = (act.name || 'Activity').toUpperCase(); let f = Math.round(54 * S); ctx.font = mono(800, f); while (f > 6 && ctx.measureText(nm).width > W - P * 2) { f--; ctx.font = mono(800, f); }
        ctx.fillStyle = sc.text; ctx.fillText(nm, P, y + f); y += f + Math.round(16 * S); }
      if (!hideDate) { ctx.fillStyle = sc.muted; ctx.font = mono(600, 22 * S); ctx.fillText(((act.start_date ? fmtDt(act.start_date) : '') + ' · ' + (act.type || '')).toUpperCase(), P, y + Math.round(24 * S)); y += Math.round(44 * S); }
      const items = selected.slice(0, 4), rowH = Math.round(60 * S), listTop = Math.round(H * 0.95) - items.length * rowH;   // compact grid + list at the bottom
      if (polyline && polyline.length > 1 && !hideRoute) {
        const areaH = Math.round(420 * S), top = Math.max(y + Math.round(40 * S), listTop - Math.round(40 * S) - areaH), areaW = W - P * 2;
        const N = 30, cell = areaW / N, rows = Math.max(4, Math.floor(areaH / cell));
        const lat0 = polyline.reduce((a, p) => a + p[0], 0) / polyline.length, k = Math.cos(lat0 * Math.PI / 180);
        const xs = polyline.map(p => p[1] * k), ys = polyline.map(p => -p[0]);
        const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
        const sc2 = Math.min((N - 2) / Math.max(maxX - minX, 1e-9), (rows - 2) / Math.max(maxY - minY, 1e-9));
        const ox = (N - (maxX - minX) * sc2) / 2, oy = (rows - (maxY - minY) * sc2) / 2;
        const gx = i => (xs[i] - minX) * sc2 + ox, gy = i => (ys[i] - minY) * sc2 + oy;
        const lit = new Set();
        for (let i = 0; i < xs.length - 1; i++) { const x0 = gx(i), y0 = gy(i), x1 = gx(i + 1), y1 = gy(i + 1), n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3));
          for (let j = 0; j <= n; j++) lit.add(Math.floor(x0 + (x1 - x0) * j / n) + ',' + Math.floor(y0 + (y1 - y0) * j / n)); }
        const gTop = top + (areaH - rows * cell) / 2, g = Math.max(1, cell * 0.12);
        for (let r = 0; r < rows; r++) for (let c = 0; c < N; c++) {
          const on = lit.has(c + ',' + r); ctx.fillStyle = on ? sc.accent : withAlpha(sc.muted, 0x1c);
          ctx.fillRect(P + c * cell + g / 2, gTop + r * cell + g / 2, cell - g, cell - g); }
        const s0 = Math.floor(gx(0)) , r0 = Math.floor(gy(0)); ctx.fillStyle = sc.text; ctx.fillRect(P + s0 * cell + g / 2, gTop + r0 * cell + g / 2, cell - g, cell - g);
      }
      items.forEach((s, i) => { const { num, unit } = statVal(s, act), ry = listTop + i * rowH, lbl = s.label.toUpperCase(), val = (num + (unit ? ' ' + unit : '')).toUpperCase();
        ctx.font = mono(700, 26 * S); ctx.textAlign = 'left'; ctx.fillStyle = sc.muted; ctx.fillText(lbl, P, ry + rowH * 0.6);
        const lw = ctx.measureText(lbl).width; ctx.font = mono(800, 34 * S); const vw = ctx.measureText(val).width;
        ctx.fillStyle = withAlpha(sc.muted, 0x66); ctx.font = mono(700, 26 * S); const dot = ctx.measureText('.').width;
        const dots = Math.max(0, Math.floor((W - P * 2 - lw - vw - Math.round(24 * S)) / dot)); ctx.fillText(' ' + '.'.repeat(Math.max(0, dots - 1)), P + lw, ry + rowH * 0.6);
        ctx.fillStyle = sc.text; ctx.font = mono(800, 34 * S); ctx.textAlign = 'right'; ctx.fillText(val, W - P, ry + rowH * 0.62); });
      ctx.textAlign = 'left';
      break;
    }

    /* BLUEPRINT: the route as a technical drawing on blueprint paper, with
       dimension lines giving its real east-west and north-south extent and
       the stats in a drawing title block. Keeps its own colours. */
    case 'blueprint': {
      const bp = '#1b4f8a', line = 'rgba(235,244,255,0.92)', faintL = 'rgba(235,244,255,0.55)';
      const mono = (wt, px) => `${wt} ${Math.max(1, Math.round(px))}px "SF Mono",Menlo,Consolas,"Courier New",monospace`;
      if (!skipBg && !isTransp) { ctx.fillStyle = bp; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,0.06)'; const gs = Math.round(36 * S); for (let x = 0; x < W; x += gs) ctx.fillRect(x, 0, Math.max(1, S), H); for (let yy = 0; yy < H; yy += gs) ctx.fillRect(0, yy, W, Math.max(1, S)); }
      const m = Math.round(44 * S); ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, Math.round(3 * S)); ctx.strokeRect(m, m, W - m * 2, H - m * 2);
      ctx.lineWidth = Math.max(1, Math.round(1.5 * S)); ctx.strokeRect(m + Math.round(10 * S), m + Math.round(10 * S), W - m * 2 - Math.round(20 * S), H - m * 2 - Math.round(20 * S));
      // title block across the bottom
      const items = selected.slice(0, 6), inX = m + Math.round(10 * S), inW = W - inX * 2, rowH = Math.round(70 * S);
      const headRows = (hideTitle ? 0 : 1) + (hideDate ? 0 : 1), tbH = headRows * rowH + Math.ceil(items.length / 2) * rowH + (hideLogo ? 0 : rowH * 0.7);
      const tbY = H - inX - tbH;
      ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.strokeRect(inX, tbY, inW, tbH);
      let ry = tbY; ctx.textAlign = 'left';
      const cellTxt = (lbl, val, x, w, yy, big) => { ctx.fillStyle = faintL; ctx.font = mono(600, 16 * S); ctx.fillText(lbl, x + Math.round(16 * S), yy + Math.round(24 * S));
        let f = Math.round((big ? 34 : 30) * S); ctx.font = mono(800, f); while (f > 5 && ctx.measureText(val).width > w - Math.round(32 * S)) { f--; ctx.font = mono(800, f); }
        ctx.fillStyle = line; ctx.fillText(val, x + Math.round(16 * S), yy + rowH - Math.round(14 * S)); };
      const hline = yy => { ctx.fillStyle = line; ctx.fillRect(inX, yy, inW, Math.max(1, Math.round(2 * S))); };
      if (!hideTitle) { cellTxt('TITLE', (act.name || 'Activity').toUpperCase(), inX, inW, ry, true); ry += rowH; hline(ry); }
      if (!hideDate) { cellTxt('DATE', (act.start_date ? fmtDt(act.start_date) : '').toUpperCase(), inX, inW / 2, ry); cellTxt('TYPE', (act.type || '').toUpperCase(), inX + inW / 2, inW / 2, ry);
        ctx.fillRect(inX + inW / 2, ry, Math.max(1, Math.round(2 * S)), rowH); ry += rowH; hline(ry); }
      items.forEach((s, i) => { const { num, unit } = statVal(s, act), cx0 = inX + (i % 2) * inW / 2, cy0 = ry + Math.floor(i / 2) * rowH;
        cellTxt(s.label.toUpperCase(), (num + (unit ? ' ' + unit : '')).toUpperCase(), cx0, inW / 2, cy0);
        if (i % 2) { ctx.fillStyle = line; ctx.fillRect(inX + inW / 2, cy0, Math.max(1, Math.round(2 * S)), rowH); }
        if (i % 2 || i === items.length - 1) hline(cy0 + rowH); });
      if (items.length % 2) { ctx.fillStyle = line; ctx.fillRect(inX + inW / 2, ry + Math.floor((items.length - 1) / 2) * rowH, Math.max(1, Math.round(2 * S)), rowH); }
      if (!hideLogo) { ctx.fillStyle = faintL; ctx.font = mono(700, 16 * S); ctx.textAlign = 'right'; ctx.letterSpacing = '0.1em'; ctx.fillText('DRAWN BY ASCENT', inX + inW - Math.round(16 * S), tbY + tbH - Math.round(16 * S)); ctx.letterSpacing = '0px'; }
      // the drawing, with its real extent dimensioned
      if (polyline && polyline.length > 1 && !hideRoute) {
        const top = inX + Math.round(70 * S), bot = tbY - Math.round(130 * S), left = inX + Math.round(110 * S), right = W - inX - Math.round(60 * S);
        const lats = polyline.map(p => p[0]), lngs = polyline.map(p => p[1]);
        const la0 = Math.min(...lats), la1 = Math.max(...lats), ln0 = Math.min(...lngs), ln1 = Math.max(...lngs), k = Math.cos((la0 + la1) / 2 * Math.PI / 180);
        const ew = (ln1 - ln0) * k * 111320, ns = (la1 - la0) * 111320;
        const sc2 = Math.min((right - left) / Math.max(ew, 1), (bot - top) / Math.max(ns, 1)), dw = ew * sc2, dh = ns * sc2;
        const dx = left + (right - left - dw) / 2, dy = top + (bot - top - dh) / 2;
        if (bot - top > Math.round(120 * S)) {
          // drawn here rather than with drawRoute so the dimension lines match the drawing exactly
          const tx = p => dx + (p[1] - ln0) * k * 111320 * sc2, ty = p => dy + (la1 - p[0]) * 111320 * sc2;
          ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, Math.round(3 * S)); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.beginPath(); polyline.forEach((p, i) => i ? ctx.lineTo(tx(p), ty(p)) : ctx.moveTo(tx(p), ty(p))); ctx.stroke();
          const arrow = (x0, y0, x1, y1) => { const a = Math.atan2(y1 - y0, x1 - x0), L = Math.round(14 * S);
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
            [[x0, y0, a + Math.PI], [x1, y1, a]].forEach(([x, yy, b]) => { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x - Math.cos(b - 0.35) * L, yy - Math.sin(b - 0.35) * L); ctx.moveTo(x, yy); ctx.lineTo(x - Math.cos(b + 0.35) * L, yy - Math.sin(b + 0.35) * L); ctx.stroke(); }); };
          ctx.strokeStyle = faintL; ctx.lineWidth = Math.max(1, Math.round(1.5 * S)); ctx.setLineDash([Math.round(6 * S), Math.round(6 * S)]);
          const by = dy + dh + Math.round(56 * S), bx = dx - Math.round(56 * S);
          ctx.beginPath(); ctx.moveTo(dx, dy + dh + Math.round(8 * S)); ctx.lineTo(dx, by + Math.round(12 * S)); ctx.moveTo(dx + dw, dy + dh + Math.round(8 * S)); ctx.lineTo(dx + dw, by + Math.round(12 * S));
          ctx.moveTo(dx - Math.round(8 * S), dy); ctx.lineTo(bx - Math.round(12 * S), dy); ctx.moveTo(dx - Math.round(8 * S), dy + dh); ctx.lineTo(bx - Math.round(12 * S), dy + dh); ctx.stroke(); ctx.setLineDash([]);
          ctx.strokeStyle = line; arrow(dx, by, dx + dw, by); arrow(bx, dy, bx, dy + dh);
          ctx.fillStyle = line; ctx.font = mono(700, 20 * S); ctx.textAlign = 'center';
          ctx.fillStyle = bp; const t1 = 'E–W ' + fmtD(ew), t1w = ctx.measureText(t1).width + Math.round(16 * S); ctx.fillRect(dx + dw / 2 - t1w / 2, by - Math.round(16 * S), t1w, Math.round(32 * S));
          ctx.fillStyle = line; ctx.fillText(t1, dx + dw / 2, by + Math.round(7 * S));
          ctx.save(); ctx.translate(bx, dy + dh / 2); ctx.rotate(-Math.PI / 2); const t2 = 'N–S ' + fmtD(ns), t2w = ctx.measureText(t2).width + Math.round(16 * S);
          ctx.fillStyle = bp; ctx.fillRect(-t2w / 2, -Math.round(16 * S), t2w, Math.round(32 * S)); ctx.fillStyle = line; ctx.fillText(t2, 0, Math.round(7 * S)); ctx.restore();
          // start mark
          const p0 = polyline[0], sx0 = dx + (p0[1] - ln0) * k * 111320 * sc2, sy0 = dy + (la1 - p0[0]) * 111320 * sc2;
          ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, Math.round(2.5 * S)); ctx.beginPath(); ctx.arc(sx0, sy0, Math.round(12 * S), 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.textAlign = 'left';
      break;
    }

    /* RECORD: a vinyl single. The label carries the ride and its route; the
       stats are the track list, A side then B side. */
    case 'record': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      // a compact single anchored to the bottom, the track list under it
      const items = selected.slice(0, 4), rowH = Math.round(58 * S), listTop = Math.round(H * 0.95) - items.length * rowH;
      const R = Math.round(220 * S);
      const cx = W / 2, cy = listTop - Math.round(50 * S) - R, lab = isPale(sc.accent) ? '#c2410c' : sc.accent;
      ctx.fillStyle = '#0b0b0c'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      for (let r = R * 0.97; r > R * 0.36; r -= Math.max(1, R * 0.012)) { ctx.strokeStyle = `rgba(255,255,255,${0.025 + ((r * 7) % 3) * 0.012})`; ctx.lineWidth = Math.max(0.5, R * 0.003); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
      if (typeof ctx.createConicGradient === 'function') { const cg = ctx.createConicGradient(-Math.PI / 4, cx, cy);
        cg.addColorStop(0, 'rgba(255,255,255,0)'); cg.addColorStop(0.06, 'rgba(255,255,255,0.10)'); cg.addColorStop(0.12, 'rgba(255,255,255,0)');
        cg.addColorStop(0.5, 'rgba(255,255,255,0)'); cg.addColorStop(0.56, 'rgba(255,255,255,0.08)'); cg.addColorStop(0.62, 'rgba(255,255,255,0)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); }
      const lr = R * 0.34, labTxt = isPale(lab) ? '#141414' : '#ffffff';
      ctx.fillStyle = lab; ctx.beginPath(); ctx.arc(cx, cy, lr, 0, Math.PI * 2); ctx.fill();
      if (polyline && polyline.length > 1 && !hideRoute) drawRoute(ctx, polyline, cx - lr * 0.42, cy - lr * 0.78, lr * 0.84, lr * 0.5, labTxt, Math.max(1, Math.round(lr * 0.02)), true);
      ctx.fillStyle = labTxt; ctx.textAlign = 'center';
      if (!hideLogo) { ctx.font = `800 ${Math.round(lr * 0.1)}px -apple-system,sans-serif`; ctx.letterSpacing = '0.16em'; ctx.fillText('ASCENT', cx - lr * 0.5, cy + lr * 0.05); ctx.letterSpacing = '0px'; }
      ctx.font = `800 ${Math.round(lr * 0.1)}px -apple-system,sans-serif`; ctx.fillText('SIDE A', cx + lr * 0.5, cy + lr * 0.05);
      ctx.font = `700 ${Math.round(lr * 0.09)}px -apple-system,sans-serif`; ctx.fillText(Math.round((act.moving_time || 0) / 60) + ' MIN', cx, cy + lr * 0.6);
      ctx.fillStyle = baseBg; ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, lr * 0.07), 0, Math.PI * 2); ctx.fill();
      items.forEach((s, i) => { const { num, unit } = statVal(s, act), ry = listTop + i * rowH, half = Math.ceil(items.length / 2);
        const no = (i < half ? 'A' : 'B') + (i < half ? i + 1 : i - half + 1);
        ctx.textAlign = 'left'; ctx.fillStyle = sc.accent; ctx.font = F(22, 800); ctx.fillText(no, P, ry + rowH * 0.62);
        ctx.fillStyle = sc.text; ctx.font = F(26, 600); ctx.fillText(s.label, P + Math.round(70 * S), ry + rowH * 0.62);
        const lw = ctx.measureText(s.label).width; ctx.font = F(30, 800); const v = num + (unit ? ' ' + unit : ''), vw = ctx.measureText(v).width;
        ctx.strokeStyle = withAlpha(sc.muted, 0x66); ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.setLineDash([Math.round(2 * S), Math.round(8 * S)]);
        ctx.beginPath(); ctx.moveTo(P + Math.round(84 * S) + lw, ry + rowH * 0.6); ctx.lineTo(W - P - vw - Math.round(14 * S), ry + rowH * 0.6); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = sc.text; ctx.textAlign = 'right'; ctx.fillText(v, W - P, ry + rowH * 0.64); });
      ctx.textAlign = 'left';
      break;
    }

    /* TANK: W′ balance through the ride, the above-threshold reserve the
       Power page models (pwCpModel + spWPrimeBal), with its lowest point
       as the headline. */
    case 'tank': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      const model = typeof pwCpModel === 'function' ? pwCpModel() : null, secs = powerSecs();
      if (model && secs && typeof spWPrimeBal === 'function') {
        const bal = spWPrimeBal(Array.from(secs), model.cp, model.wp);
        let lo = 0; for (let i = 1; i < bal.length; i++) if (bal[i] < bal[lo]) lo = i;
        const minV = bal[lo], pct = Math.round(minV / model.wp * 100);
        const clock = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };
        y += Math.round(40 * S);
        ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText('W′ LEFT AT THE LOWEST', P, y); ctx.letterSpacing = '0px';
        const hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`; ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.04em';
        const hero = minV < 0 ? '0%' : pct + '%'; ctx.fillText(hero, P - Math.round(6 * S), y + hs * 0.95); ctx.letterSpacing = '0px';
        y += hs + Math.round(44 * S);
        ctx.fillStyle = sc.muted; ctx.font = F(26, 500);
        ctx.fillText(minV < 0 ? 'Past the modelled limit at ' + clock(lo) + ': your real CP or W′ is higher' : (minV / 1000).toFixed(1) + ' of ' + (model.wp / 1000).toFixed(1) + ' kJ left at ' + clock(lo), P, y);
        y += Math.round(30 * S);
        const noteY = y + Math.round(8 * S);   // the CP / W′ note sits under the headline
        const cX = P, cW = W - P * 2, cTop = Math.max(y + Math.round(80 * S), CH_T), cBot = CH_B, cH = cBot - cTop;
        const n = Math.min(300, bal.length), step = bal.length / n, pts = [];
        for (let i = 0; i < n; i++) { let m = Infinity; for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) m = Math.min(m, bal[j]); pts.push(m === Infinity ? bal[Math.floor(i * step)] : m); }
        const vMin = Math.min(0, minV), vMax = model.wp, yOf = v => cBot - (v - vMin) / (vMax - vMin) * cH, xOf = i => cX + i / (n - 1) * cW;
        ctx.strokeStyle = withAlpha(sc.muted, 0x44); ctx.lineWidth = Math.max(1, Math.round(2 * S));
        [vMax, vMax / 2, 0].forEach(v => { ctx.beginPath(); ctx.moveTo(cX, yOf(v)); ctx.lineTo(cX + cW, yOf(v)); ctx.stroke();
          ctx.fillStyle = sc.muted; ctx.font = F(17, 600); ctx.textAlign = 'right'; ctx.fillText((v / 1000).toFixed(0) + ' kJ', cX + cW, yOf(v) - Math.round(8 * S)); });
        const g = ctx.createLinearGradient(0, cTop, 0, cBot); g.addColorStop(0, withAlpha(sc.accent, 0x55)); g.addColorStop(1, withAlpha(sc.accent, 0x08));
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cX, yOf(vMin)); pts.forEach((v, i) => ctx.lineTo(xOf(i), yOf(v))); ctx.lineTo(cX + cW, yOf(vMin)); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = sc.accent; ctx.lineWidth = Math.max(1, Math.round(4 * S)); ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((v, i) => i ? ctx.lineTo(xOf(i), yOf(v)) : ctx.moveTo(xOf(i), yOf(v))); ctx.stroke();
        markReps(s => cX + Math.min(1, s / bal.length) * cW, cTop, cBot, cTop - Math.round(36 * S));
        const lx = cX + lo / Math.max(1, bal.length - 1) * cW, lyy = yOf(minV);
        ctx.fillStyle = sc.text; ctx.beginPath(); ctx.arc(lx, lyy, Math.round(10 * S), 0, Math.PI * 2); ctx.fill();
        ctx.font = F(20, 700); ctx.textAlign = lx > W * 0.7 ? 'right' : lx < W * 0.3 ? 'left' : 'center'; ctx.fillText(clock(lo), lx, Math.min(lyy + Math.round(40 * S), cBot + Math.round(34 * S)));
        ctx.fillStyle = sc.muted; ctx.font = F(17, 600); ctx.textAlign = 'left'; ctx.fillText('0:00', cX, cBot + Math.round(34 * S)); ctx.textAlign = 'right'; ctx.fillText(clock(bal.length - 1), cX + cW, cBot + Math.round(34 * S));
        ctx.textAlign = 'left'; ctx.font = F(20, 500); ctx.fillText('CP ' + Math.round(model.cp) + ' W, W′ ' + (model.wp / 1000).toFixed(1) + ' kJ' + (model.fitted ? ' from your power curve' : ' (CP = FTP, W′ assumed)'), cX, noteY);
      } else noPower(y, CH_B, !act.device_watts ? 'No power-meter data on this activity' : !model ? 'Not enough power rides yet to estimate FTP' : 'Loading power…');
      rewindStats(ST_Y, unmarked());
      ctx.textAlign = 'left';
      break;
    }

    /* SPREAD: how the ride's power was distributed, seconds in each 20 W
       band coloured by training zone, coasting reported separately. */
    case 'spread': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      const pp = typeof ridePower === 'function' ? ridePower(act) : null, secs = powerSecs();
      const rest = selected.slice(0, 3);
      if (pp && pp.ftp && secs && typeof POWER_ZONES !== 'undefined') {
        const B = 20, pedal = []; let coast = 0; for (let i = 0; i < secs.length; i++) secs[i] > 0 ? pedal.push(secs[i]) : coast++;
        const sorted = pedal.slice().sort((a, b) => a - b), cap = Math.max(pp.ftp * 1.5, sorted[Math.floor(sorted.length * 0.99)] || 0);
        const nb = Math.max(4, Math.ceil(cap / B)), bins = new Array(nb).fill(0);
        pedal.forEach(v => { bins[Math.min(nb - 1, Math.floor(v / B))]++; });
        const top = bins.indexOf(Math.max(...bins)), tot = secs.length || 1;
        y += Math.round(40 * S);
        ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText('MOST TIME AT', P, y); ctx.letterSpacing = '0px';
        const hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`; ctx.fillStyle = sc.text; ctx.letterSpacing = '-0.03em';
        const ht = (top * B) + '–' + (top * B + B); ctx.fillText(ht, P - Math.round(4 * S), y + hs * 0.95); ctx.letterSpacing = '0px';
        const hw = ctx.measureText(ht).width; ctx.fillStyle = sc.muted; ctx.font = F(44, 600); ctx.fillText('W', P + hw + Math.round(12 * S), y + hs * 0.95);
        y += hs + Math.round(40 * S);
        ctx.font = F(24, 500); ctx.fillText('Coasting ' + Math.round(coast / tot * 100) + '% of the ride · NP ' + Math.round(pp.np || pp.avg) + ' W', P, y);
        const cX = P, cW = W - P * 2, cBot = CH_B, cTop = Math.max(y + Math.round(70 * S), CH_T), cH = cBot - cTop, bw = cW / nb, mx = Math.max(...bins) || 1;
        bins.forEach((c, i) => { if (!c) return; const h = Math.max(Math.round(2 * S), c / mx * cH); ctx.fillStyle = POWER_ZONES[powerZoneFor(i * B + B / 2, pp.ftp)].color;
          ctx.beginPath(); ctx.roundRect(cX + i * bw + bw * 0.1, cBot - h, bw * 0.8, h, Math.round(2 * S)); ctx.fill(); });
        const fx = cX + pp.ftp / (nb * B) * cW; ctx.strokeStyle = sc.text; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.setLineDash([Math.round(8 * S), Math.round(8 * S)]);
        ctx.beginPath(); ctx.moveTo(fx, cTop - Math.round(10 * S)); ctx.lineTo(fx, cBot); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = sc.text; ctx.font = F(18, 700); ctx.textAlign = fx > W * 0.75 ? 'right' : 'left'; ctx.fillText('FTP ' + Math.round(pp.ftp), fx + (fx > W * 0.75 ? -1 : 1) * Math.round(8 * S), cTop);
        ctx.fillStyle = sc.muted; ctx.font = F(17, 600); ctx.textAlign = 'center';
        const tick = nb * B > 600 ? 200 : 100; for (let w = 0; w <= nb * B; w += tick) ctx.fillText(w + '', Math.min(cX + cW - Math.round(14 * S), Math.max(cX + Math.round(8 * S), cX + w / (nb * B) * cW)), cBot + Math.round(32 * S));
      } else noPower(y, CH_B, !act.device_watts ? 'No power-meter data on this activity' : !(pp && pp.ftp) ? 'Not enough power rides yet to estimate FTP' : 'Loading power…');
      rewindStats(ST_Y, rest);
      ctx.textAlign = 'left';
      break;
    }

    /* EFFORTS: every stretch held above threshold (105% FTP, 10-s smoothed,
       at least 30 s), placed on a timeline of the ride and listed with
       duration, average power and % of FTP. */
    case 'efforts': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      let y = headBlock(SAFE_T, sc.text, sc.muted, true);
      const pp = typeof ridePower === 'function' ? ridePower(act) : null, secs = powerSecs();
      if (pp && pp.ftp && secs) {
        const thr = pp.ftp * 1.05, n = secs.length, sm = new Float64Array(n); let run = 0;
        for (let i = 0; i < n; i++) { run += secs[i]; if (i >= 10) run -= secs[i - 10]; sm[i] = run / Math.min(i + 1, 10); }
        const found = []; let st = -1;
        for (let i = 0; i <= n; i++) { const on = i < n && sm[i] >= thr;
          if (on && st < 0) st = i;
          if (!on && st >= 0) { const prev = found[found.length - 1];
            if (prev && st - prev.e <= 10) prev.e = i; else found.push({ s: st, e: i }); st = -1; } }
        const efforts = found.filter(f => f.e - f.s >= 30).map(f => { let s = 0; for (let i = f.s; i < f.e; i++) s += secs[i]; return { s: f.s, d: f.e - f.s, w: s / (f.e - f.s) }; });
        let shown = efforts.slice().sort((a, b) => b.d * b.w - a.d * a.w).slice(0, 6);
        const dur = s => s >= 60 ? Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's' : s + 's';
        const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h + ':' + String(m).padStart(2, '0'); };
        y += Math.round(40 * S);
        ctx.fillStyle = sc.accent; ctx.font = F(22, 700); ctx.letterSpacing = '0.1em'; ctx.textAlign = 'left'; ctx.fillText('EFFORTS OVER THRESHOLD', P, y); ctx.letterSpacing = '0px';
        const hs = Math.round(Math.min(120 * S, H * 0.07)); ctx.font = `900 ${hs}px -apple-system,sans-serif`; ctx.fillStyle = sc.text; ctx.fillText(String(efforts.length), P - Math.round(4 * S), y + hs * 0.95);
        const hw = ctx.measureText(String(efforts.length)).width, totT = efforts.reduce((a, e) => a + e.d, 0);
        ctx.fillStyle = sc.muted; ctx.font = F(32, 600); ctx.fillText(efforts.length ? dur(totT) + ' in all' : 'none held for 30 s', P + hw + Math.round(18 * S), y + hs * 0.95);
        y += hs + Math.round(40 * S);
        // the list sits just above the timeline, which fills the bottom fifth of
        // the safe zone; keep the biggest efforts that fit between them
        const rowH = Math.round(76 * S), listBot = CH_T - Math.round(50 * S);
        shown = shown.slice(0, Math.max(0, Math.floor((listBot - y - Math.round(20 * S)) / rowH))).sort((a, b) => a.s - b.s);
        // timeline: the ride's power as a faint area, efforts as numbered blocks
        const tX = P, tW = W - P * 2, tBot = CH_B, tTop = Math.max(y + Math.round(40 * S), CH_T), tH = tBot - tTop, pk = Math.max(thr * 1.4, ...Array.from(sm).filter((_, i) => i % 5 === 0));
        const cols = 240, per = n / cols; ctx.fillStyle = withAlpha(sc.muted, 0x33);
        for (let c = 0; c < cols; c++) { let s = 0, k = 0; for (let i = Math.floor(c * per); i < Math.floor((c + 1) * per); i++) { s += sm[i]; k++; } const v = k ? s / k : 0, h = Math.min(tH, v / pk * tH); ctx.fillRect(tX + c * tW / cols, tBot - h, tW / cols + 0.5, h); }
        const ty = tBot - thr / pk * tH; ctx.strokeStyle = sc.muted; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.setLineDash([Math.round(6 * S), Math.round(6 * S)]); ctx.beginPath(); ctx.moveTo(tX, ty); ctx.lineTo(tX + tW, ty); ctx.stroke(); ctx.setLineDash([]);
        markReps(s => tX + s / n * tW, tTop, tBot, tTop - Math.round(36 * S));
        shown.forEach((e, i) => { const x0 = tX + e.s / n * tW, w = Math.max(Math.round(6 * S), e.d / n * tW), h = Math.min(tH, e.w / pk * tH);
          ctx.fillStyle = sc.accent; ctx.fillRect(x0, tBot - h, w, h);
          ctx.fillStyle = sc.text; ctx.font = F(18, 800); ctx.textAlign = 'center'; ctx.fillText(String(i + 1), x0 + w / 2, tBot - h - Math.round(10 * S)); });
        ctx.fillStyle = sc.muted; ctx.font = F(16, 600); ctx.textAlign = 'left'; ctx.fillText('0:00', tX, tBot + Math.round(28 * S)); ctx.textAlign = 'right'; ctx.fillText(clock(n), tX + tW, tBot + Math.round(28 * S));
        ctx.textAlign = 'center'; ctx.fillText('threshold ' + Math.round(thr) + ' W', tX + tW / 2, tBot + Math.round(28 * S));
        y = listBot - shown.length * rowH;
        // the list
        shown.forEach((e, i) => { const ry = y + i * rowH;
          ctx.fillStyle = withAlpha(sc.muted, 0x55); ctx.fillRect(P, ry, W - P * 2, Math.max(1, Math.round(2 * S)));
          ctx.textAlign = 'left'; ctx.fillStyle = sc.accent; ctx.font = F(26, 800); ctx.fillText(String(i + 1), P, ry + rowH * 0.62);
          ctx.fillStyle = sc.text; ctx.font = F(30, 800); ctx.fillText(dur(e.d), P + Math.round(54 * S), ry + rowH * 0.62);
          ctx.fillStyle = sc.muted; ctx.font = F(20, 500); ctx.fillText('at ' + clock(e.s), P + Math.round(240 * S), ry + rowH * 0.62);
          ctx.textAlign = 'right'; ctx.fillStyle = sc.text; ctx.font = F(30, 800); ctx.fillText(Math.round(e.w) + ' W', W - P - Math.round(130 * S), ry + rowH * 0.62);
          ctx.fillStyle = sc.muted; ctx.font = F(22, 600); ctx.fillText(Math.round(e.w / pp.ftp * 100) + '%', W - P, ry + rowH * 0.62); });
      } else noPower(y, CH_B, !act.device_watts ? 'No power-meter data on this activity' : !(pp && pp.ftp) ? 'Not enough power rides yet to estimate FTP' : 'Loading power…');
      rewindStats(ST_Y, unmarked());
      ctx.textAlign = 'left';
      break;
    }

    /* BEST EFFORT (Rewind style): the ride's best hour, 20, 10, 5 or 1 min,
       whichever is the longest the ride holds, lifted out of its power trace. */
    case 'besteffort': {
      const secs = powerSecs(), n = secs ? secs.length : 0;
      const k = [3600, 1200, 600, 300, 60].find(w => n >= w * 1.1);
      if (!k) { const f = rewindFrame('Best effort', [['No power', sc.text]], ''); noPower(f.y, CH_B, !act.device_watts ? 'No power-meter data on this activity' : n ? 'Ride too short for a best effort' : 'Loading power…'); ctx.textAlign = 'left'; break; }
      let sum = 0, best = -1, bi = 0;
      for (let i = 0; i < n; i++) { sum += secs[i]; if (i >= k) sum -= secs[i - k]; if (i >= k - 1 && sum > best) { best = sum; bi = i - k + 1; } }
      const avg = Math.round(best / k), kg = typeof athWeightKnown === 'function' ? athWeightKnown() : 0;
      const pp = typeof ridePower === 'function' ? ridePower(act) : null;
      const name = { 3600: 'hour', 1200: '20 min', 600: '10 min', 300: '5 min', 60: 'minute' }[k];
      const sub = [kg ? (avg / kg).toFixed(1) + ' W/kg' : '', pp && pp.ftp ? Math.round(avg / pp.ftp * 100) + '% of FTP' : ''].filter(Boolean).join(', ');
      const f = rewindFrame('Best ' + name + ' of the ride', [[k === 3600 ? '1:00h' : clockT(k), sc.accent], [' at ', sc.text], [avg + ' W', sc.accent]], sub);
      // 30-s rolling power thinned to ~240 points; the window maps onto them
      const cols = 240, per = n / cols, vals = [];
      for (let c = 0; c < cols; c++) { let s2 = 0, m = 0; for (let i = Math.floor(c * per); i < Math.floor((c + 1) * per); i++) { s2 += secs[i]; m++; } vals.push(m ? s2 / m : 0); }
      const bot = CH_B, top = Math.max(f.y + Math.round(100 * S), CH_T);
      rewindArea(vals, Math.floor(bi / per), Math.ceil((bi + k) / per), P, top, W - P * 2, bot, 0, Math.max(...vals) * 1.05);
      markReps(s => P + s / n * (W - P * 2), top, bot, top - Math.round(36 * S));
      rewindStats(ST_Y, unmarked());
      ctx.textAlign = 'left';
      break;
    }

    /* TOP CLIMB (Rewind style): the ride's biggest steady climb, lifted out
       of the elevation profile with its time and power. A climb runs from a
       low point up to its top and ends once the road drops more than 10 m
       (or a tenth of the gain) below that top; a flat run-in is trimmed off
       the start, and only climbs averaging 3% or more count. */
    case 'topclimb': {
      const alt = currentStreams && currentStreams.altitude && currentStreams.altitude.data;
      const dst = currentStreams && currentStreams.distance && currentStreams.distance.data;
      const tm = currentStreams && currentStreams.time && currentStreams.time.data;
      const n = alt && dst && alt.length === dst.length ? alt.length : 0;
      const sm = []; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 5), b = Math.min(n - 1, i + 5); let s2 = 0; for (let j = a; j <= b; j++) s2 += alt[j]; sm.push(s2 / (b - a + 1)); }
      const found = []; let st = 0, pk = 0;
      for (let j = 1; j < n; j++) {
        if (sm[j] < sm[st] && pk === st) { st = pk = j; continue; }   // still going down to the foot
        if (sm[j] > sm[pk]) pk = j;
        if (sm[pk] - sm[j] > Math.max(10, (sm[pk] - sm[st]) * 0.1)) { found.push([st, pk]); st = pk = j; }
      }
      if (pk > st) found.push([st, pk]);
      let gain = 0, ci = 0, cj = 0;
      found.forEach(([a, b]) => {
        // trim a flat run-in: step the start on while the next 300 m rise less than 2%
        while (a < b) { let k = a; while (k < b && dst[k] - dst[a] < 300) k++; if ((sm[k] - sm[a]) / ((dst[k] - dst[a]) || 1) >= 0.02) break; a = k; }
        const g = sm[b] - sm[a], d = dst[b] - dst[a];
        if (g >= 20 && d > 0 && g / d >= 0.03 && g > gain) { gain = g; ci = a; cj = b; }
      });
      if (!gain) { const f = rewindFrame('Top climb of the ride', [[n ? 'No climb' : '…', sc.text]], ''); noPower(f.y, CH_B, n ? 'No climb of 20 m at 3% or more on this ride' : 'Loading elevation…'); ctx.textAlign = 'left'; break; }
      const dist = dst[cj] - dst[ci], t = tm && tm.length === n ? tm[cj] - tm[ci] : 0, grade = dist > 0 ? gain / dist * 100 : 0;
      const secs = powerSecs(); let watts = 0;
      if (secs && tm && tm.length === n && t > 0) { let s2 = 0; for (let i = tm[ci]; i < tm[cj] && i < secs.length; i++) s2 += secs[i]; watts = Math.round(s2 / t); }
      const kg = typeof athWeightKnown === 'function' ? athWeightKnown() : 0;
      const parts = t ? [[clockT(t), sc.accent], [' at ', sc.text], [watts ? watts + ' W' : grade.toFixed(1) + '%', sc.accent]] : [[fmtElev(gain), sc.accent]];
      const sub = [watts ? grade.toFixed(1) + '% avg' : '', watts && kg ? (watts / kg).toFixed(1) + ' W/kg' : '', !watts ? fmtD(dist) : ''].filter(Boolean).join(', ');
      const f = rewindFrame('Top climb of the ride', parts, sub);
      const cols = Math.min(300, n), step = (n - 1) / (cols - 1), vals = [];
      for (let c = 0; c < cols; c++) vals.push(sm[Math.round(c * step)]);
      const bot = CH_B, top = Math.max(f.y + Math.round(150 * S), CH_T);
      rewindStats(ST_Y);
      const emin = Math.min(...vals), emax = Math.max(...vals);
      const ai = Math.floor(ci / step), bj = Math.ceil(cj / step);
      const { X, Y } = rewindArea(vals, ai, bj, P, top, W - P * 2, bot, emin - (emax - emin) * 0.05, emax);
      // label over the summit, mono like a chart caption
      const tag = fmtD(dist) + ', ' + fmtElev(gain), px = X(Math.min(cols - 1, bj));
      ctx.font = `500 ${Math.round(24 * S)}px "SF Mono",Menlo,Consolas,monospace`; ctx.fillStyle = sc.text;
      ctx.textAlign = px > W * 0.72 ? 'right' : px < W * 0.28 ? 'left' : 'center';
      ctx.fillText(tag, px, Y(vals[Math.min(cols - 1, bj)]) - Math.round(22 * S));
      ctx.textAlign = 'left';
      break;
    }

    /* HEART: the ride's heart rate, each column filled in its HR zone's
       colour (Strava's zones, else % of the highest max HR seen). */
    case 'heart': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const col = customAccent ? sc.accent : '#ff4d6d', hr = streamOf('heartrate'), on = hr ? hr.filter(v => v > 0) : [];
      const avg = act.average_heartrate || (on.length ? on.reduce((a, b) => a + b, 0) / on.length : 0), mx = act.max_heartrate || (on.length ? Math.max(...on) : 0);
      const y = heroHead('Avg heart rate', avg ? Math.round(avg) + '' : '–', avg ? 'bpm' : '', mx ? 'max ' + Math.round(mx) + ' bpm' : '', col);
      if (hr && on.length > 10 && !hideRoute) {
        const cols = 180, v = thinS(hr, cols, 2), lo = Math.min(...on) * 0.95, hi = Math.max(...v), cTop = Math.max(y + Math.round(60 * S), CH_T), cH = CH_B - cTop, cw = (W - P * 2) / cols;
        const Y = b => CH_B - Math.max(0, (b - lo) / ((hi - lo) || 1)) * cH;
        v.forEach((b, c) => { const z = typeof hrZoneFor === 'function' ? hrZoneFor(b) : null; ctx.fillStyle = customAccent ? withAlpha(col, z ? 0x40 + z.n * 0x24 : 0x40) : withAlpha(z ? z.color : col, 0xb0); ctx.fillRect(P + c * cw, Y(b), cw + 0.6, CH_B - Y(b)); });
        ctx.strokeStyle = sc.text; ctx.lineWidth = Math.max(1, Math.round(2.5 * S)); ctx.lineJoin = 'round'; ctx.beginPath();
        v.forEach((b, c) => c ? ctx.lineTo(P + (c + 0.5) * cw, Y(b)) : ctx.moveTo(P + 0.5 * cw, Y(b))); ctx.stroke();
        const tm = streamOf('time'); bandEnds('0:00', hClock(tm ? tm[tm.length - 1] : act.elapsed_time || 0));
      } else bandNote('No heart-rate data on this activity');
      rewindStats(ST_Y);
      ctx.textAlign = 'left';
      break;
    }

    /* CADENCE: how the ride's pedalling spread out, seconds in each 5-rpm
       band from 40 to 130, the most used band lit; coasting reported apart. */
    case 'cadence': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const col = customAccent ? sc.accent : '#2dd4bf', cad = streamOf('cadence'), tm = streamOf('time');
      const secs = cad && typeof pcSeconds === 'function' ? pcSeconds(cad, tm) : cad;
      const spin = secs ? Array.from(secs).filter(v => v > 0) : [], avg = spin.length ? spin.reduce((a, b) => a + b, 0) / spin.length : 0;
      const coast = secs && secs.length ? Math.round((secs.length - spin.length) / secs.length * 100) : 0;
      const y = heroHead('Avg cadence', avg ? Math.round(avg) + '' : '–', avg ? 'rpm' : '', spin.length ? 'Coasting ' + coast + '% of the ride' : '', col);
      if (spin.length > 30 && !hideRoute) {
        const B0 = 40, B = 5, nb = 18, bins = new Array(nb).fill(0); spin.forEach(v => { bins[Math.max(0, Math.min(nb - 1, Math.floor((v - B0) / B)))]++; });
        const top = bins.indexOf(Math.max(...bins)), mx = bins[top] || 1, cTop = Math.max(y + Math.round(80 * S), CH_T), cH = CH_B - cTop - Math.round(30 * S);
        const gap = Math.round(8 * S), bw = (W - P * 2 - gap * (nb - 1)) / nb;
        bins.forEach((c, i) => { const h = Math.max(Math.round(4 * S), c / mx * cH), x = P + i * (bw + gap);
          ctx.fillStyle = i === top ? col : withAlpha(col, 0x55); ctx.beginPath(); ctx.roundRect(x, CH_B - h, bw, h, Math.min(Math.round(8 * S), bw / 2)); ctx.fill(); });
        const tx = P + top * (bw + gap) + bw / 2; ctx.fillStyle = sc.text; ctx.font = F(22, 800); ctx.textAlign = tx > W * 0.75 ? 'right' : tx < W * 0.25 ? 'left' : 'center';
        ctx.fillText((B0 + top * B) + '–' + (B0 + top * B + B) + ' rpm', tx, CH_B - cH - Math.round(12 * S));
        ctx.fillStyle = sc.muted; ctx.font = F(18, 600); ctx.textAlign = 'center';
        [60, 80, 100, 120].forEach(r => ctx.fillText(String(r), P + (r - B0) / B * (bw + gap) - gap / 2, CH_B + Math.round(28 * S)));
      } else bandNote('No cadence data on this activity');
      rewindStats(ST_Y);
      ctx.textAlign = 'left';
      break;
    }

    /* SPEED: the ride's speed as a filled area with the average dashed
       across it and the top (smoothed, so no GPS spike) marked. */
    case 'speed': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const col = customAccent ? sc.accent : '#38bdf8', sp = streamOf('velocity_smooth'), virt = typeof isVirtual === 'function' && isVirtual(act);
      const avg = act.average_speed || 0, cols = 180, v = sp ? thinS(sp, cols, 2) : null, top = v ? Math.max(...v) : 0;
      const y = heroHead('Avg speed', avg ? kmh(avg) + '' : '–', avg ? speedUnit() : '', top && !virt ? 'top ' + kmh(top) + ' ' + speedUnit() + ' held for a stretch' : virt ? 'Virtual ride' : '', col);
      if (v && top > 0 && !hideRoute) {
        const cTop = Math.max(y + Math.round(70 * S), CH_T), cH = CH_B - cTop, X = c => P + c / (cols - 1) * (W - P * 2), Y = b => CH_B - b / (top * 1.05) * cH;
        const g = ctx.createLinearGradient(0, cTop, 0, CH_B); g.addColorStop(0, withAlpha(col, 0x88)); g.addColorStop(1, withAlpha(col, 0x08));
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(X(0), CH_B); v.forEach((b, c) => ctx.lineTo(X(c), Y(b))); ctx.lineTo(X(cols - 1), CH_B); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, Math.round(3.5 * S)); ctx.lineJoin = 'round'; ctx.beginPath(); v.forEach((b, c) => c ? ctx.lineTo(X(c), Y(b)) : ctx.moveTo(X(c), Y(b))); ctx.stroke();
        if (avg) { const ay = Y(avg); ctx.strokeStyle = sc.text; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.setLineDash([Math.round(8 * S), Math.round(8 * S)]);
          ctx.beginPath(); ctx.moveTo(P, ay); ctx.lineTo(W - P, ay); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = sc.text; ctx.font = F(17, 700); ctx.textAlign = 'right'; ctx.fillText('avg', W - P, ay - Math.round(8 * S)); }
        const ti = v.indexOf(top), tx = X(ti); ctx.fillStyle = sc.text; ctx.beginPath(); ctx.arc(tx, Y(top), Math.round(8 * S), 0, Math.PI * 2); ctx.fill();
        ctx.font = F(20, 800); ctx.textAlign = tx > W * 0.75 ? 'right' : tx < W * 0.25 ? 'left' : 'center'; ctx.fillText(kmh(top) + ' ' + speedUnit(), tx, Y(top) - Math.round(16 * S));
        const tm = streamOf('time'); bandEnds('0:00', hClock(tm ? tm[tm.length - 1] : act.elapsed_time || 0));
      } else bandNote('No speed data on this activity');
      rewindStats(ST_Y);
      ctx.textAlign = 'left';
      break;
    }

    /* SLOPE: the elevation profile with every stretch filled by its
       gradient, green on the flat to deep red on the steep, descents grey;
       the steepest 200 m is called out. */
    case 'slope': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const alt = streamOf('altitude'), dst = streamOf('distance'), ok = alt && dst && alt.length === dst.length;
      const SL = customAccent ? [0x48, 0x78, 0xa8, 0xd8, 0xff].map(a => withAlpha(sc.accent, a)) : ['#22c55e', '#eab308', '#f97316', '#ef4444', '#9f1239'];
      const gCol = g => g < -1 ? withAlpha(sc.muted, 0x70) : SL[g < 3 ? 0 : g < 6 ? 1 : g < 9 ? 2 : g < 12 ? 3 : 4];
      let steep = 0;
      // steepest 200 m on altitude smoothed over ±5 samples, so one bad reading can't spike it
      const sa = ok ? alt.map((_, i) => { let a = 0, n2 = 0; for (let d2 = -5; d2 <= 5; d2++) if (alt[i + d2] != null) { a += alt[i + d2]; n2++; } return a / n2; }) : null;
      if (ok) for (let i = 0, j = 0; i < sa.length; i++) { while (j < sa.length - 1 && dst[j] - dst[i] < 200) j++; if (dst[j] - dst[i] >= 190) steep = Math.max(steep, (sa[j] - sa[i]) / (dst[j] - dst[i]) * 100); }
      const gain = act.total_elevation_gain || 0;
      const y = heroHead('Elevation gain', Math.round(elevVal(gain)).toLocaleString(), elevUnit(), steep ? 'steepest 200 m at ' + steep.toFixed(1) + '%' : '', customAccent ? sc.accent : '#eab308');
      if (ok && !hideRoute) {
        const cols = 160, tot = dst[dst.length - 1] || 1, prof = []; let k = 0;
        for (let c = 0; c <= cols; c++) { const d = tot * c / cols; while (k < dst.length - 1 && dst[k] < d) k++; prof.push(alt[k]); }
        const sm = prof.map((_, c) => { let a = 0, n2 = 0; for (let d2 = -2; d2 <= 2; d2++) if (prof[c + d2] != null) { a += prof[c + d2]; n2++; } return a / n2; });
        const lo = Math.min(...sm), hi = Math.max(...sm), cTop = Math.max(y + Math.round(70 * S), CH_T), cH = CH_B - cTop, X = c => P + c / cols * (W - P * 2), Y = e => CH_B - (e - lo) / ((hi - lo) || 1) * cH * 0.95;
        for (let c = 0; c < cols; c++) { const g = (sm[c + 1] - sm[c]) / (tot / cols) * 100;
          ctx.fillStyle = gCol(g); ctx.beginPath(); ctx.moveTo(X(c), CH_B); ctx.lineTo(X(c), Y(sm[c])); ctx.lineTo(X(c + 1) + 0.6, Y(sm[c + 1])); ctx.lineTo(X(c + 1) + 0.6, CH_B); ctx.closePath(); ctx.fill(); }
        // gradient key above the chart
        const key = ['<3%', '3–6', '6–9', '9–12', '12+'].map((t, i) => [t, SL[i]]); let kx = W - P; ctx.font = F(17, 700); ctx.textAlign = 'right';
        key.slice().reverse().forEach(([t, c2]) => { ctx.fillStyle = sc.muted; ctx.fillText(t, kx, cTop - Math.round(14 * S)); kx -= ctx.measureText(t).width + Math.round(8 * S);
          ctx.fillStyle = c2; ctx.fillRect(kx - Math.round(14 * S), cTop - Math.round(28 * S), Math.round(14 * S), Math.round(14 * S)); kx -= Math.round(30 * S); });
        bandEnds('0', fmtD(tot));
      } else bandNote('No elevation data on this activity');
      rewindStats(ST_Y);
      ctx.textAlign = 'left';
      break;
    }

    /* DRIFT: aerobic decoupling, as intervals.icu reports it (Pw:HR):
       power per heartbeat in the first half of the ride against the second,
       over the seconds spent pedalling (coasting would only flatter it).
       Under 5% reads as a well-built aerobic base. Power and HR are drawn
       on their own scales with the halfway mark between them. */
    case 'drift': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const pCol = customAccent ? sc.accent : '#a78bfa', hCol = '#fb7185', w = powerSecs(), hr0 = streamOf('heartrate'), tm = streamOf('time');
      const hr = hr0 && typeof pcSeconds === 'function' ? pcSeconds(hr0, tm) : null;
      let dec = null, r1 = 0, r2 = 0;
      if (w && hr) { const n = Math.min(w.length, hr.length), half = Math.floor(n / 2), ratio = (a, b) => { let ps = 0, hs = 0, k = 0; for (let i = a; i < b; i++) if (hr[i] > 0 && w[i] > 0) { ps += w[i]; hs += hr[i]; k++; } return k && hs ? ps / hs : 0; };
        r1 = ratio(0, half); r2 = ratio(half, n); if (r1 && r2) dec = (r1 - r2) / r1 * 100; }
      const y = heroHead('Pw:HR decoupling', dec == null ? '–' : dec.toFixed(1), dec == null ? '' : '%',
        dec == null ? '' : (Math.abs(dec) < 5 ? 'Within 5%: a steady aerobic ride' : dec > 0 ? 'Over 5%: heart rate drifted up against power' : 'Power held up better than heart rate late on') + ' · ' + r1.toFixed(2) + ' → ' + r2.toFixed(2) + ' W/bpm', pCol);
      if (dec != null && !hideRoute) {
        const cols = 160, cTop = Math.max(y + Math.round(80 * S), CH_T), cH = CH_B - cTop, X = c => P + c / (cols - 1) * (W - P * 2);
        const line = (d, c2) => { const v = thinS(d, cols, 3), s2 = v.filter(x => x > 0).sort((a, b) => a - b), lo = s2[Math.floor(s2.length * 0.02)] || 0, hi = s2[Math.ceil(s2.length * 0.98) - 1] || 1;
          ctx.strokeStyle = c2; ctx.lineWidth = Math.max(1, Math.round(3.5 * S)); ctx.lineJoin = 'round'; ctx.beginPath();
          v.forEach((b, c) => { const yy = CH_B - Math.min(1, Math.max(0, (b - lo) / ((hi - lo) || 1))) * cH * 0.92; c ? ctx.lineTo(X(c), yy) : ctx.moveTo(X(c), yy); }); ctx.stroke(); };
        ctx.fillStyle = withAlpha(sc.muted, 0x14); ctx.fillRect(W / 2, cTop, W / 2 - P, cH);
        ctx.strokeStyle = sc.muted; ctx.lineWidth = Math.max(1, Math.round(2 * S)); ctx.setLineDash([Math.round(8 * S), Math.round(8 * S)]); ctx.beginPath(); ctx.moveTo(W / 2, cTop - Math.round(10 * S)); ctx.lineTo(W / 2, CH_B); ctx.stroke(); ctx.setLineDash([]);
        line(Array.from(w), pCol); line(Array.from(hr), hCol);
        ctx.font = F(18, 700); ctx.textAlign = 'left'; ctx.fillStyle = pCol; ctx.fillText('● Power', P, cTop - Math.round(14 * S)); ctx.fillStyle = hCol; ctx.fillText('● Heart rate', P + Math.round(120 * S), cTop - Math.round(14 * S));
        ctx.fillStyle = sc.muted; ctx.textAlign = 'center'; ctx.fillText('1st half', P + (W / 2 - P) / 2, CH_B + Math.round(28 * S)); ctx.fillText('2nd half', W / 2 + (W / 2 - P) / 2, CH_B + Math.round(28 * S));
      } else bandNote(!act.device_watts ? 'Needs power and heart rate' : 'Loading power and heart rate…');
      rewindStats(ST_Y);
      ctx.textAlign = 'left';
      break;
    }

    /* GRAPHS: the ride's streams, the ones ticked in the Graphs panel, as
       stacked rows or one combined chart over time or distance. Above and
       below each hold the title, the avg / max legend, the stats or nothing.
       Hide Top drops the top block and keeps the graphs to the bottom half. */
    case 'graphs': {
      if (!skipBg && !isTransp) { ctx.fillStyle = baseBg; ctx.fillRect(0, 0, W, H); }
      const tm = streamOf('time'), ds = streamOf('distance'), byDist = graphOpts.axis === 'distance' && !!ds, xs = byDist ? ds : tm;
      const mean = (d, pos) => { let a = 0, k = 0; d.forEach(v => { if (v != null && (!pos || v > 0)) { a += v; k++; } }); return k ? a / k : 0; };
      const series = GRAPH_SERIES.filter(g => graphOpts.on.includes(g.k)).map(g => {
        const raw = streamOf(g.k); if (!raw || !raw.some(v => v)) return null;
        const plot = g.k === 'watts' && streamOf('watts_smooth') || raw;
        const conv = g.k === 'velocity_smooth' ? v => v * (useImperial ? 2.23694 : 3.6) : g.k === 'altitude' ? elevVal : v => v;
        const unit = g.k === 'velocity_smooth' ? speedUnit() : g.k === 'altitude' ? elevUnit() : { heartrate: 'bpm', cadence: 'rpm', watts: 'W', temp: '°C' }[g.k];
        const avg = g.k === 'velocity_smooth' && act.average_speed ? act.average_speed : g.k === 'watts' && act.average_watts ? act.average_watts : mean(raw, g.k === 'heartrate' || g.k === 'cadence' || g.k === 'velocity_smooth');
        const fmt = v => g.k === 'velocity_smooth' ? conv(v).toFixed(1) : Math.round(conv(v)).toLocaleString();
        return { ...g, plot, conv, unit, avg: fmt(avg), max: fmt(Math.max(...raw.filter(v => v != null))), col: customAccent && graphOpts.on.length === 1 ? sc.accent : g.col };
      }).filter(Boolean);
      // the avg / max legend, wrapped to the width; returns its height
      const LH = Math.round(46 * S);
      const legend = (y0, draw) => { let x = P, row = 0;
        series.forEach(g => { const parts = [[g.name + ' ', F(22, 700), g.col], [g.avg, F(25, 800), sc.text], [' / ' + g.max + ' ' + g.unit, F(22, 500), sc.muted]];
          const w = parts.reduce((a, [t, f]) => { ctx.font = f; return a + ctx.measureText(t).width; }, 0) + Math.round(30 * S);
          if (x > P && x + w > W - P) { x = P; row++; }
          if (draw) { let px = x; ctx.textAlign = 'left'; parts.forEach(([t, f, c2]) => { ctx.font = f; ctx.fillStyle = c2; ctx.fillText(t, px, y0 + row * LH + LH * 0.7); px += ctx.measureText(t).width; }); }
          x += w; });
        return series.length ? (row + 1) * LH : 0; };
      const top = hideTop ? 'none' : graphOpts.top, below = graphOpts.bottom;
      let y = SAFE_T;
      if (top === 'both' || top === 'title') y = headBlock(SAFE_T, sc.text, sc.muted, true) + Math.round(40 * S);
      if (top === 'both' || top === 'avg') { legend(y, true); y += legend(y, false); }
      const cTop = top === 'none' ? Math.round(H * 0.45) : y + Math.round(40 * S);
      let cBot = ST_Y - Math.round(30 * S), legTop = 0;
      if (below === 'stats') cBot = ST_Y - Math.round(130 * S);
      if (below === 'avg') { legTop = ST_Y + Math.round(14 * S) - legend(0, false); cBot = legTop - Math.round(60 * S); }
      if (series.length && xs && cBot - cTop > 40 * S) {
        // bucket every stream into columns along the chosen axis, carry gaps, smooth
        const cols = 180, xEnd = xs[xs.length - 1] || 1, X = c => P + c / (cols - 1) * (W - P * 2);
        series.forEach(g => { const sum = new Array(cols).fill(0), cnt = new Array(cols).fill(0);
          g.plot.forEach((v, i) => { if (v == null || xs[i] == null) return; const c = Math.min(cols - 1, Math.floor(xs[i] / xEnd * (cols - 1))); sum[c] += v; cnt[c]++; });
          let last = null; const v = sum.map((a, c) => cnt[c] ? (last = a / cnt[c]) : last);
          const f = v.findIndex(x => x != null); for (let c = 0; c < f; c++) v[c] = v[f];
          g.v = v.map((_, c) => { let a = 0, k = 0; for (let d2 = -2; d2 <= 2; d2++) if (v[c + d2] != null) { a += v[c + d2]; k++; } return g.conv(a / k); });
          g.lo = ['altitude', 'temp', 'heartrate'].includes(g.k) ? Math.min(...g.v) : 0; g.hi = Math.max(...g.v); });
        const draw = (g, rTop, rBot, fill, lw) => { const Y = b => rBot - (b - g.lo) / ((g.hi - g.lo) || 1) * (rBot - rTop) * 0.9;
          if (fill) { const gr = ctx.createLinearGradient(0, rTop, 0, rBot); gr.addColorStop(0, withAlpha(g.col, fill)); gr.addColorStop(1, withAlpha(g.col, 0x06));
            ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(X(0), rBot); g.v.forEach((b, c) => ctx.lineTo(X(c), Y(b))); ctx.lineTo(X(cols - 1), rBot); ctx.closePath(); ctx.fill(); }
          if (lw) { ctx.strokeStyle = g.col; ctx.lineWidth = Math.max(1, lw * S); ctx.lineJoin = 'round'; ctx.beginPath(); g.v.forEach((b, c) => c ? ctx.lineTo(X(c), Y(b)) : ctx.moveTo(X(c), Y(b))); ctx.stroke(); } };
        // ride seconds → x on whichever axis is picked
        const xSec = s => { const i = tm ? tm.findIndex(t => t >= s) : -1; return P + (i < 0 ? 1 : Math.min(1, xs[i] / xEnd)) * (W - P * 2); };
        const hasPower = series.some(g => g.k === 'watts');
        if (graphOpts.mode === 'combined') {
          ctx.strokeStyle = withAlpha(sc.muted, 0x30); ctx.lineWidth = 1; [0.25, 0.5, 0.75].forEach(f => { const yy = cTop + (cBot - cTop) * f; ctx.beginPath(); ctx.moveTo(P, yy); ctx.lineTo(W - P, yy); ctx.stroke(); });
          series.filter(g => g.k === 'altitude').forEach(g => draw(g, cTop, cBot, 0x55, 2.5));
          series.filter(g => g.k !== 'altitude').forEach(g => draw(g, cTop, cBot, 0, 3));
          if (hasPower) markReps(xSec, cTop, cBot, cTop - Math.round(12 * S), true);
        } else {
          const n = series.length, gap = Math.round(18 * S), rh = (cBot - cTop - gap * (n - 1)) / n;
          series.forEach((g, i) => { const rTop = cTop + i * (rh + gap), rBot = rTop + rh;
            ctx.fillStyle = withAlpha(sc.muted, 0x40); ctx.fillRect(P, rBot, W - P * 2, Math.max(1, Math.round(S)));
            draw(g, rTop, rBot, 0x70, 3);
            if (g.k === 'watts') markReps(xSec, rTop, rBot, rTop + Math.round(16 * S), true);
            ctx.fillStyle = g.col; ctx.font = F(17, 800); ctx.textAlign = 'left'; ctx.fillText(g.name.toUpperCase(), P, rTop + Math.round(16 * S)); });
        }
        // axis: five ticks of time or distance
        ctx.fillStyle = sc.muted; ctx.font = F(18, 600);
        for (let i = 0; i <= 4; i++) { const v = xEnd * i / 4; ctx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
          ctx.fillText(byDist ? fmtD(v) : clockT(Math.round(v)), P + (W - P * 2) * i / 4, cBot + Math.round(32 * S)); }
      } else { ctx.fillStyle = sc.muted; ctx.font = F(24, 600); ctx.textAlign = 'center';
        ctx.fillText(!graphOpts.on.length ? 'Tick a graph to show' : !currentStreams ? 'Loading streams…' : 'None of these were recorded', W / 2, (cTop + cBot) / 2); }
      if (below === 'stats') rewindStats(ST_Y, unmarked());
      if (below === 'avg') legend(legTop, true);
      ctx.textAlign = 'left';
      break;
    }
  }
  if (TOP_CUT) ctx.restore();
  if (DY) { delete ctx.fillRect; ctx.restore(); }
}
