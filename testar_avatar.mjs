import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderOutfit, readItem, encodeSheet, bases} from './web/avatar/render.mjs';
import {analyze, inspectGra} from './web/pack.mjs';
import {readBaseAsset} from './web/avatar/resources.mjs';

const attempts = [];
const recovered = await readBaseAsset('data/lobby/ready/runmsks.gra',async (url,options)=>{
  attempts.push(options?.cache);
  return attempts.length===1 ? new Response(null,{status:503}) : new Response(Uint8Array.of(1,2));
});
assert.deepEqual(attempts,[undefined,'reload']);
assert.deepEqual([...recovered],[1,2]);
await assert.rejects(readBaseAsset('missing',async()=>new Response(null,{status:404})),/404/);

const read = async path => new Uint8Array(await readFile(new URL('./web/'+path,import.meta.url)));
const hair = await read('avatar-base/itemIds/10001.bin');
const client = new Uint8Array(12+hair.length);
client.set([79,75,32,32,0,0,0,1]);
new DataView(client.buffer).setUint32(8,hair.length);
client.set(hair,12);
assert.equal(readItem(client,'10001.bin',74).slot,'hair');
assert.deepEqual(readItem(hair,'penteado.mxw',75).payload,hair);
assert.throws(()=>readItem(client.subarray(0,client.length-4),'cortado.bin',74));
assert.throws(()=>readItem(client,'teste.bin',10),/osso/);
const wrap = encodeSheet([{quads:Int32Array.of(255,0,2,0),pixels:Uint16Array.of(1,2)}],256);
assert.deepEqual((await inspectGra('st_s',wrap)).boxes[0],[0,0,256,2]);
for (const body of Object.keys(bases)) {
  const other = body==='masculino' ? 'feminino' : 'masculino';
  const bytes = await read('avatar-base/itemIds/'+bases[other].hair+'.bin');
  const subject = await renderOutfit(body,[{file:'penteado.bin',bytes}],read);
  const original = await renderOutfit(body,[],read);
  const report = await analyze(subject);
  assert(report.valid);
  assert.equal(report.files,37);
  assert.equal(report.frames,body==='masculino' ? 228 : 235);
  assert.equal(report.sheets.face.w,40);
  for (const name of ['st_s','st_w','st_n','st_e','mo_s','rui_mo_w','face']) {
    assert.notDeepEqual(subject.get(name+'.gra'),original.get(name+'.gra'),body+' '+name);
  }
}
console.log('Avatares 3D · dois corpos, 74 folhas, item equipado nas quatro direções e no Louie.');
