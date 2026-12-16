import { strict as assert } from 'node:assert';
import { compare, stats } from './stats.mjs';

const sum = a => a.reduce((x,y) => x+y,0);
const count = rows => {
  const counts = {};
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return counts;
};
const times = rows => stats(rows.map(r => r.ns / 1e6));
const good = rows => rows.filter(r => r.status === 'ok');
const byRound = rows => new Map(rows.map(r => [r.round,r]));
function paired(a,b) {
  const second = byRound(good(b));
  const matches = good(a).filter(r => second.has(r.round));
  return compare(matches.map(r => [r.ns / 1e6, second.get(r.round).ns / 1e6]));
}

function outcome(samples,plan,client) {
  const rows = samples.filter(r => r.client === client);
  const warm = rows.filter(r => r.phase === 'warmup');
  const run = rows.filter(r => r.phase === 'measured');
  const passed = good(run);
  const scored = run.filter(r => Number.isInteger(r.tp));
  const [tp,fp,fn] = ['tp','fp','fn'].map(k => sum(scored.map(r => r[k])));
  let streak = 0, longest = 0;
  for (const row of run) {
    streak = row.status === 'ok' ? 0 : streak + 1;
    longest = Math.max(streak,longest);
  }
  const half = plan.rounds/2;
  return {
    planned:plan.rounds, attempted:run.length, correct:passed.length, exact:passed.filter(r => r.exact).length,
    unrun:plan.rounds-run.length, outcomes:count(run), longestFailureStreak:longest,
    acknowledgements:count(run.filter(r => r.ack).map(r => ({status:r.ack}))),
    warmup:{planned:plan.warmups,attempted:warm.length,outcomes:count(warm)},
    facts:{scored:scored.length,tp,fp,fn,precision:tp+fp ? tp/(tp+fp) : null, recall:tp+fn ? tp/(tp+fn) : null},
    correctMs:times(passed), failedMs:times(run.filter(r => r.status !== 'ok')),
    firstHalfMs:times(passed.filter(r => r.round < half)).p50,
    secondHalfMs:times(passed.filter(r => r.round >= half)).p50
  };
}

export function resourceSummary(blocks) {
  const groups = new Map();
  for (const b of blocks.filter(b => b.valid)) {
    for (const [scope,values] of Object.entries(b.counters.groups)) {
      // The idle Controle tree observed in a CU block is not the CU backend.
      if (scope === 'controller' && b.client !== 'pc') continue;
      const key = [b.name,b.client,scope].join('/');
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push({...values,calls:b.calls});
    }
  }
  const result = [];
  for (const [key,entries] of groups) {
    const [name,client,scope] = key.split('/');
    const calls = sum(entries.map(e => e.calls));
    const perCall = prop => sum(entries.map(e => e[prop]))/calls;
    const memory = prop => stats(entries.map(e => e[prop]/1048576));
    result.push({
      name,client,scope,blocks:entries.length,calls,
      cpuMsPerCall:perCall('cpuMs'),
      millionCyclesPerCall:entries.every(e => Number.isFinite(e.cycles)) ? perCall('cycles')/1e6 : null,
      privateMiB:memory('privateAfter').p50,workingMiB:memory('workingAfter').p50,
      maxEndpointPrivateMiB:memory('privateAfter').max,
      privateDeltaBytes:sum(entries.map(e => e.privateAfter-e.privateBefore)),
      handlesDelta:sum(entries.map(e => e.handlesAfter-e.handlesBefore))
    });
  }
  return result;
}

export function summarize(m,events) {
  const start = events[0], last = events.at(-1);
  assert.equal(m.schema,1);
  assert(start?.event === 'begin' && start.schema === 1 && start.id === m.id, 'Wrong run');
  assert.equal(Boolean(m.plugin),start.paired,'Wrong client mode');
  const clients = start.paired ? ['pc','cu'] : ['pc'];
  const plans = new Map(), seen = new Set(), blocks = [], data = new Map();
  const problems = [];
  for (const [idx,row] of events.entries()) {
    assert.equal(row.seq,idx+1,'Missing, duplicate or reordered event');
    assert(row.event !== 'end' || idx === events.length-1,'Events after end');
    if (row.event === 'plan') {
      assert(!plans.has(row.name) && /^[a-z-]+$/.test(row.name),'Invalid plan');
      assert(Number.isInteger(row.rounds) && row.rounds > 0 && Number.isInteger(row.warmups) && row.warmups >= 0);
      assert.deepEqual(row.clients,clients);
      plans.set(row.name,row);
      data.set(row.name,[]);
    }
    if (['excluded','suspended','rebound','opening_unconfirmed','resource_skip'].includes(row.event)) problems.push(row);
    if (row.event === 'sample') {
      const plan = plans.get(row.name);
      assert(plan && clients.includes(row.client),'Unexpected sample');
      assert(Number.isSafeInteger(row.ns) && row.ns >= 0 && Number.isSafeInteger(row.round),'Invalid time or round');
      assert(['warmup','measured','resource'].includes(row.phase),'Unknown phase');
      assert(/^[a-z_]+$/.test(row.status),'Unknown status format');
      if (['ok','mismatch'].includes(row.status)) {
        assert([row.tp,row.fp,row.fn].every(n => Number.isInteger(n) && n >= 0),'Missing validation');
        assert((row.status === 'ok') === (row.fp === 0 && row.fn === 0 && row.tp > 0),'Inconsistent validation');
        assert.equal(typeof row.exact,'boolean');
      }
      const resource = row.phase === 'resource';
      if (!resource) {
        assert(row.round >= -plan.warmups && row.round < plan.rounds);
        assert.equal(row.round < 0,row.phase === 'warmup');
        const first = clients.length === 1 || row.round%2===0 ? 'pc' : 'cu';
        assert.equal(row.position,Number(row.client !== first),'Client order mismatch');
      } else {
        assert(row.round >= 0 && row.round < m.resourceCalls);
        assert(Number.isInteger(row.position) && row.position >= 0);
      }
      const key = [row.name,row.client,row.phase,row.round,resource ? row.position : ''].join('/');
      assert(!seen.has(key),'Duplicate sample '+key);
      seen.add(key);
      data.get(row.name).push(row);
    }
    if (row.event === 'block') {
      const samples = data.get(row.name).filter(r => r.client === row.client &&
        r.phase === 'resource' && r.position === row.block);
      assert.equal(samples.length,row.calls);
      assert(!blocks.some(b => b.name === row.name && b.block === row.block),'Duplicate block');
      if (row.valid) assert(row.calls === m.resourceCalls && good(samples).length === row.calls && !row.counters.treeChanged);
      else problems.push({event:'invalid_block',name:row.name,block:row.block});
      blocks.push(row);
    }
  }
  const tasks = {};
  for (const [name,plan] of plans) {
    const rows = data.get(name);
    const task = {};
    for (const c of clients) task[c] = outcome(rows,plan,c);
    if (start.paired) {
      // A repeated read cannot stand in for a switch if the other window
      // was suspended. Both tools must have actually read the preceding app.
      const prior = name === 'switch-map' ? 'switch-zip' : name === 'switch-zip' ? 'switch-map' : null;
      const list = id => {
        const previous = byRound(good((data.get(prior) ?? []).filter(r => r.client === id)));
        return rows.filter(r => r.client === id && r.phase === 'measured' &&
          (!prior || previous.has(name === 'switch-map' ? r.round - 1 : r.round)));
      };
      task.paired = paired(list('pc'),list('cu'));
    }
    tasks[name] = task;
  }
  const map = {};
  if (tasks.map && tasks['map-field']) {
    for (const c of clients) {
      const list = name => data.get(name).filter(r => r.client === c && r.phase === 'measured');
      const v = paired(list('map-field'),list('map'));
      map[c] = {pairs:v.pairs,fieldFaster:v.faster,ties:v.ties,fullFaster:v.slower,
        field:v.pc,full:v.cu,fullOverField:v.ratioOfMedians,medianSavingMs:v.differenceMs};
    }
  }
  const zip = {};
  if (tasks.zip && tasks['zip-names']) {
    for (const c of clients) {
      const list = name => data.get(name).filter(r => r.client === c && r.phase === 'measured');
      const v = paired(list('zip-names'),list('zip'));
      zip[c] = {pairs:v.pairs,namesFaster:v.faster,ties:v.ties,fullFaster:v.slower,
        names:v.pc,full:v.cu,fullOverNames:v.ratioOfMedians,medianSavingMs:v.differenceMs};
    }
  }
  const ended = last.event === 'end';
  const complete = ended && last.reason === 'completed';
  const gaps = !plans.size || problems.length > 0 || Object.values(tasks).some(task => clients.some(c =>
    task[c].acknowledgements.unconfirmed > 0 ||
    task[c].unrun > 0 || task[c].correct < task[c].attempted || task[c].warmup.attempted !== task[c].warmup.planned ||
    (task[c].warmup.outcomes.ok ?? 0) < task[c].warmup.attempted));
  const clean = ended && !last.pending.length && Object.values(last.exits).every(n => n === 0);
  return {id:m.id,paired:start.paired,complete,clean,gaps,begin:start.at,end:ended ? last : null,
    problems,tasks,map,zip,resources:resourceSummary(blocks),invalidBlocks:blocks.filter(b => !b.valid).length};
}
