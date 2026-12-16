// Synthetic unit-test inputs only. Nothing in this file is a benchmark result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { score, listCheck, readCheck, fileNames, noteText, parseTree, acknowledgement } from './checks.mjs';
import { stats, compare } from './stats.mjs';
import { summarize, resourceSummary } from './summary.mjs';
import { order } from './run.mjs';
import { deadline } from './clients.mjs';

const title = 'Owned', token = 'PC571-test';
const map = {key:'map',hwnd:42,pid:80,title,window:{id:22,title}};
const pc = {hwnd:42,pid:80,titulo:title};
const sky = tree => ({window:map.window,accessibility:{tree}});
const rows = [
  {id:'104',tipo:'Edit',valor:'Ação\r'},{id:'103',tipo:'Button'},{id:'102',tipo:'Button'},
  {id:'105',tipo:'ComboBox'},{id:'119',tipo:'CheckBox'}
];
test('median, nearest rank, ties and a missing comparison', () => {
  assert.deepEqual(stats([4,1,2,3]),{n:4,p50:2.5,p90:4,p95:4,max:4});
  assert.equal(stats(Array.from({length:10},(_,i)=>i+1)).p90,9);
  assert.equal(stats([]).p50,null);
  assert.equal(compare([]).ratioOfMedians,null);
  assert.equal(compare([[1,2],[2,2],[3,1]]).ties,1);
  assert.throws(() => stats([Infinity]));
});
test('negative warm-ups and measured work are counterbalanced', () => {
  for (const even of [-4,-2,0,2,4]) {
    assert.deepEqual(order(even),['pc','cu']);
    assert.deepEqual(order(even+1),['cu','pc']);
    assert.deepEqual(order(even+1,false),['pc']);
  }
});
test('scoring counts duplicate and missing facts instead of using a set', () => {
  assert.deepEqual(score(['a','b'],['a','a']),{status:'mismatch',tp:1,fp:1,fn:1,exact:false});
});
test('use each client’s own handle and ignore unrelated windows', () => {
  assert.equal(listCheck('cu',[map],[map.window,{id:4,title:'Elsewhere'}]).status,'ok');
  assert.equal(listCheck('pc',[map],{janelas:[pc]}).status,'ok');
  assert.equal(listCheck('cu',[map],[{id:map.hwnd,title}]).status,'mismatch');
  assert.equal(listCheck('cu',[map],[map.window,map.window]).fp,1);
  assert.equal(listCheck('cu',[],[map.window],[map]).fp,1);
});
test('recognize only one final CR and keep literal accuracy separate', () => {
  const check = (text,expected='Ação') => readCheck('pc',map,{...pc,controles:[{...rows[0],valor:text},...rows.slice(1)]},token,expected);
  assert.equal(check('Ação\r').status,'ok');
  assert.equal(check('Ação\r').exact,false);
  assert.equal(check('Ação').exact,true);
  for (const s of ['Acao','Ação ','Ação\r\r','Ação\n','old']) assert.equal(check(s).status,'mismatch');
  assert.equal(readCheck('pc',map,{...pc,controles:rows,truncado:true},token,'Ação').status,'truncated');
  assert.equal(readCheck('pc',map,{...pc,hwnd:43,controles:rows},token,'Ação').status,'target_changed');
});
test('read one field by ID only with detailed evidence', () => {
  const single = { ...pc,valor:'Ação\r' };
  assert.equal(readCheck('pc',map,single,token,'Ação','map-field').status,'mismatch');
  assert.equal(readCheck('pc',map,{...single,controle:rows[0]},token,'Ação','map-field').status,'ok');
});
test('parse a fresh editable row without duplicating the focus footer', () => {
  const tree = '  4 text field (editar) (settable, string) A Value: Ação ID: 104\nThe focused UI element is 4 text field A Value: Ação ID: 104.';
  assert.equal(parseTree(tree).length,1);
  assert.equal(readCheck('cu',map,sky(tree),token,'Ação','map-field').status,'ok');
  assert.equal(readCheck('cu',map,sky(tree),token,'old','map-field').status,'mismatch');
  assert.equal(readCheck('cu',map,sky(''),token,'old').status,'no_accessibility');
  assert.equal(readCheck('cu',map,{window:map.window,accessibility:null},token,'old').status,'no_accessibility');
});
test('7-Zip names must occur on list items, with Unicode and extensions intact', () => {
  const zip = {...map,key:'zip'};
  const tree = fileNames(token).map((s,i)=>i+' list item (selectable) '+s).join('\n');
  assert.equal(readCheck('cu',zip,sky(tree),token).status,'ok');
  assert.equal(readCheck('cu',zip,sky(tree.replace('ação','acao')),token).status,'mismatch');
  assert.equal(readCheck('cu',zip,sky(tree.replace('list item','text field')),token).status,'mismatch');
  assert.equal(readCheck('cu',zip,sky(tree+'\n13 list item extra'),token).fp,1);
});
test('calculator requires all controls and the initial display', () => {
  const calc = {...map,key:'calc'};
  const buttons = ['plus','minus','divide','multiply','equal','clear',...Array.from({length:10},(_,i) => 'num'+i)];
  const tree = buttons.map((s,i)=>i+' button ID: '+s+'Button').join('\n')+'\n17 text Display is 0 ID: CalculatorResults';
  assert.equal(readCheck('cu',calc,sky(tree),token).status,'ok');
  assert.equal(readCheck('cu',calc,sky(tree.replace('is 0','is 10')),token).status,'mismatch');
});
test('a matching Notepad title does not prove document content', () => {
  const note = {...map,key:'note'};
  const state = sky('1 document '+token);
  assert.equal(readCheck('cu',note,state,token).status,'mismatch');
  state.accessibility.document_text = noteText(token);
  assert.equal(readCheck('cu',note,state,token).status,'ok');
});
const manifest = {id:'test',schema:1,plugin:'test',resourceCalls:1};
function fixture() {
  return [
    {event:'begin',schema:1,id:'test',paired:true},
    {event:'plan',name:'map',rounds:2,warmups:1,clients:['pc','cu']},
    ...[-1,0,1].flatMap(round => order(round).map((client,position)=>({
      event:'sample',name:'map',phase:round<0?'warmup':'measured',round,position,client,ns:round<0?1000000000:1000000,
      ...(round===0 && client==='cu'?{status:'no_accessibility'}:score(['x'],['x']))
    }))),
    {event:'end',reason:'completed',pending:[],exits:{pc:0}}
  ].map((r,i)=>({...r,seq:i+1}));
}
test('failed calls stay in rates, not in latency pairs, and warm-ups stay separate', () => {
  const s = summarize(manifest,fixture());
  assert.equal(s.gaps,true);
  assert.equal(s.tasks.map.cu.attempted,2);
  assert.equal(s.tasks.map.cu.correct,1);
  assert.equal(s.tasks.map.cu.longestFailureStreak,1);
  assert.equal(s.tasks.map.paired.pairs,1);
  assert.equal(s.tasks.map.pc.correctMs.max,1);
  assert.equal(s.tasks.map.paired.ties,1);
});
test('truncation, reordering and duplicate samples cannot quietly pass', () => {
  assert.equal(summarize(manifest,fixture().slice(0,-2)).complete,false);
  const rows = fixture();
  rows[6] = {...rows[5],seq:7};
  assert.throws(()=>summarize(manifest,rows),/Duplicate/);
  assert.throws(()=>summarize(manifest,fixture().reverse()),/Wrong run/);
});
test('invalid resource blocks and idle controller readings do not leak into CU metrics', () => {
  const groups = {controller:{},driver:{cpuMs:2,cycles:6000000,workingAfter:1048576,privateAfter:0,privateBefore:0,handlesBefore:2,handlesAfter:3}};
  const make = valid => ({valid,client:'cu',calls:2,name:'map',counters:{groups}});
  const result = resourceSummary([make(true),make(false)]);
  assert.equal(result.length,1);
  assert.equal(result[0].scope,'driver');
  assert.equal(result[0].cpuMsPerCall,1);
  assert.equal(result[0].millionCyclesPerCall,3);
  assert.equal(result[0].workingMiB,1);
});
test('a deadline is a failure, never a fast successful response', async () => {
  await assert.rejects(deadline(()=>new Promise(()=>{}),5),/deadline/);
});
test('successful transport can carry a negative write acknowledgement', () => {
  assert.equal(acknowledgement({ok:true,etapas:[{avisos:[{confirmado:false}]}]}),'unconfirmed');
  assert.equal(acknowledgement({ok:true}),'no_signal');
  assert.equal(acknowledgement(undefined),'no_signal');
});
test('both clients need to have read the other window before claiming a switch', () => {
  const events = fixture().map(r => r.name ? {...r,name:'switch-zip'} : r);
  assert.equal(summarize(manifest,events).tasks['switch-zip'].paired.pairs,0);
});
