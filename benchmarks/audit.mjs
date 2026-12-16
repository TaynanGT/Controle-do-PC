import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { compare, stats } from './stats.mjs';

const [source, readme] = process.argv.slice(2);
assert(source && readme, 'Usage: node audit.mjs <5.7.1 sample directory> <README.md at v5.7.1>');
const text = readFileSync(readme, 'utf8');
const release = 'e4e90ec6d7ab50a82000fa15c472b663fb2905075a7e5b08c10e4cc55ce24bcc';
const load = name => {
  const file = JSON.parse(readFileSync(join(source, name + '.json'), 'utf8'));
  assert.equal(file.exe, release, name);
  if (name !== 'edits') assert.equal(file.computer_use, '26.1212.32238', name);
  return file;
};

// Match every key in order, including excluded warm-ups. Never zip loose arrays.
function checkRows(file, expected, timeIndex, tail) {
  assert.equal(file.rows.length, expected.length);
  return file.rows.map((row, i) => {
    assert.deepEqual(row.slice(0, timeIndex), expected[i], 'Unexpected schedule at row ' + (i + 1));
    assert(Number.isSafeInteger(row[timeIndex]) && row[timeIndex] > 0);
    assert.deepEqual(row.slice(timeIndex + 1), tail(row));
    return row;
  });
}
const seq = (start, end) => Array.from({length:end - start}, (_, i) => i + start);
const order = i => i % 2 === 0 ? [0, 1] : [1, 0];
const listing = load('listings');
assert.equal(listing.setup, '634b6cc898c00ea1f7e0778ff7f497049ccf02d553ea326d7c670b0ae2e18a79');
assert.deepEqual(listing.clients, ['Computer Use', '5.7.0', '5.7.1']);
const orders = [[0,1,2],[1,2,0],[2,0,1],[0,2,1],[2,1,0],[1,0,2]];
const list = checkRows(listing, seq(-12,120).flatMap(i => orders[(i+12)%6].map(c => [i,c])),
  2, r => [r[1] === 0 ? 4 : 7, 1, 1]).filter(r => r[0] >= 0);
const series = c => list.filter(r => r[1] === c).map(r => r[2] / 1e6);
const [cu, old, pc] = [0,1,2].map(series);
const results = { windows:compare(pc.map((time,i) => [time,cu[i]])) };
const v570 = stats(old);
const gain = (1 - results.windows.pc.p50 / v570.p50) * 100;
const wins = pc.filter((time,i) => time < old[i]).length;
assert(text.includes(gain.toFixed(1) + '%') && text.includes(wins + ' of 120'));
for (const [tool, times, n] of [['Controle do PC 5.7.1',pc,7],['Controle do PC 5.7.0',old,7],['Codex Computer Use',cu,4]]) {
  const s = stats(times);
  assert(text.includes('| ' + tool + ' | ' + s.p50.toFixed(3) + ' ms | ' + s.p90.toFixed(3) + ' ms | ' + n + ' |'), tool);
}
const readCases = new Map();
function reads(file, schedule, switched) {
  const rows = checkRows(load(file), schedule.flatMap(row => order(row[1]).map(c => [...row,c])), 5, () => [1]);
  for (let i = 0; i < rows.length; i += 2) {
    const [,round,size,compact] = rows[i];
    if (round < 0) continue;
    const label = 'Read ' + size + (switched ? ' fields after switching forms' :
      compact ? ' fields again, text fields only' : ' fields again, full list');
    if (!readCases.has(label)) readCases.set(label, []);
    const pair = rows.slice(i, i+2).sort((a,b) => b[4] - a[4]);
    readCases.get(label).push(pair.map(row => row[5] / 1e6));
  }
}
const rounds = seq(-4,40);
reads('alternating', rounds.flatMap(i => [[0,i,9,0],[0,i,153,0]]), true);
const cases = [[9,0],[153,0],[153,1],[9,1]];
for (let b = 0; b < 4; b++) {
  const rotated = cases.slice(b).concat(cases.slice(0,b));
  reads('repeats-' + b, rotated.flatMap(c => rounds.map(i => [b,i,...c])), false);
}
const format = s => s.p50.toFixed(2) + ' / ' + s.p90.toFixed(2);
for (const [label, pairs] of readCases) {
  const s = compare(pairs);
  results[label] = s;
  assert(text.includes('| ' + label + ' | ' + format(s.pc) + ' | ' + format(s.cu) + ' | ' +
    s.faster + '/' + s.pairs + ' |'), label);
}
const count = key => Object.values(results).reduce((n, c) => n + c[key], 0);
assert.equal(Object.keys(results).length, 7);
assert(text.includes(count('faster') + ' of ' + count('pairs') + ' comparisons'));
const edits = load('edits');
assert.deepEqual(edits.clients, ['5.7.0','5.7.1']);
const editRows = checkRows(edits, rounds.flatMap(i => order(i).map(c => [i,c])), 2, () => [1]);
const editTimes = c => editRows.filter(r => r[0] >= 0 && r[1] === c).map(r => r[2]/1e6);
const before = editTimes(0), after = editTimes(1);
for (const data of [before, after]) {
  const s = stats(data);
  assert(text.includes(s.p50.toFixed(2) + ' ms** at the median (' + s.p90.toFixed(2) + ' ms at P90)') ||
         text.includes(s.p50.toFixed(2) + ' ms** (' + s.p90.toFixed(2) + ' ms at P90)'));
}
assert(after.every((t,i) => t < before[i]) && text.includes('won all 40 pairs'));
console.log(JSON.stringify({
  direct: {faster:count('faster'),ties:count('ties'),pairs:count('pairs'),results},
  versions: {windows:{v570, gainPercent:gain, wins}, edits:{v570:stats(before), v571:stats(after)}}
}, null, 2));
