// Diagnostic only. Never append a CR to real input on the basis of this test.
import { openSync, writeSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { config, Desktop, selector, write } from './desktop.mjs';
import { acknowledgement } from './checks.mjs';
import { deadline, failure } from './clients.mjs';
import { compare } from './stats.mjs';

const cfg = await config(process.argv[2],null);
const m = cfg.manifest;
if (Object.keys(cfg.targets).join(',') !== 'map' || m.rounds % 2) {
  throw Error('Prepare a Controle-only run with just Character Map and an even number of rounds.');
}
const file = openSync(join(cfg.directory,'paragraph.jsonl'),'wx');
const log = event => writeSync(file,JSON.stringify(event)+'\n');
const d = new Desktop(cfg,null,log);
const times = [], warnings = {plain:0,paragraph:0};
let completed = false;
try {
  await d.start();
  const t = d.targets[0];
  for (let i=-m.warmups;i<m.rounds;i++) {
    const pair = {};
    for (const variant of (i % 2 === 0 ? ['plain','paragraph'] : ['paragraph','plain'])) {
      // Start both trials from the same value. A no-op is a failed trial.
      await d.setMap(t,'Base '+i);
      const wanted = 'Ação '+i;
      const sent = wanted + (variant === 'paragraph' ? '\r' : '');
      const start = performance.now();
      const reply = await deadline(() => write(d.pc,t,sent),m.timeoutMs);
      const ns = Math.round((performance.now()-start)*1e6);
      const read = await deadline(() => d.pc.call('ler',{...selector(t),id:'104',detalhes:true}),m.timeoutMs);
      const ack = acknowledgement(reply);
      const correct = read.hwnd === t.hwnd && read.pid === t.pid && read.titulo === t.title &&
        read.controle?.id === '104' && read.controle.tipo === 'Edit' && typeof read.valor === 'string' &&
        read.valor.replace(/\r$/,'') === wanted && reply.passos_ja_corretos === 0;
      log({event:'write',round:i,variant,ns,ack,correct,literal:read.valor === sent,terminalCR:read.valor?.endsWith('\r')});
      if (!correct) throw failure('unexpected_value');
      t.value = wanted;
      if (i >= 0 && ack === 'unconfirmed') warnings[variant]++;
      pair[variant] = ns/1e6;
    }
    if (i >= 0) times.push([pair.paragraph,pair.plain]);
  }
  const result = compare(times);
  const summary = {event:'diagnostic',pairs:result.pairs,warnings,plain:result.cu,
    paragraph:result.pc,medianSavingMs:result.differenceMs,paragraphFaster:result.faster};
  log(summary);
  console.log(JSON.stringify(summary));
  completed = true;
} catch (e) {
  if (e.failure === 'interrupted') d.uncertain = true;
  log({event:'error',reason:e.failure ?? 'aborted'});
  throw e;
} finally {
  const end = {event:'end',completed,...await d.close()};
  log(end);
  closeSync(file);
  if (end.pending.length || Object.values(end.exits).some(code => code !== 0)) process.exitCode = 2;
}
