import {analyze, unzipEntries} from '../pack.mjs?v=20261210-avatar';
import {bases, slots, maxItemBytes} from './render.mjs';

function render(body,items) {
  return new Promise((resolve,reject)=>{
    const worker = new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});
    function finish(error,value) {
      clearTimeout(timer);
      worker.terminate();
      if (error) reject(error); else resolve(value);
    }
    const timer = setTimeout(()=>finish(Error('O avatar excedeu o tempo de renderização.')),120000);
    worker.onmessage = ({data})=>finish(data.error ? Object.assign(Error(data.error),{code:data.code}) : null,data.files);
    worker.onerror = event=>finish(Error(event.message || 'Falha ao renderizar o avatar'));
    worker.postMessage({body,items});
  });
}

async function makeEntry(body,name,items) {
  const files = await render(body,items);
  const report = await analyze(files);
  if (!report.valid) throw Error('Falha ao validar as folhas geradas para '+name);
  report.avatar = {body,bodyId:bases[body].body,items:items.map(i=>i.file)};
  return {id:'local-'+crypto.randomUUID(),look:0,name:name+' · '+body,files,report};
}

export async function importLooseItem(file,slot) {
  if (file.size > maxItemBytes) throw Error('Item maior que 2 MiB');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const results = [], warnings = [];
  for (const body of Object.keys(bases)) {
    try {
      results.push(await makeEntry(body,file.name,[{file:file.name,bytes,slot}]));
    } catch (error) {
      if (error.code !== 'BONE') throw error;
      warnings.push(body+' · '+error.message);
    }
  }
  if (!results.length) throw Error(warnings.join(' / '));
  if (warnings.length) {
    const report = results[0].report;
    report.avatar.warning = warnings.join(' / ');
    report.issues.push({file:file.name,level:'warning',text:report.avatar.warning});
  }
  return results;
}

export async function importAvatarZip(raw,manifestBytes) {
  if (manifestBytes.length > 8192) throw Error('avatar.json excede 8 KiB');
  const m = JSON.parse(new TextDecoder().decode(manifestBytes));
  if (m?.format !== 'onlybomb-avatar-1' || !Object.hasOwn(bases,m.body) ||
      typeof m.name !== 'string' || !m.name.trim() || m.name.length > 80 ||
      !Array.isArray(m.items) || !m.items.length || m.items.length > slots.length)
    throw Error('avatar.json inválido: confira formato, nome, corpo e itens');
  const paths = new Set(), usedSlots = new Set();
  for (const item of m.items) {
    if (!item || !slots.includes(item.slot) || !/^[\w .-]+\.(bin|mxw)$/i.test(item.file) ||
        paths.has(item.file) || usedSlots.has(item.slot)) throw Error('Nome ou slot de item inválido ou repetido');
    usedSlots.add(item.slot); paths.add(item.file);
  }
  const rows = await unzipEntries(raw,n=>paths.has(n),{maxFile:maxItemBytes,maxEntries:slots.length});
  const data = new Map(rows);
  if (data.size !== rows.length || m.items.some(i=>!data.has(i.file))) throw Error('Item ausente ou duplicado no ZIP');
  return makeEntry(m.body,m.name,m.items.map(i=>({...i,bytes:data.get(i.file)})));
}
