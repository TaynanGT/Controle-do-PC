import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export function failure(code) {
  return Object.assign(new Error(code), { failure:code });
}

export async function deadline(call, ms) {
  let alarm;
  try {
    return await Promise.race([call(), new Promise((_, reject) => {
      alarm = setTimeout(() => reject(failure('deadline')), ms);
    })]);
  } finally {
    clearTimeout(alarm);
  }
}

// Both stdio endpoints allow one outstanding request. A lost response ends the
// session. Continuing on the same stream could charge it to the next pair.
function transport(exe, args, options = {}) {
  const child = spawn(exe, args, { windowsHide:true, stdio:['pipe','pipe','ignore'], ...options });
  const lines = createInterface({input:child.stdout, crlfDelay:Infinity})[Symbol.asyncIterator]();
  let broken = false, busy = false;
  const exited = new Promise(resolve => {
    child.once('exit', code => { broken = true; resolve(code); });
    child.once('error', () => { broken = true; resolve(-1); });
  });
  child.stdin.on('error', () => { broken = true; });
  async function send(message, notice = false) {
    if (busy || broken) throw failure('closed_stream');
    busy = true;
    try {
      child.stdin.write(JSON.stringify(message) + '\n');
      if (notice) return;
      for (;;) {
        const line = await lines.next();
        if (line.done) throw failure('unexpected_eof');
        let result;
        try { result = JSON.parse(line.value); } catch { throw failure('invalid_json'); }
        if (result.jsonrpc && result.method && result.id === undefined) continue;
        return result;
      }
    } finally { busy = false; }
  }
  async function close() {
    child.stdin.end();
    try { return await deadline(() => exited, 3000); }
    catch {
      child.kill(); // Only our own transport, never a target app.
      return await deadline(() => exited, 2000);
    }
  }
  return { pid:child.pid, send, close };
}

export async function connect(exe) {
  const wire = transport(exe, ['--mcp']);
  let sequence = 0;
  async function rpc(method, params) {
    const id = ++sequence;
    const msg = await wire.send({jsonrpc:'2.0',id,method,params});
    if (msg.id !== id || msg.jsonrpc !== '2.0' || msg.error) throw failure('rpc_error');
    return msg.result;
  }
  async function call(name, args) {
    const response = await rpc('tools/call', {name, arguments:args});
    const data = response?.structuredContent;
    if (data?.interrompido || data?.novo_pedido || data?.fase === 'interrompido') throw failure('interrupted');
    if (response?.isError || !data?.ok) throw failure('tool_error');
    return data;
  }
  try {
    const info = await deadline(() => rpc('initialize', {
      protocolVersion:'2025-11-25', capabilities:{}, clientInfo:{name:'real-app-bench',version:'1'}
    }), 10000);
    await wire.send({jsonrpc:'2.0',method:'notifications/initialized',params:{}}, true);
    return {pid:wire.pid, version:info.serverInfo.version, call, close:wire.close};
  } catch (error) {
    await wire.close();
    throw error;
  }
}

export function monitor(pwsh) {
  const script = fileURLToPath(new URL('./Measure.ps1', import.meta.url));
  const wire = transport(pwsh, ['-NoLogo','-NoProfile','-NonInteractive','-File',script]);
  const request = async (op, args = {}) => {
    const result = await deadline(() => wire.send({op,...args}), 15000);
    if (!result.ok) throw failure(result.code + '_' + result.at);
    return result;
  };
  return {request, close:wire.close};
}
