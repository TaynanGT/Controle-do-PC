// Compare only a published set of facts. Never log a tree or a desktop title.
export function score(expected, observed) {
  const remaining = new Map();
  for (const item of expected) remaining.set(item, (remaining.get(item) || 0) + 1);
  let tp = 0;
  for (const item of observed) {
    const n = remaining.get(item);
    if (n) { tp++; remaining.set(item, n - 1); }
  }
  const fp = observed.length - tp, fn = expected.length - tp;
  return {status: fp || fn ? 'mismatch' : 'ok', tp, fp, fn, exact:!fp && !fn};
}

export function listCheck(client, targets, raw, closed = []) {
  const items = client === 'pc' ? raw?.janelas : raw;
  if (!Array.isArray(items)) return {status:'invalid_list'};
  const seen = [];
  for (const t of [...targets, ...closed]) {
    const dead = closed.includes(t);
    for (const item of items) {
      const id = client === 'pc' ? item.hwnd : item.id;
      const title = client === 'pc' ? item.titulo : item.title;
      const expectedId = client === 'pc' ? t.hwnd : t.window.id;
      // Handles may be reused. A different title on a retired handle is not a ghost.
      if (dead) {
        if (id === expectedId && title === t.title) seen.push('closed');
      } else if (id === expectedId || title === t.title) {
        seen.push(id === expectedId && title === t.title ? t.key : 'wrong');
      }
    }
  }
  return {...score(targets.map(t => t.key),seen), returned:items.length};
}

const roles = [
  ['text field','Edit'], ['button','Button'], ['checkbox','CheckBox'],
  ['combo box','ComboBox'], ['list item','ListItem'], ['document','Document'],
  ['text','Text'], ['pane','Pane']
];
export function parseTree(tree) {
  const rows = [];
  for (const line of tree.split(/\r?\n/)) {
    const row = /^\s*(\d+)\s+(.+)$/.exec(line);
    if (!row) continue; // Excludes the repeated focused-element summary.
    const text = row[2];
    const id = / ID: ([^\s]+)$/.exec(text)?.[1];
    const body = id ? text.slice(0, -5-id.length) : text;
    const value = / Value: (.*)$/.exec(body)?.[1];
    const type = roles.find(([prefix]) => body === prefix || body.startsWith(prefix+' '))?.[1];
    rows.push({index:Number(row[1]),id,tipo:type,valor:value,nome:body});
  }
  return rows;
}

export const fileNames = token => ['01-alpha.txt','02-ação.txt','03-東京.txt','04-alpha.txt','05-alpha 2.txt']
  .map(s => token + '-' + s);
export const noteText = token => token + ' | Windows 11 | Ação, café, 東京 | 0042';
export function acknowledgement(result) {
  const warnings = (result?.etapas ?? []).flatMap(step => step.avisos ?? []);
  if (warnings.some(w => w.confirmado === false) || result?.confirmado === false) return 'unconfirmed';
  return result?.confirmado === true ? 'confirmed' : 'no_signal';
}
export const liveText = i => ['Ação','Málaga','Café','東京'][Math.abs(i)%4] + ' ' + (i+10000);
const mapTypes = {'102':'Button','103':'Button','104':'Edit','105':'ComboBox','119':'CheckBox'};
const calcButtons = ['plusButton','minusButton','multiplyButton','divideButton','equalButton','clearButton',
  ...Array.from({length:10},(_,i) => 'num' + i + 'Button')];

function mapCheck(rows, expected) {
  const subset = rows.filter(r => Object.hasOwn(mapTypes,r.id));
  const facts = Object.entries(mapTypes).map(([id,role]) => id + '/' + role + (id === '104' ? '/' + expected : ''));
  function read(clean) {
    return subset.map(r => {
      let value = r.valor;
      // The Win32 RichEdit provider can expose a single final paragraph mark.
      if (clean && typeof value === 'string') value = value.replace(/\r$/, '');
      return r.id + '/' + r.tipo + (r.id === '104' ? '/' + value : '');
    });
  }
  return {...score(facts,read(true)),exact:score(facts,read(false)).exact};
}

export function readCheck(client, target, raw, token, value, task) {
  if (client === 'pc' && (raw?.pid !== target.pid || raw?.hwnd !== target.hwnd || raw?.titulo !== target.title)) {
    return {status:'target_changed'};
  }
  if (task === 'map-field' && client === 'pc') {
    const field = raw?.controle;
    const text = raw?.valor;
    const values = field?.id === '104' && field.tipo === 'Edit' && typeof text === 'string' ? [text.replace(/\r$/,'')] : [];
    return {...score([value],values),exact:values.length === 1 && text === value,returned:values.length};
  }
  let rows;
  if (client === 'pc') {
    rows = raw?.controles;
    if (!Array.isArray(rows)) return {status:'invalid_controls'};
    if (raw.truncado || (raw.total !== undefined && raw.total !== rows.length)) return {status:'truncated'};
  } else {
    if (raw?.window?.id !== target.window.id || raw.window.title !== target.title) return {status:'target_changed'};
    if (!raw.accessibility?.tree) return {status:'no_accessibility'};
    rows = parseTree(raw.accessibility.tree);
  }
  let check;
  switch (target.key) {
    case 'map':
      if (task === 'map-field') {
        const values = rows.filter(r => r.id === '104' && r.tipo === 'Edit').map(r => r.valor);
        check = {...score([value],values.map(s => s?.replace(/\r$/,''))),exact:score([value],values).exact};
      } else check = mapCheck(rows,value);
      break;
    case 'zip': {
      const names = rows.filter(r => r.tipo === 'ListItem').map(r => {
        if (client === 'pc') return r.nome;
        // Compare the full file name, never a prefix, substring or nested text field.
        const offset = r.nome.indexOf(' ' + token + '-');
        return offset >= 0 ? r.nome.slice(offset + 1) : null;
      });
      check = score(fileNames(token), names);
      break;
    }
    case 'calc': {
      const actual = [];
      for (const r of rows) {
        if (calcButtons.includes(r.id)) actual.push(r.tipo === 'Button' ? r.id : 'wrong_role');
        if (r.id === 'CalculatorResults') actual.push(/(?:^|\s)0$/.test(r.nome) ? 'display=0' : 'wrong_display');
      }
      check = score([...calcButtons,'display=0'],actual);
      break;
    }
    case 'note': {
      const content = client === 'cu' ? raw.accessibility.document_text : undefined;
      const docs = content !== undefined ? [content] : rows.filter(r => r.tipo === 'Document').map(r => r.valor);
      check = score([noteText(token)],docs);
      break;
    }
    default: throw Error('Unknown target');
  }
  return {...check, returned:rows.length};
}
