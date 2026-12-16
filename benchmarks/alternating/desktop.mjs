import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, deadline, failure, monitor } from './clients.mjs';
import { noteText, readCheck } from './checks.mjs';

const base = dirname(fileURLToPath(import.meta.url));
const runtimeHash = '92155bf76b26169547f5ebc622f33bc859322a16e7fd67a8b672494ce7e5b05e';
const applications = {
  map: /(?:^|[\\/])charmap\.exe$/i,
  zip: /(?:^|[\\/])7zFM\.exe$/i,
  calc: /WindowsCalculator_.*!App$|(?:^|[\\/])Calculator(App)?\.exe$/i,
  note: /WindowsNotepad_.*!App$|(?:^|[\\/])Notepad\.exe$/i
};
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
const digest = async file => createHash('sha256').update(await readFile(file)).digest('hex');

export async function config(path, sky) {
  const c = JSON.parse(await readFile(path,'utf8'));
  const m = c.manifest;
  if (m.schema !== 1 || !/^PC571-[a-f0-9]{12}$/.test(m.id) ||
      basename(dirname(path)) !== m.id) throw failure('bad_config');
  if (Boolean(m.plugin) !== Boolean(sky) || (sky && sky.target !== 'windows')) throw failure('wrong_runtime');
  if (m.pcSha256 !== runtimeHash || await digest(c.exe) !== runtimeHash ||
      await digest(c.launcher) !== m.setupSha256) throw failure('build_changed');
  if (JSON.stringify(JSON.parse(await readFile(join(c.directory,'manifest.json'),'utf8'))) !== JSON.stringify(m)) {
    throw failure('metadata_changed');
  }
  for (const [file, hash] of Object.entries(m.code)) {
    if (basename(file) !== file || await digest(join(base,file)) !== hash) throw failure('code_changed');
  }
  return c;
}

export const selector = t => ({hwnd:t.hwnd,pid:t.pid,titulo:t.title});
export const controls = t => ({...selector(t),valores:true,limite:0});
export const snapshot = (sky, window) => sky.get_window_state({window,include_text:true,include_screenshot:false});
export const write = (client,t,text) => client.call('fluxo',{plano:{
  janela:selector(t),sem_foco:true,acoes:[{acao:'escrever',id:'104',texto:text}]
}});

export class Desktop {
  constructor(cfg,sky,log) {
    this.cfg = cfg;
    this.token = cfg.manifest.id;
    this.sky = sky;
    this.log = log;
    this.targets = [];
    this.owned = [];
    this.uncertain = false;
  }
  async start() {
    this.monitor = monitor(this.cfg.pwsh);
    this.setup = await connect(this.cfg.launcher);
    this.pc = await connect(this.cfg.exe);
    if (this.pc.version !== '5.7.7') throw failure('wrong_version');
    this.log({event:'clients',pc:this.pc.version,setup:this.setup.version,sky:this.sky?.target ?? null});
    if (this.sky) {
      await this.sky.list_apps();
      this.initialWindows = await this.sky.list_windows();
    }
    for (const [key,path] of Object.entries(this.cfg.targets)) {
      const target = await this.launch(key,path);
      if (target) this.targets.push(target);
    }
    if (!this.targets.length) throw failure('no_targets');
  }
  async setupCall(name,args) {
    return deadline(() => this.setup.call(name,args),15000);
  }
  async appIds(key) {
    return (await this.monitor.request('apps')).ids[key];
  }
  async windows() {
    return (await this.setupCall('contexto',{})).janelas;
  }
  async bind(t) {
    const matches = (await this.sky.list_windows()).filter(w =>
      applications[t.key].test(w.app) && w.title === t.title);
    if (matches.length !== 1) return false;
    const {id,app} = matches[0];
    const w = await this.sky.get_window({id,app});
    if (w.id !== id || w.title !== t.title || !applications[t.key].test(w.app)) return false;
    t.window = w;
    return true;
  }
  async launch(key,path) {
    const skip = reason => { this.log({event:'excluded',key,reason}); return null; };
    if (!Object.hasOwn(applications,key)) throw failure('unknown_app');
    if ((await this.appIds(key)).length) return skip('preexisting_process');
    if (this.sky && this.initialWindows.some(w => applications[key].test(w.app))) {
      return skip('preexisting_window');
    }
    const before = await this.windows();
    let reply;
    try {
      reply = await this.setupCall('abrir',{alvo:path,prazo:6,...(key === 'map' ? {sem_foco:true} : {})});
    } catch (e) {
      if (e.failure !== 'tool_error') throw e;
      this.log({event:'opening_unconfirmed',key});
      reply = {}; // The app can start even when the no-focus request failed.
    }
    // Calculator is started through a protocol. The shell can exit before the app appears.
    let t;
    for (let i=0; i<30 && !t; i++) {
      const ids = await this.appIds(key);
      if (ids.length > 1) return skip('ambiguous_process');
      if (ids.length === 1) {
        const matches = (await this.windows()).filter(w => w.pid === ids[0] &&
          !before.some(b => b.pid === w.pid && b.hwnd === w.hwnd) &&
          (!reply.janela || (reply.janela.hwnd === w.hwnd && reply.janela.pid === w.pid)) &&
          (key !== 'note' && key !== 'zip' || w.titulo.includes(this.token)));
        if (matches.length === 1 && matches[0].titulo) {
          const w = matches[0];
          t = {key,hwnd:w.hwnd,pid:w.pid,title:w.titulo};
        }
      }
      if (!t) await pause(150);
    }
    if (!t) return skip('no_unique_new_window');
    this.owned.push(t);
    if (key === 'note') {
      const view = await this.setupCall('controles',{...controls(t),valores:false});
      if (view.controles.filter(c => c.tipo === 'TabItem').length !== 1) {
        t.restoredTabs = true;
        return skip('restored_tabs');
      }
    }
    if (this.sky && !await this.bind(t)) {
      await pause(400);
      if (!await this.bind(t)) return skip('no_unique_sky_window');
    }
    this.log({event:'target',key});
    return t;
  }
  async stillOurs(t) {
    return (await this.appIds(t.key)).includes(t.pid) && (await this.windows()).some(w =>
      w.pid === t.pid && w.hwnd === t.hwnd && w.titulo === t.title);
  }
  async setMap(t,value) {
    if (!await this.stillOurs(t)) throw failure('target_changed');
    const previous = await this.setupCall('controles',controls(t));
    const fields = previous.controles.filter(c => c.id === '104' && c.tipo === 'Edit');
    if (fields.length !== 1 || typeof fields[0].valor !== 'string' ||
        fields[0].valor.replace(/\r$/,'') !== (t.value ?? '')) throw failure('map_changed');
    if (value === t.value) return;
    await deadline(() => write(this.setup,t,value),12000);
    const checked = await this.setupCall('controles',controls(t));
    const result = readCheck('pc',t,checked,this.token,value);
    if (result.status !== 'ok') throw failure('stimulus_failed');
    t.value = value;
  }
  async retire(t) {
    if (t.restoredTabs || !await this.stillOurs(t)) return false;
    if (t.key === 'map' || t.key === 'note') {
      const state = await this.setupCall('controles',controls(t));
      if (t.key === 'map' && readCheck('pc',t,state,this.token,t.value ?? '').status !== 'ok') return false;
      if (t.key === 'note' && (state.controles.filter(c => c.tipo === 'TabItem').length !== 1 ||
          state.controles.find(c => c.tipo === 'Document')?.valor !== noteText(this.token))) return false;
    }
    await this.setupCall('fluxo',{plano:{fechar:[selector(t)]}});
    const closed = !(await this.windows()).some(w => w.pid === t.pid && w.hwnd === t.hwnd);
    t.closed = closed;
    return closed;
  }
  async close() {
    const pending = [];
    for (const t of [...this.owned].reverse()) {
      if (t.closed) continue;
      if (!this.uncertain) {
        try { if (await this.retire(t)) continue; }
        catch (e) { if (e.failure === 'interrupted') this.uncertain = true; }
      }
      pending.push(t.key);
    }
    const exits = {};
    for (const name of ['pc','setup','monitor']) {
      if (this[name]) {
        try { exits[name] = await this[name].close(); } catch { exits[name] = 'unknown'; }
      }
    }
    return {pending,exits};
  }
}
