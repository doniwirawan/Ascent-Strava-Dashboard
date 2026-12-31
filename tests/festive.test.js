const test = require('node:test');
const assert = require('node:assert');
const { festiveDays, FEST_MOON } = require('../js/festive.js');
const { nearestLandmark } = require('../js/landmarks.js');

const on = (d, tz = '(GMT+08:00) Asia/Makassar') => (festiveDays({ start_date_local: d + 'T05:53:00Z', timezone: tz }) || []).join(' | ');

test('year end and start name the right year', () => {
  assert.match(on('2026-12-31'), /last activity of 2026/);
  assert.match(on('2027-01-01'), /first day of 2027/);
});

test('Galungan and Kuningan 2026-2030 match the published dates', () => {
  ['2026-06-17', '2027-01-13', '2027-08-11', '2028-03-08', '2028-10-04', '2029-05-02', '2029-11-28', '2030-06-26'].forEach(d => assert.match(on(d), /^Galungan/, d));
  ['2026-06-27', '2027-01-23', '2027-08-21', '2028-03-18', '2028-10-14', '2029-05-12', '2029-12-08', '2030-07-06'].forEach(d => assert.match(on(d), /^Kuningan/, d));
});

test('other pawukon days fall on their weekday', () => {
  const seen = {};
  for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2031, 0, 1); t += 864e5) {
    const s = on(new Date(t).toISOString().slice(0, 10)), m = s.match(/Saraswati|Pagerwesi|Tumpek Landep/);
    if (m) { seen[m[0]] = 1; assert.equal(new Date(t).getUTCDay(), m[0] === 'Pagerwesi' ? 3 : 6); }
  }
  assert.equal(Object.keys(seen).length, 3);
});

test('official 2027 holidays', () => {
  assert.match(on('2027-03-07'), /^Pengerupukan/);
  assert.match(on('2027-03-08'), /^Nyepi/);
  assert.match(on('2027-03-10'), /^Idul Fitri/);
  assert.match(on('2027-05-17'), /^Idul Adha/);
  assert.match(on('2027-05-20'), /^Waisak/);
  assert.match(on('2027-03-26'), /Good Friday/);
  assert.match(on('2027-03-28'), /Easter/);
  assert.match(on('2027-02-06'), /Lunar New Year \(/);
});

test('Easter 2028-2030, and projected dates say so', () => {
  ['2028-04-16', '2029-04-01', '2030-04-21'].forEach(d => assert.match(on(d), /Easter/, d));
  assert.match(on('2029-02-15'), /^Around Idul Fitri/);
  assert.doesNotMatch(on('2030-02-03'), /Around Lunar/);
});

test('every table date is a real date and shows up', () => {
  for (const [y, m] of Object.entries(FEST_MOON)) for (const v of Object.values(m).flat()) if (v !== true) assert.ok(on(y + '-' + v), y + '-' + v);
});

test('ordinary days are null, and Bali days stay in Bali', () => {
  assert.equal(festiveDays({ start_date_local: '2026-12-30T06:00:00Z', timezone: '(GMT+08:00) Asia/Makassar' }), null);
  assert.equal(on('2027-01-13', '(GMT+00:00) Europe/London'), '');
  assert.equal(on('2027-01-13', '(GMT+07:00) Asia/Jakarta'), '');
  assert.match(on('2026-12-31', '(GMT+00:00) Europe/London'), /New Year/);
  assert.equal(festiveDays({}), null);
});

test('the statue at the Klungkung-Karangasem border has its real name', () => {
  assert.equal(nearestLandmark(-8.55024, 115.481).n, 'Perbatasan Klungkung Karangasem');
  assert.equal(nearestLandmark(-8.55153, 115.46897).n, 'Pura Goa Lawah');
});
