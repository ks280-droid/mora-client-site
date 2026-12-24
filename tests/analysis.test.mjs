import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window = globalThis;
await import('../js/parse.js');
await import('../js/savings.js');
await import('../js/sample.js');
const { parse: P, savings: S, sample } = RS;
const read = csv => P.readRows(P.parseCsv(csv), 'test.csv')[0];
const json = file => JSON.parse(readFileSync(new URL('../data/' + file, import.meta.url)));
const risk = json('risk.json');
const files = risk.price_years.map(year => json('prices/LZ_NORTH_' + year + '.json'));
function price(utc) {
  for (const {start, p} of files) {
    const n = p[(utc - start) / 15];
    if (n != null) return n / 100;
  }
  return null;
}

test('sample matches the reviewed report, with both fixed windows in order', () => {
  const m = read(sample.csv());
  const result = S.analyse(m, price, risk.months);
  assert.equal(result.total.kwh.toFixed(), '2187451');
  assert.equal((result.total.cost * 1000 / result.total.kwh).toFixed(2), '34.42');
  assert.equal((S.yearly([result]).saved * .2).toFixed(), '2054');
  assert.deepEqual(S.FIXED.map(h => Math.round(result.fixed[h] * .2)), [2198,1964]);
  assert.equal(Math.round(S.peaks([m]).top.kw), 462);
});

const analyseSpan = (from, to, keep = () => true) => {
  const meter = read(sample.csv(from, to));
  return S.analyse({readings: meter.readings.filter(keep)}, () => 40, risk.months);
};

test('a yearly figure needs 12 full months of complete Central dates', () => {
  // [start, end not included, whole dates, why there is no yearly figure]
  for (const [from, to, days, why] of [
    ['2025-01-01', '2026-01-01', 365, []],
    ['2025-03-09', '2026-03-09', 365, []], // starts on a 92-interval day
    ['2024-11-04', '2025-11-03', 364, ['short']],
    ['2024-01-01', '2024-12-31', 365, ['short']], // 365 dates of a leap year
    ['2024-01-01', '2025-01-01', 366, []],
    ['2025-01-01', '2025-12-31', 364, ['short']],
  ]) {
    const r = analyseSpan(from, to);
    assert.deepEqual([r.coverage.days, r.coverage.missing, S.shortfalls([r])], [days, 0, why], from + ' to ' + to);
    assert.equal(S.yearly([r]) === null, why.length > 0);
  }
});

test('gaps, sparse readings and lost clock-change hours have no yearly figure', () => {
  const noon = analyseSpan('2025-01-01', '2026-01-01', r => r.wall % 1440 === 720);
  assert.equal(noon.coverage.days, 365);
  assert.equal(noon.coverage.missing, 365 * 95); // 35,040 quarter hours in the year, one kept per date
  assert.deepEqual(S.shortfalls([noon]), ['gaps']);
  assert.equal(S.yearly([noon]), null);
  assert.ok(noon.total.cost > 0);

  const one = analyseSpan('2025-01-01', '2026-01-01', (r) => P.wallDate(r.wall) !== '2025-06-10' || r.wall % 1440 !== 0);
  assert.equal(one.coverage.missing, 1);
  assert.equal(S.yearly([one]), null);

  // The repeated fall hour given once: the date has 96 readings, but needs 100.
  const fall = P.dst(2025).fall, seen = new Set();
  const once = analyseSpan('2025-01-01', '2026-01-01', (r) => !seen.has(r.wall) && seen.add(r.wall));
  assert.equal(seen.has(fall + 60), true);
  assert.equal(once.coverage.missing, 4);
  assert.equal(S.yearly([once]), null);

  // Readings with no matching price count as missing too.
  const meter = read(sample.csv('2025-01-01', '2026-01-01')), hole = meter.readings[5000].utc;
  const unpriced = S.analyse(meter, (utc) => utc === hole ? null : 40, risk.months);
  assert.equal(unpriced.coverage.missing, 1);
  assert.equal(S.yearly([unpriced]), null);
});

test('meters must cover the same dates for a combined yearly figure', () => {
  const a = analyseSpan('2025-01-01', '2026-01-01'), b = analyseSpan('2025-01-01', '2026-01-02');
  assert.ok(S.yearly([a]) && S.yearly([b]));
  assert.deepEqual(S.shortfalls([a, b]), ['dates']);
  assert.equal(S.yearly([a, b]), null);
  assert.ok(Math.abs(S.yearly([a, a]).cost - 2 * a.total.cost) < 1e-6);
});

test('a PDF that fails, stalls or is cancelled is rejected, and the next one works', async () => {
  await import('../js/charts.js');
  await import('../js/config.js');
  await import('../js/report.js');
  const { report } = RS, original = { ...report };
  try {
    report.timeout = 20;
    report.make = async () => { throw new Error('layout'); };
    await assert.rejects(report.blob({}), /layout/);
    report.make = async () => ({ getBlob() { throw 'sync failure'; } });
    await assert.rejects(report.blob({}), (e) => e === 'sync failure');
    report.make = async () => ({ getBlob() {} }); // pdfmake's asynchronous failure: no callback
    await assert.rejects(report.blob({}), /too long/);
    report.make = () => new Promise(() => {}); // a font or script that never arrives
    await assert.rejects(report.blob({}), /too long/);

    report.timeout = 5000;
    let late, started;
    const layout = new Promise((ok) => { started = ok; });
    report.make = async () => ({ getBlob(done) { late = done; started(); } });
    const abort = new AbortController(), cancelled = report.blob({}, abort.signal);
    await layout;
    abort.abort();
    await assert.rejects(cancelled, /cancelled/);
    late('stale'); // must be ignored
    await assert.rejects(report.blob({}, abort.signal), /cancelled/);
    report.make = async () => ({ getBlob: (done) => done('file') });
    assert.equal(await report.blob({}, new AbortController().signal), 'file');
  } finally { Object.assign(report, original); }
});

test('history, advice and stress cost use the same three highest positive hours', () => {
  const meter = read(sample.csv('2026-01-01','2026-01-02'));
  for (const [values, expected] of [
    [[.02, .03, .02, .04, .01], [1, 2, 4]],
    [[0, .001, .009, .002, .003], [3, 4, 5]],
    [[0, .001, 0, .02], [2, 4]],
    [[], []],
  ]) {
    const eea = Array(24).fill(0);
    eea.splice(0, values.length, ...values);
    const months = {'2026-01': {eea, tier: 'MONITOR'}};
    const result = S.analyse(meter, () => 40, months);
    const [plan, missing] = S.outlook(months, new Date(2026, 0, 1), result);
    assert.deepEqual(result.months[0].risk, expected);
    assert.deepEqual(plan.flags, expected);
    const cost = expected.reduce((sum, hour) => sum + result.months[0].kw[hour - 1] * 5, 0);
    assert.ok(Math.abs(plan.stress - cost) < 1e-8);
    assert.deepEqual(missing, {month: '2026-02'});
  }
});

test('Central clock changes preserve all actual quarter hours', () => {
  for (const [start,end,count] of [['2026-03-08','2026-03-09',92],['2026-11-01','2026-11-02',100]]) {
    const {readings} = read(sample.csv(start,end));
    assert.equal(readings.length, count);
    assert.ok(readings.slice(1).every((r,i) => r.utc - readings[i].utc === 15));
  }
});

test('a short file still requires quarter-hour timestamps', () => {
  for (const times of [['08:05','08:20'],['08:00','09:00','10:00']]) {
    assert.throws(() => read('date,start_time,kwh\n' + times.map(t => '2026-01-01,'+t+',1').join('\n')), P.FileError);
  }
});

test('a missing consumption row does not remove its market price as a shift destination', () => {
  const m = read(sample.csv('2026-01-01','2026-01-02'));
  const eea = Array(24).fill(0);
  eea[7] = 0.1;
  const evaluate = readings => S.analyse({readings}, () => 40, {'2026-01':{eea}});
  const subset = m.readings.filter(r => r.wall % 1440 >= 420 && r.wall % 1440 < 480);
  const priceAt = utc => subset.some(r => r.utc === utc) ? 100 : 20;
  const result = S.analyse({readings:subset},priceAt,{'2026-01':{eea}});
  assert.equal(S.yearly([result]),null);
  assert.equal(evaluate(subset).total.saved,0);
  assert.ok(Math.abs(result.total.saved - result.total.kwh * .08) < 1e-8);
});

test('combined demand uses simultaneous readings only', () => {
  const a = read(sample.csv('2026-01-01','2026-01-02'));
  const b = {readings:a.readings.slice(1)};
  const result = S.peaks([a,b]);
  assert.equal(result.partial,true);
  assert.equal(result.top.kw,2*S.peaks([b]).top.kw);
  assert.equal(S.peaks([b,{readings:a.readings.slice(0,1)}]).top,null);
});

test('negative hourly prices render below zero without invalid SVG dimensions', async () => {
  await import('../js/charts.js');
  const values = Array(24).fill(0);
  const svg = RS.charts.day({kw:values,px:[-42,...values.slice(1)],risk:[]});
  assert.doesNotMatch(svg, /NaN|Infinity|height="-/);
  assert.match(svg, /\$-40/);
});
