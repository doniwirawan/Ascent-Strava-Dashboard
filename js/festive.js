/* ── FESTIVE DAYS ──
   What is special about an activity's date, for AI captions: New Year's Eve
   ("last ride of 2026"), Balinese holy days, Indonesian and international days.
   Also loaded by api/strava-webhook.js, hence the module.exports at the end.

   Balinese pawukon days (Galungan, Kuningan, Saraswati, ...) repeat every 210
   days and Easter is computed, so both work for any year. Moon-based days need
   FEST_MOON below, which covers 2026-2030. Sources: 2026 and 2027 = the
   government's SKB 3 Menteri. 2028-2030 are calendar projections: extend or
   correct them when each year's SKB comes out (usually September before). */
const FEST_MOON = {
  2026: { nyepi: '03-19', imlek: '02-17', fitri: '03-21', adha: '05-27', waisak: '05-31', hijri: '06-16', maulid: '08-25', isra: ['01-16'] },
  2027: { nyepi: '03-08', imlek: '02-06', fitri: '03-10', adha: '05-17', waisak: '05-20', hijri: '06-06', maulid: '08-15', isra: ['01-05', '12-26'] },
  2028: { nyepi: '03-26', imlek: '01-26', fitri: '02-26', adha: '05-05', waisak: '05-09', hijri: '05-25', maulid: '08-03', isra: ['12-15'], projected: true },
  2029: { nyepi: '03-15', imlek: '02-13', fitri: '02-15', adha: '04-24', waisak: '05-28', hijri: '05-14', maulid: '07-24', isra: ['12-04'], projected: true },
  2030: { nyepi: '03-05', imlek: '02-03', fitri: '02-04', adha: '04-13', waisak: '05-17', hijri: '05-04', maulid: '07-13', isra: ['11-23'], projected: true },
};

/* Days after Galungan (Wednesday Dungulan) in the 210-day cycle. */
const FEST_PAWUKON = {
  209: 'Penampahan Galungan (the day before Galungan in Bali)',
  0: 'Galungan (Balinese Hindu holy day, dharma winning over adharma; penjor line the roads)',
  1: 'Umanis Galungan (the day after Galungan, family visits and outings in Bali)',
  10: 'Kuningan (Balinese Hindu holy day that closes the Galungan season)',
  136: 'Saraswati (Balinese Hindu day of knowledge)',
  140: 'Pagerwesi (Balinese Hindu holy day of spiritual strength)',
  150: 'Tumpek Landep (Balinese day for blessing metal things, today also vehicles and bikes)',
};

const FEST_INDONESIA = {
  '04-21': 'Kartini Day in Indonesia',
  '06-01': 'Pancasila Day in Indonesia',
  '08-17': 'Indonesian Independence Day',
  '10-02': 'National Batik Day in Indonesia',
  '10-28': 'Youth Pledge Day in Indonesia',
  '11-10': 'Heroes Day in Indonesia (a remembrance day)',
};

const FEST_WORLD = {
  '02-14': "Valentine's Day",
  '03-08': "International Women's Day",
  '04-01': "April Fools' Day",
  '04-22': 'Earth Day',
  '05-01': 'Labour Day',
  '06-03': 'World Bicycle Day',
  '06-05': 'World Environment Day',
  '09-22': 'World Car Free Day',
  '10-31': 'Halloween',
  '12-24': 'Christmas Eve',
  '12-25': 'Christmas Day',
};

const _festDay = iso => Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000);

function _festEaster(y) {   // Gregorian computus
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return _festDay(y + '-' + String(Math.floor(n / 31)).padStart(2, '0') + '-' + String(n % 31 + 1).padStart(2, '0'));
}

/* What is special about this activity's local date: an array of at most two
   short descriptions, most important first, or null. Strava's timezone decides
   which calendars apply (Bali shares Asia/Makassar), so it also works for
   virtual rides and never needs the start location. */
function festiveDays(a) {
  const date = String((a && (a.start_date_local || a.start_date)) || '').slice(0, 10);
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const y = +date.slice(0, 4), md = date.slice(5), day = _festDay(date), tz = String(a.timezone || '');
  const bali = /Asia\/Makassar/.test(tz), indo = bali || /Asia\/(Jakarta|Pontianak|Jayapura)/.test(tz);
  const out = [], add = s => { if (s) out.push(s); };

  if (md === '12-31') add("New Year's Eve: likely my last activity of " + y);
  if (md === '01-01') add("New Year's Day: the first day of " + y);

  const M = FEST_MOON[y];
  // A projected date can still move by a day, so the caption shouldn't call it exact
  const moon = (mmdd, offset, label, sure) => {
    if (mmdd && day === _festDay(y + '-' + mmdd) + offset) add((M.projected && !sure ? 'Around ' : '') + label);
  };
  if (bali) {
    if (M) {
      moon(M.nyepi, -1, 'Pengerupukan (the eve of Nyepi in Bali, ogoh-ogoh parades tonight)');
      moon(M.nyepi, 0, 'Nyepi (Balinese Day of Silence and Saka New Year)');
      moon(M.nyepi, 1, 'Ngembak Geni (the day after Nyepi, Bali comes back to life)');
    }
    add(FEST_PAWUKON[(((day - _festDay('2026-06-17')) % 210) + 210) % 210]);
  }
  if (indo && M) {
    moon(M.fitri, -1, 'the eve of Idul Fitri (takbiran night)');
    moon(M.fitri, 0, 'Idul Fitri (Lebaran)');
    moon(M.fitri, 1, 'the second day of Idul Fitri (Lebaran)');
    moon(M.adha, 0, 'Idul Adha');
    moon(M.waisak, 0, 'Waisak (Vesak)');
    moon(M.hijri, 0, 'Islamic New Year');
    moon(M.maulid, 0, "Maulid (the Prophet Muhammad's birthday)");
    M.isra.forEach(d => moon(d, 0, "Isra Mi'raj"));
  }
  if (M) {
    moon(M.imlek, -1, 'Lunar New Year\'s Eve', true);
    moon(M.imlek, 0, 'Lunar New Year (Imlek)', true);
  }
  const easter = _festEaster(y);
  if (day === easter - 2) add('Good Friday (a solemn day)');
  if (day === easter) add('Easter Sunday');
  if (indo) add(FEST_INDONESIA[md]);
  add(FEST_WORLD[md]);
  return out.length ? out.slice(0, 2) : null;
}

/* The caption prompts' rule for the "occasion" field. */
const FESTIVE_RULE = 'If an "occasion" field is present, the activity happened on that day: make the first entry a clear theme of BOTH the title and the description, tied to the real numbers (e.g. on New Year\'s Eve, the last ride of that year, naming the year). Use the right word for the activity type (ride, run, walk...). A second entry is optional. If it says "Around", the exact date is uncertain, so say "around" too. Be warm and respectful about religious and remembrance days: the roast is only about my effort, never the holiday, its rituals or its followers. Never claim I prayed, attended a ceremony, partied or celebrated, and never invent yearly totals. If there is no "occasion" field, do not mention any holiday. ';

if (typeof module !== 'undefined') module.exports = { festiveDays, FESTIVE_RULE, FEST_MOON };
