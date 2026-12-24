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
