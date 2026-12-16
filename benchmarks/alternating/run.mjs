import {isDeepStrictEqual} from 'node:util';
import { openSync, writeSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { Desktop, config, controls, selector, snapshot, write } from './desktop.mjs';
import { deadline, failure } from './clients.mjs';
import { acknowledgement, listCheck, liveText, parseTree, readCheck } from './checks.mjs';

export function order(index, paired = true) {
  if (!paired) return ['pc'];
  return index % 2 === 0 ? ['pc','cu'] : ['cu','pc'];
}

const hardErrors = ['interrupted','closed_stream','unexpected_eof','rpc_error','invalid_json','deadline','target_changed'];
const ms = () => performance.now();
const ns = start => Math.round((ms()-start) * 1e6);

export async function open(path, sky = null) {
  const cfg = await config(path,sky);
  const file = openSync(join(cfg.directory,'events.jsonl'),'wx');
  let seq = 0;
  const log = data => writeSync(file,JSON.stringify({seq:++seq,...data})+'\n');
  const d = new Desktop(cfg,sky,log);
  const m = cfg.manifest;
  const paired = Boolean(sky);
  const clients = i => order(i,paired);
  let stage = 'setup', editing, editRound = 0, pendingPc;
  let active = [], retired = [];
  const invalid = new Set(), unusable = new Set();
  const plans = [];
  let map, zip;

  function plan(name, target, rounds=m.rounds, warmups=m.warmups) {
    const job = {name,target,rounds,warmups};
    plans.push(job);
    log({event:'plan',name,rounds,warmups,clients:clients(0)});
    return job;
  }

  async function finish(reason) {
    if (stage === 'closed') return;
    stage = 'closed';
    const cleanup = await d.close();
    const result = {event:'end',reason,...cleanup,at:new Date().toISOString()};
    log(result);
    closeSync(file);
    return result;
  }

  async function guarded(fn) {
    try { return await fn(); }
    catch (e) {
      if (stage !== 'closed') {
        if (e.failure === 'interrupted') d.uncertain = true;
        await finish(e.failure ?? 'aborted');
      }
      throw e;
    }
  }

  function invoke(client,job,edit) {
    const target = job.target;
    if (!target) {
      return client === 'pc' ? d.pc.call('contexto',{}) : sky.list_windows();
    }
    if (client === 'pc') {
      if (job.name === 'map-ids' || job.name === 'map-ids-live') {
        return d.pc.call('controles',{...controls(target),ids:['102','103','104','105','119']});
      }
      if (job.name === 'zip-items' || job.name === 'zip-items-names') {
        return d.pc.call('controles',{...controls(target),lista_id:'1001',valores:job.name==='zip-items'});
      }
      if (job.name === 'map-field') return d.pc.call('ler',{...selector(target),id:'104',detalhes:true});
      if (job.name === 'zip-names') {
        return d.pc.call('controles',{...controls(target),valores:false});
      }
      const read = () => d.pc.call('controles',controls(target));
      return edit ? write(d.pc,target,edit.value).then(reply => {
        edit.reply = reply;
        return read();
      }) : read();
    }
    if (!edit) return snapshot(sky,target.window);
    return sky.set_value({window:edit.observation.window,element_index:edit.index,value:edit.value})
      .then(() => snapshot(sky,edit.observation.window));
  }

  async function sample(job,client,round,position,phase,edit,buffer) {
    const t = job.target;
    const row = {event:'sample',name:job.name,phase,round,position,client};
    const record = data => buffer ? buffer.push(data) : log(data);
    let raw, error;
    const start = ms();
    try {
      raw = await deadline(() => invoke(client,job,edit),m.timeoutMs);
    } catch (e) { error = e; }
    row.ns = ns(start);
    if (edit) row.ack = acknowledgement(edit.reply);
    // Timing stops before parsing, checking the expected value or writing anything.
    const result = error ? {status:error.failure ?? 'api_error'} :
      t ? readCheck(client,t,raw,m.id,edit?.value ?? t.value,job.name) : listCheck(client,active,raw,retired);
    if (client === 'cu' && t && raw?.window && result.status !== 'target_changed') t.window = raw.window;
    Object.assign(row,result);
    record(row);
    if (result.status !== 'ok') {
      if (phase !== 'warmup') invalid.add(job.name);
      if (hardErrors.includes(result.status)) throw failure(result.status);
      if (edit) throw failure('edit_unconfirmed');
    }
    return {result,raw};
  }

  async function pair(job,i) {
    const phase = i < 0 ? 'warmup' : 'measured';
    if (job.name === 'map-live' || job.name === 'map-ids-live') await d.setMap(map,liveText(i));
    const ordering = clients(i);
    let captured;
    for (const [position,client] of ordering.entries()) {
      const t = job.target;
      if (client === 'cu' && t && unusable.has(t.key)) continue;
      const {result,raw} = await sample(job,client,i,position,phase);
      if (client==='pc' && (t===zip || t===map)) captured=raw;
      if (client === 'cu' && t) {
        if (['no_accessibility','api_error'].includes(result.status)) {
          // Never reuse an element index after a failure. Rebind once, then
          // suspend this target. The failed attempt remains in the denominator.
          if (t.rebound || !await d.bind(t)) {
            unusable.add(t.key);
            log({event:'suspended',key:t.key,name:job.name,round:i,reason:result.status});
          } else {
            t.rebound = true;
            log({event:'rebound',key:t.key,name:job.name,round:i});
          }
        } else { t.rebound = false; }
      }
    }
    // Full parity is outside both timed calls. Do not record names or paths.
    if (captured) {
      const reference=await d.setupCall('controles',{...controls(job.target),valores:job.name!=='zip-names'});
      const same=['total','inicio','proximo','truncado','controles'].every(k=>isDeepStrictEqual(captured[k],reference[k]));
      log({event:'parity',name:job.name,round:i,phase,count:captured.total,same});
      if (!same) throw failure('different_controls');
    }

  }

  async function* batch(jobs, rotate=false) {
    let calls = 0;
    for (let i=-jobs[0].warmups; i<jobs[0].rounds; i++) {
      const current = rotate && Math.floor(i / 2) % 2 !== 0 ? [...jobs].reverse() : jobs;
      for (const j of current) {
        await pair(j,i);
        // End a cell before the Computer Use bridge runs out of tool turns.
        // Never pause between the two members of a pair.
        if (++calls % 6 === 0) yield {stage,name:j.name,round:i};
      }
    }
    if (calls % 6) yield {stage,name:jobs.at(-1).name,round:jobs.at(-1).rounds-1};
  }

  async function* reads() {
    if (stage !== 'ready') throw failure('unexpected_stage');
    stage = 'reading';
    if (map) await d.setMap(map,liveText(-100));
    if (!map || !await d.stillOurs(map) || !zip || !await d.stillOurs(zip)) throw failure('target_changed');
    yield* batch([plan('zip',zip),plan('zip-names',zip)],true);
    if (map) yield* batch([plan('switch-map',map),plan('switch-zip',zip)]);
    if (m.editPairs && map && !unusable.has('map')) {
      plan('edit-map',map,m.editPairs,0);
      stage = 'edits';
    } else {
      if (m.editPairs) log({event:'excluded',key:'edit-map',reason:'map_unavailable'});
      stage = 'resources';
    }
    return {stage,unavailable:[...unusable],issues:[...invalid]};
  }

  async function pcEdit(round,position) {
    await d.setMap(map,'Base '+round);
    const value = 'Edição '+round;
    await sample({name:'edit-map',target:map},'pc',round,position,'measured',{value});
    map.value = value;
  }

  // These two methods are separate cells in Codex. The observer must inspect the
  // emitted editable row before passing its current index to edit(index).
  async function observeEdit() {
    if (stage !== 'edits') throw failure('unexpected_stage');
    editing = null;
    if (pendingPc !== undefined) {
      await pcEdit(pendingPc,1);
      pendingPc = undefined;
    }
    if (editRound === m.editPairs) {
      stage = 'resources';
      return {stage};
    }
    if (editRound % 2 === 0) await pcEdit(editRound,0);
    await d.setMap(map,'Base '+editRound);
    const observation = await deadline(() => snapshot(sky,map.window),m.timeoutMs);
    const state = readCheck('cu',map,observation,m.id,map.value);
    if (state.status !== 'ok') throw failure('edit_preflight_failed');
    const row = parseTree(observation.accessibility.tree).find(r => r.id === '104' && r.tipo === 'Edit');
    if (!row || !row.nome.includes('settable')) throw failure('not_settable');
    editing = {observation,index:row.index,value:'Edição '+editRound,time:ms()};
    return {stage,round:editRound,field:row.index+' '+row.nome+' ID: '+row.id};
  }

  async function edit(index) {
    if (!editing || index !== editing.index || ms()-editing.time > 60000) throw failure('stale_edit');
    const input = editing;
    editing = null;
    const position = editRound % 2 === 0 ? 1 : 0;
    const {result,raw} = await sample({name:'edit-map',target:map},'cu',editRound,position,'measured',input);
    map.value = input.value;
    if (position === 0) pendingPc = editRound;
    editRound++;
    return {status:result.status,field:raw.accessibility.tree.split('\n').find(s => /^\s*\d+ .* ID: 104$/.test(s))};
  }

  async function* resources() {
    if (stage !== 'resources') throw failure('unexpected_stage');
    stage = 'profiling';
    if (!m.resourceCalls) return;
    const apps = Object.fromEntries(active.map(t => [t.key,t.pid]));
    const ready = await d.monitor.request('bind',{controller:d.pc.pid,apps});
    log({event:'resources',processes:ready.controllerProcesses});
    for (const job of plans.filter(j => ['windows','map','map-field','zip','zip-names','zip-items','zip-items-names','map-ids','calc','note'].includes(j.name))) {
      if (invalid.has(job.name) || unusable.has(job.target?.key)) {
        log({event:'resource_skip',name:job.name,reason:'not_clean'});
        continue;
      }
      const sequence = paired ? ['pc','cu','cu','pc'] : ['pc','pc'];
      for (let block=0;block<sequence.length*m.resourceCycles;block++) {
        const client = sequence[block % sequence.length];
        const buffer = [];
        await d.monitor.request('begin');
        let successful = false;
        try {
          for (let i=0;i<m.resourceCalls;i++) {
            const {result} = await sample(job,client,i,block,'resource',null,buffer);
            if (result.status !== 'ok') break;
          }
          successful = !invalid.has(job.name);
        } finally {
          const counters = await d.monitor.request('end');
          for (const record of buffer) log(record);
          log({event:'block',name:job.name,client,block,calls:buffer.length,
            valid:successful && !counters.treeChanged,counters});
          if (counters.treeChanged) await d.monitor.request('bind',{controller:d.pc.pid,apps});
        }
        yield {stage,name:job.name,block,client};
        if (!successful) break;
      }
    }
  }

  async function* complete() {
    yield* resources();
    if (zip && active.length > 1 && await d.retire(zip)) {
      retired = [zip];
      active = active.filter(t => t !== zip);
      yield* batch([plan('windows-after-close',undefined,Math.min(m.rounds,10),0)]);
    }
    return await finish('completed');
  }

  return guarded(async () => {
    log({event:'begin',schema:1,id:m.id,at:new Date().toISOString(),paired,node:globalThis.process?.versions?.node ?? 'node_repl'});
    await d.start();
    active = [...d.targets];
    map = active.find(t => t.key === 'map');
    zip = active.find(t => t.key === 'zip');
    stage = 'ready';
    const reading = reads(), closing = complete();
    const advance = async () => {
      if (stage === 'closed' || stage === 'edits') return {stage};
      const stream = ['ready','reading'].includes(stage) ? reading : closing;
      return (await stream.next()).value;
    };
    return {
      targets:active.map(t => t.key),
      next:() => guarded(advance),
      observeEdit:() => guarded(observeEdit),
      edit:index => guarded(() => edit(index)),
      stop:() => finish('cancelled')
    };
  });
}
