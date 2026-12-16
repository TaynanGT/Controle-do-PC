import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { summarize } from './summary.mjs';

if (!process.argv[2]) throw Error('Usage: node report.mjs RUN_DIRECTORY');
const dir = resolve(process.argv[2]);
const output = process.argv[3] ? resolve(process.argv[3]) : dir;
if (output !== dir) mkdirSync(output,{recursive:true});
const read = name => readFileSync(join(dir,name),'utf8');
const raw = read('events.jsonl'), manifest = read('manifest.json');
const meta = JSON.parse(manifest);
const events = raw.trimEnd().split(/\r?\n/).map(line => JSON.parse(line));
const summary = summarize(meta,events);
const hash = source => createHash('sha256').update(source,'utf8').digest('hex');
summary.hash = {events:hash(raw),manifest:hash(manifest)};
function save(name,body) {
  const path = join(output,name);
  try { writeFileSync(path,body,{flag:'wx'}); }
  catch (error) {
    if (error.code !== 'EEXIST' || readFileSync(path,'utf8') !== body) throw Error('Output already exists and differs: '+name);
  }
}
function csv(name,rows,keys) {
  const escape = s => {
    if (s == null) return '';
    if (typeof s === 'string' && !/^[A-Za-z][A-Za-z0-9_-]*$/.test(s)) throw Error('Invalid CSV label');
    return String(s);
  };
  save(name,[keys.join(','),...rows.map(r => keys.map(k => escape(r[k])).join(','))].join('\r\n')+'\r\n');
}
const samples = events.filter(e => e.event === 'sample');
csv('calls.csv',samples,['seq','name','phase','round','position','client','ns','status','exact','tp','fp','fn','returned','ack']);
csv('resources.csv',summary.resources,['name','client','scope','blocks','calls','cpuMsPerCall','millionCyclesPerCall',
  'privateMiB','workingMiB','maxEndpointPrivateMiB','privateDeltaBytes','handlesDelta']);
save('summary.json',JSON.stringify(summary,null,2)+'\n');

const num = v => v == null ? '—' : v.toFixed(3);
const label = {pc:'Controle',cu:'Computer Use'};
const lines = [
  '# Windows app benchmark', '',
  [meta.os,meta.cpu,meta.threads+' logical processors',meta.locale].join(' · '), '',
  'Controle do PC '+meta.pcVersion+' · '+(summary.paired ? 'Computer Use '+meta.plugin : 'Controle only')+' · '+meta.id,'',
  !summary.complete ? '**Incomplete.** '+(summary.end?.reason ?? 'Missing end event.') :
    summary.gaps ? '**Finished with gaps.** See the exclusions, failures and skipped calls below.' : '**Finished.**','',
  ...(!summary.clean ? ['**Check cleanup in the end event.**',''] : []),
  '## Correctness and stability','',
  '| Task | Client | Correct / tried | Exact | Unrun | Warm-up failures | Longest failure streak | First / last half P50 (ms) |',
  '|---|---|---:|---:|---:|---:|---:|---:|'
];
function row(...cells) { lines.push('| '+cells.join(' | ')+' |'); }
const clients = summary.paired ? ['pc','cu'] : ['pc'];
for (const [name,t] of Object.entries(summary.tasks)) {
  for (const c of clients) {
    const s = t[c];
    row(name,label[c],s.correct+'/'+s.attempted,s.exact,s.unrun,s.warmup.attempted-(s.warmup.outcomes.ok ?? 0),
      s.longestFailureStreak,num(s.firstHalfMs)+' / '+num(s.secondHalfMs));
  }
}
lines.push('','Correct allows one trailing RichEdit paragraph mark in the Character Map field. Exact allows none.',
  'Counts concern only the expected controls, files and windows. Unrun calls have no recorded outcome.','');
if (summary.tasks['edit-map']) {
  const counts = summary.tasks['edit-map'].pc.acknowledgements;
  lines.push(Object.keys(counts).length ?
    'Controle explicitly flagged '+(counts.unconfirmed ?? 0)+' edit(s) as unconfirmed. Readback and client confirmation are separate checks.' :
    'This recording does not include edit acknowledgements. Only the subsequent read was checked.','');
}
if (summary.paired) {
  lines.push('## Matched calls','',
    '| Task | Valid pairs | Controle P50 / P90 / P95 (ms) | Computer Use P50 / P90 / P95 (ms) | Faster PC / CU / ties | Median CU minus PC (ms) |',
    '|---|---:|---:|---:|---:|---:|');
  const pct = s => [s.p50,s.p90,s.p95].map(num).join(' / ');
  for (const [name,t] of Object.entries(summary.tasks)) {
    const v = t.paired;
    row(name,v.pairs,pct(v.pc),pct(v.cu),[v.faster,v.slower,v.ties].join(' / '),num(v.differenceMs));
  }
  lines.push('','Includes only rounds where both results were correct. P90 and P95 use nearest rank. Small samples have coarse tails.','');
} else {
  lines.push('## Correct calls','', '| Task | Count | P50 (ms) | P90 (ms) | P95 (ms) |','|---|---:|---:|---:|---:|');
  for (const [name,t] of Object.entries(summary.tasks)) {
    const s = t.pc.correctMs;
    row(name,s.n,num(s.p50),num(s.p90),num(s.p95));
  }
}
lines.push('','## Resource blocks','','| Task | Client | Scope | Calls | CPU ms/call | Million cycles/call | Private MiB | Working set MiB |',
  '|---|---|---|---:|---:|---:|---:|---:|');
for (const r of summary.resources) {
  const target = r.name.split('-')[0];
  if (!['controller','driver',target].includes(r.scope)) continue;
  row(r.name,label[r.client],r.scope,r.calls,num(r.cpuMsPerCall),num(r.millionCyclesPerCall),num(r.privateMiB),num(r.workingMiB));
}
lines.push('','Memory shows median block endpoints. The driver is the JavaScript host. Application counters include background work.',
  'The Controle tree excludes the setup client. The internal Computer Use service has no public PID here. Its memory and CPU are unknown.',
  'CPU time can round to zero. Cycles are reported separately. See resources.csv for all application counters.','',
  '## Coverage and exclusions','');
for (const [app,why] of Object.entries(meta.skipped)) lines.push('- '+app+' · '+why);
for (const p of summary.problems) lines.push('- '+[p.event,p.key,p.name,p.reason,p.round].filter(x => x != null).join(' · '));
if (!summary.problems.length && !Object.keys(meta.skipped).length) lines.push('All requested targets were available.');
lines.push('','See summary.json for precision, recall, unpaired timings, error classes, paired read variants and input hashes.',
  'The numeric call log is in calls.csv. Only events.jsonl and manifest.json are required to recompute the report.','');
save('report.md',lines.join('\n'));
console.log(JSON.stringify({tasks:Object.keys(summary.tasks).length,samples:samples.length,complete:summary.complete,
  clean:summary.clean,gaps:summary.gaps,invalidBlocks:summary.invalidBlocks}));
if (!summary.complete || !summary.clean) process.exitCode = 2;
